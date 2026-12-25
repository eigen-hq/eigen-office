import { and, desc, eq, inArray } from 'drizzle-orm';
import {
  CHAT_FILES_FOLDER,
  OWN_AREA_NAME,
  isCloudReference,
  type Attachment,
  type SentFile,
  type SentFilePlace,
} from '@slider/shared';
import { attachments, cloudNodes, chatFiles, type ChatChannelRow } from '../db/schema';
import type { AppDeps } from '../deps';
import { badRequest, notFound } from '../http/errors';
import { asReference } from './attachments';
import {
  ancestorsOf,
  authorsOf,
  cloudContext,
  loadNode,
  ownPlaceName,
  type CloudCtx,
} from './cloud/context';
import { storeUpload } from './cloud/files';
import { moveNodes } from './cloud/nodes';

/*
 * The files sent in the chats. Each is noted with its conversation (its „Dateien“);
 * an area's chat puts it into Cloud at once, into the area's „Chat-Dateien“, so the area's
 * people find it there too. From the list one moves it elsewhere („Verschieben“) or, sent in
 * another chat, files a copy into Cloud („Ablegen“).
 */

const inArea = (row: ChatChannelRow) =>
  (row.kind === 'area' || row.kind === 'channel') && !!row.areaId;

/** A file's bytes as an upload into Cloud. */
async function bytesOf(deps: AppDeps, attachment: Attachment) {
  const [found] = await deps.db
    .select({ key: attachments.key })
    .from(attachments)
    .where(eq(attachments.id, attachment.id));
  const bytes = found ? await deps.storage.get(found.key) : null;
  if (!bytes) throw notFound('Diese Datei gibt es nicht mehr.');
  return {
    data: (async function* () {
      yield bytes;
    })(),
    size: bytes.byteLength,
    mimeType: attachment.type,
    // As it was put on the message (`uploadAttachment`).
    checked: true,
  };
}
/** The files by their ids, as their messages carry them. */
async function filesById(deps: AppDeps, ids: string[]): Promise<Map<string, Attachment>> {
  if (ids.length === 0) return new Map();
  const rows = await deps.db.select().from(attachments).where(inArray(attachments.id, ids));
  return new Map(
    rows.map((one) => [one.id, { id: one.id, name: one.name, type: one.type, size: one.size }]),
  );
}

/**
 * A message with files was written: they are noted with its conversation; in an area's chat
 * they go into the area's „Chat-Dateien“ at once (as their writer – one who may not put files
 * there keeps them in the chat alone). Cloud files and folders the message points to are noted
 * with it alone: they lie in Cloud already – no copy, nothing to put away.
 */
export async function keepSentFiles(
  deps: AppDeps,
  row: ChatChannelRow,
  message: { id: string },
  userId: string,
  files: readonly Attachment[],
): Promise<void> {
  if (files.length === 0) return;
  await deps.db.insert(chatFiles).values(
    files.map((one) => ({
      attachmentId: one.id,
      workspaceId: row.workspaceId,
      channelId: row.id,
      messageId: message.id,
      userId,
      nodeId: one.nodeId ?? null,
      createdAt: deps.clock.now(),
    })),
  );
  if (!inArea(row)) return;
  for (const one of files.filter((each) => !isCloudReference(each))) {
    try {
      const { node } = await storeUpload(
        deps,
        userId,
        row.workspaceId,
        { name: one.name, areaId: row.areaId!, path: CHAT_FILES_FOLDER, keepBoth: true },
        await bytesOf(deps, one),
      );
      await deps.db
        .update(chatFiles)
        .set({ nodeId: node.id })
        .where(eq(chatFiles.attachmentId, one.id));
    } catch (error) {
      deps.log.info(`Chat file ${one.id} not put into Cloud: ${String(error)}`);
    }
  }
}

/** How a place reads: „Vertrieb / Angebote“, „Mein Bereich“. */
async function placeName(
  deps: AppDeps,
  ctx: CloudCtx,
  node: { areaId: string | null; parentId: string | null; ownerId: string | null },
): Promise<string> {
  const above = await ancestorsOf(deps.db, node);
  // One's own files as one's own area is called; someone else's by the usual name.
  const own = node.ownerId === ctx.userId ? ownPlaceName(ctx) : OWN_AREA_NAME;
  const area = node.areaId ? (ctx.areas.get(node.areaId)?.row.name ?? 'Bereich') : own;
  return [area, ...above.reverse().map((each) => each.name)].join(' / ');
}

/** A conversation's „Dateien“, newest first – for one who sees it (`seenChannel` before). */
export async function listSentFiles(
  deps: AppDeps,
  userId: string,
  row: ChatChannelRow,
): Promise<SentFile[]> {
  const rows = await deps.db
    .select()
    .from(chatFiles)
    .where(eq(chatFiles.channelId, row.id))
    .orderBy(desc(chatFiles.createdAt))
    .limit(500);
  const attachmentsOf = await filesById(
    deps,
    rows.map((each) => each.attachmentId),
  );
  const ctx = await cloudContext(deps.db, row.workspaceId, userId);
  const people = await authorsOf(
    deps.db,
    rows.map((each) => each.userId),
  );
  const nodeIds = rows.flatMap((each) => (each.nodeId ? [each.nodeId] : []));
  const nodes = nodeIds.length
    ? await deps.db.select().from(cloudNodes).where(inArray(cloudNodes.id, nodeIds))
    : [];
  const list: SentFile[] = [];
  for (const each of rows) {
    const found = nodes.find((node) => node.id === each.nodeId && !node.deletedAt);
    // A Cloud file or folder pointed to: as it is now; gone from Cloud, gone from the list.
    const pointed = each.nodeId === each.attachmentId;
    const attachment = pointed ? found && asReference(found) : attachmentsOf.get(each.attachmentId);
    if (!attachment) continue;
    // Its Cloud file only where the caller may see it.
    const node = found
      ? await loadNode(deps, userId, found.id).then(
          async () => ({
            id: found.id,
            name: found.name,
            parentId: found.parentId,
            place: await placeName(deps, ctx, found),
          }),
          () => null,
        )
      : null;
    // A pointed Cloud file that the caller may not see: not its name and size as they are now.
    if (pointed && !node) continue;
    list.push({
      attachment,
      author: each.userId ? (people.get(each.userId) ?? null) : null,
      messageId: each.messageId,
      createdAt: each.createdAt.toISOString(),
      node,
    });
  }
  return list;
}

/**
 * „Verschieben“ / „Ablegen“: a chat's file to the place asked. In Cloud already (an area's
 * chat), it moves there; else a copy is filed there.
 */
export async function fileSentFile(
  deps: AppDeps,
  userId: string,
  attachmentId: string,
  input: SentFilePlace,
  /** The conversation is the caller's to see (`seenChannel`). */
  seen: (channelId: string) => Promise<unknown>,
): Promise<{ nodeId: string; name: string; place: string }> {
  // A Cloud file pointed to may stand in several conversations: the first the caller sees.
  const rows = await deps.db
    .select()
    .from(chatFiles)
    .where(eq(chatFiles.attachmentId, attachmentId));
  let row: (typeof rows)[number] | undefined;
  for (const each of rows) {
    if (
      await seen(each.channelId).then(
        () => true,
        () => false,
      )
    ) {
      row = each;
      break;
    }
  }
  if (!row) throw notFound('Diese Datei gibt es nicht mehr.');
  const { parentId, areaId } = input;
  const live = row.nodeId
    ? (await deps.db.select().from(cloudNodes).where(eq(cloudNodes.id, row.nodeId)))[0]
    : undefined;
  let nodeId: string;
  let name: string;
  const pointed = row.nodeId === attachmentId;
  // Moved where the caller may change it (an area's chat, a Cloud file pointed to); one filed
  // by someone else into their own files stays theirs – the caller gets a copy.
  const movable =
    live &&
    !live.deletedAt &&
    (pointed ||
      (await loadNode(deps, userId, live.id, 'edit').then(
        () => true,
        () => false,
      )));
  if (live && movable) {
    const moved = await moveNodes(deps, userId, { ids: [live.id], parentId, areaId });
    const refused = moved.skipped[0];
    if (refused) throw badRequest(refused.reason);
    nodeId = live.id;
    name = live.name;
  } else {
    const attachment = (await filesById(deps, [attachmentId])).get(attachmentId);
    if (!attachment) throw notFound('Diese Datei gibt es nicht mehr.');
    const { node } = await storeUpload(
      deps,
      userId,
      row.workspaceId,
      {
        name: attachment.name,
        keepBoth: true,
        ...(parentId ? { parentId } : areaId ? { areaId } : {}),
      },
      await bytesOf(deps, attachment),
    );
    nodeId = node.id;
    name = node.name;
  }
  // The conversation's link follows the file where it moved, or is the first one filed; a copy
  // of one filed already is the caller's own and leaves the link (others see theirs) alone.
  if (movable || !live || live.deletedAt)
    await deps.db
      .update(chatFiles)
      .set({ nodeId })
      .where(and(eq(chatFiles.messageId, row.messageId), eq(chatFiles.attachmentId, attachmentId)));
  const [node] = await deps.db.select().from(cloudNodes).where(eq(cloudNodes.id, nodeId));
  const ctx = await cloudContext(deps.db, row.workspaceId, userId);
  return { nodeId, name, place: node ? await placeName(deps, ctx, node) : '' };
}
