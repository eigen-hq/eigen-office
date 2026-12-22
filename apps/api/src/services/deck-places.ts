import { and, asc, eq, isNull } from 'drizzle-orm';
import { ODP_MIME } from '@slider/odp';
import type { Viewer } from '@slider/shared';
import {
  cloudNodes,
  cloudShares,
  deckFolders,
  decks,
  instanceSettings,
  revisions,
  users,
  workspaceMembers,
  type DeckRow,
} from '../db/schema';
import type { AppDeps } from '../deps';
import { badRequest } from '../http/errors';
import { userViewer } from '../auth/viewer';
import {
  cloudContext,
  ownPlaceName,
  createFolder,
  createShare,
  moveNodes,
  removeShare,
  storeUpload,
} from './cloud';
import { findByName, resolveTarget, siblingsIn } from './cloud/tree';
import { sha256Hex } from '../import/common';
import { getDeckAccess } from './deck-access';

/**
 * Presentations from before Cloud get their file there (`decks.cloudNodeId`), once: a plain file
 * like any other – there is no viewer of presentations any more.
 */

/** A name without a path in it (a slash, a control character, dots at its end). */
const plainName = (name: string) =>
  [...name]
    .map((char) => (char < ' ' || char === '/' || char === '\\' ? '-' : char))
    .join('')
    .replace(/\.+$/, '') || 'Präsentation';

/** The file that stands for `deck` in Cloud: its stored file as it is. */
async function fileToPlace(
  deps: AppDeps,
  deck: DeckRow,
): Promise<{ bytes: Uint8Array; fileName: string; mimeType: string | null; key: string | null }> {
  const [revision] = deck.currentRevisionId
    ? await deps.db.select().from(revisions).where(eq(revisions.id, deck.currentRevisionId))
    : [];
  const bytes = revision?.fileKey ? await deps.storage.get(revision.fileKey) : null;
  if (!bytes) throw new Error('Die Datei der Präsentation fehlt.');
  const extension = /\.[a-z0-9]+$/i.exec(revision?.fileKey ?? '')?.[0] ?? '.odp';
  return {
    bytes,
    // The presentation's own file: its file in Cloud points at it, there is no second one.
    key: revision?.fileKey ?? null,
    // Named as the presentation is called now – what its file was called at its upload, or
    // „Neue Präsentation“ a dozen times, would tell nobody which is which.
    // A name here is 200 characters at most, its ending included.
    fileName: `${plainName(deck.title?.trim() || deck.fileName.replace(/\.[^.]+$/, ''))
      .slice(0, 190)
      .trim()}${extension}`,
    mimeType: extension === '.odp' ? ODP_MIME : null,
  };
}

/** The presentation's file is made in that folder (or at that area's top, or one's own files'). */
async function placeDeck(
  deps: AppDeps,
  viewer: Viewer,
  deck: DeckRow,
  target: { parentId?: string | null; areaId?: string | null },
): Promise<void> {
  const userId = viewer.author.id;
  const ctx = await cloudContext(deps.db, deck.workspaceId, userId);
  const where = await resolveTarget(deps, ctx, target, 'edit');
  if (where.place.areaId === null && where.place.ownerId !== deck.ownerId) {
    throw badRequest(`In „${ownPlaceName(ctx)}“ liegt nur, was dir gehört.`);
  }
  const [there] = deck.cloudNodeId
    ? await deps.db
        .select()
        .from(cloudNodes)
        .where(and(eq(cloudNodes.id, deck.cloudNodeId), isNull(cloudNodes.deletedAt)))
    : [];
  if (there) {
    const result = await moveNodes(deps, userId, { ids: [there.id], ...target });
    const [skipped] = result.skipped;
    if (skipped) throw badRequest(skipped.reason);
  } else {
    const { bytes, fileName, mimeType, key } = await fileToPlace(deps, deck);
    const { node } = await storeUpload(
      deps,
      userId,
      deck.workspaceId,
      {
        // A presentation's file name comes from an upload as it was: a file's name here must
        // not carry a path.
        name: plainName(fileName),
        keepBoth: true,
        ...(target.parentId ? { parentId: target.parentId } : {}),
        ...(target.areaId ? { areaId: target.areaId } : {}),
      },
      {
        data: (async function* () {
          yield bytes;
        })(),
        size: bytes.byteLength,
        mimeType,
        ...(key ? { held: { key, sha256: sha256Hex(bytes) } } : {}),
      },
    );
    await deps.db.update(decks).set({ cloudNodeId: node.id }).where(eq(decks.id, deck.id));
  }
}

/** The file is shared by name with exactly `userIds` (its owner needs no share). */
async function shareWith(
  deps: AppDeps,
  userId: string,
  nodeId: string,
  userIds: readonly string[],
): Promise<void> {
  const shares = await deps.db
    .select()
    .from(cloudShares)
    .where(and(eq(cloudShares.nodeId, nodeId), eq(cloudShares.kind, 'user')));
  const wanted = new Set(userIds.filter((id) => id !== userId));
  for (const share of shares) {
    if (share.userId && !wanted.has(share.userId)) await removeShare(deps, userId, share.id);
  }
  const have = new Set(shares.map((share) => share.userId));
  for (const id of wanted) {
    if (!have.has(id)) await createShare(deps, userId, nodeId, { userId: id, role: 'view' });
  }
}

/**
 * The folder called `name` at the top of that place – the one there, else a new one. `null`
 * where a file carries the name: then what was to go into it lies beside that file.
 */
async function topFolder(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  areaId: string | null,
  name: string,
): Promise<string | null> {
  const there = findByName(
    await siblingsIn(deps.db, {
      workspaceId,
      areaId,
      ownerId: areaId === null ? userId : null,
      parentId: null,
    }),
    name,
  );
  if (there) return there.kind === 'folder' ? there.id : null;
  return (await createFolder(deps, userId, workspaceId, { name, ...(areaId && { areaId }) })).id;
}

/**
 * `_2`: once more on instances that had this done before (up to 0.1.10). What was left without a
 * place then could still be opened in Slider; now Cloud is the only way to a file.
 */
const OLDER_PLACED = 'CLOUD_OLDER_DECKS_PLACED_2';

/**
 * Once, at start, in the background: presentations from before they had a place in Cloud get
 * one – their file, a plain file there –, said by who saw them, and Slider's own folders of
 * before (`deck_folders`) become folders there:
 *
 * - open to the workspace: in the workspace's own area, in a folder named as theirs was,
 * - restricted: in their owner's own files, in such a folder, shared with whom they are open to.
 *
 * One that cannot be placed (its file is not ready, its owner left and it is restricted, the plan
 * is full) stays as it is, without a place.
 */
export async function placeOlderDecks(deps: AppDeps): Promise<number> {
  const [done] = await deps.db
    .select({ key: instanceSettings.key })
    .from(instanceSettings)
    .where(eq(instanceSettings.key, OLDER_PLACED));
  if (done) return 0;
  const rows = await deps.db
    .select({ deck: decks, folder: deckFolders.name })
    .from(decks)
    .leftJoin(deckFolders, eq(deckFolders.id, decks.folderId))
    .where(and(isNull(decks.cloudNodeId), isNull(decks.deletedAt), eq(decks.isTemplate, false)))
    .orderBy(asc(decks.createdAt));
  let placed = 0;
  let failed = 0;
  for (const { deck: listed, folder } of rows) {
    try {
      // As it is now, not as it was listed: the server answers meanwhile, and a presentation
      // placed, restricted or deleted since must not be placed by what was true before.
      const [deck] = await deps.db.select().from(decks).where(eq(decks.id, listed.id));
      if (!deck || deck.cloudNodeId || deck.deletedAt) continue;
      if (await placeOlder(deps, deck, folder)) placed += 1;
      else deps.log.warn(`An older presentation has nobody to go to (${listed.id}): no place.`);
    } catch (error) {
      failed += 1;
      deps.log.warn(`An older presentation got no place (${listed.id}): ${String(error)}`);
    }
  }
  // Done for good only when nothing went wrong: what failed (a file not ready, storage that did
  // not answer) is tried again at the next start – only those, the others have their place.
  if (failed > 0) return placed;
  await deps.db
    .insert(instanceSettings)
    .values({ key: OLDER_PLACED, value: String(placed), updatedAt: deps.clock.now() })
    .onConflictDoNothing();
  return placed;
}

async function placeOlder(deps: AppDeps, deck: DeckRow, folder: string | null): Promise<boolean> {
  const access = await getDeckAccess(deps.db, deck);
  const members = await deps.db
    .select({ user: users, role: workspaceMembers.role })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(eq(workspaceMembers.workspaceId, deck.workspaceId))
    .orderBy(asc(workspaceMembers.createdAt));
  const owner = members.find((each) => each.user.id === deck.ownerId);
  // Its owner puts it there; where they left, an admin does – into the workspace's place only.
  const admin = members.find((each) => each.role === 'admin');
  const by = access.restricted ? owner : (owner ?? admin);
  if (!by) return false;
  const viewer = userViewer(by.user);
  let areaId: string | null = null;
  if (!access.restricted) {
    const ctx = await cloudContext(deps.db, deck.workspaceId, by.user.id);
    const root = [...ctx.areas.values()].find((each) => each.row.root);
    if (!root) return false;
    areaId = root.row.id;
  }
  const place = async (as: typeof by) => {
    const parentId = folder
      ? await topFolder(deps, as.user.id, deck.workspaceId, areaId, plainName(folder))
      : null;
    await placeDeck(deps, userViewer(as.user), deck, parentId ? { parentId } : { areaId });
  };
  try {
    await place(by);
  } catch (error) {
    // Someone who only reviews cannot put files into the workspace's area: an admin does it.
    if (access.restricted || !admin || admin === by) throw error;
    await place(admin);
  }
  if (access.restricted) {
    const [now] = await deps.db.select().from(decks).where(eq(decks.id, deck.id));
    if (now?.cloudNodeId) await shareWith(deps, viewer.author.id, now.cloudNodeId, access.userIds);
  }
  return true;
}
