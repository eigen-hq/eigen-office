import { createCanvas } from '@napi-rs/canvas';
import { and, asc, count, eq, inArray, sql } from 'drizzle-orm';
import {
  isEmojiName,
  MAX_EMOJI_NAME,
  MAX_WORKSPACE_EMOJI,
  type WorkspaceEmoji,
} from '@slider/shared';
import { chatChannels, chatMessages, chatReactions, users, workspaceEmoji } from '../db/schema';
import type { Database } from '../db/client';
import type { AppDeps } from '../deps';
import { badRequest, forbidden, isUniqueViolation, notFound } from '../http/errors';
import { blobKeys } from '../storage/blob-storage';
import { fileUrl } from '../storage/file-urls';
import { chatLive } from './chat';
import { checkUpload, readPicture } from './user-pictures';
import { requireRole } from './workspaces/roles';

/*
 * A workspace's own emoji: a picture a member adds under a name, written `:name:` in messages and
 * as a reaction. Only what we drew is kept – a small PNG, the whole picture in it, its see-through
 * parts too; nothing of the upload stays (a moving GIF stands still).
 */

/** Width and height of a kept emoji: sharp at the size of a large one on a fine screen. */
const SIDE = 128;

async function smallPng(bytes: Uint8Array): Promise<Uint8Array> {
  checkUpload(bytes);
  const image = await readPicture(bytes);
  const most = Math.max(image.width, image.height);
  const width = (image.width / most) * SIDE;
  const height = (image.height / most) * SIDE;
  const canvas = createCanvas(SIDE, SIDE);
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, (SIDE - width) / 2, (SIDE - height) / 2, width, height);
  return new Uint8Array(await canvas.encode('png'));
}

/** `GET /workspaces/:id/emoji`: all of them, by name. */
export async function listWorkspaceEmoji(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
): Promise<WorkspaceEmoji[]> {
  const role = await requireRole(deps.db, workspaceId, userId);
  const rows = await deps.db
    .select({
      name: workspaceEmoji.name,
      former: workspaceEmoji.former,
      key: workspaceEmoji.key,
      createdBy: workspaceEmoji.createdBy,
      by: users.name,
    })
    .from(workspaceEmoji)
    .leftJoin(users, eq(users.id, workspaceEmoji.createdBy))
    .where(eq(workspaceEmoji.workspaceId, workspaceId))
    .orderBy(asc(workspaceEmoji.name));
  return rows.map(({ name, former, key, createdBy, by }) => ({
    name,
    former,
    url: fileUrl(key),
    by,
    canDelete: role === 'admin' || createdBy === userId,
  }));
}

function checkName(name: string): void {
  if (!isEmojiName(name))
    throw badRequest(
      `Der Name braucht 2 bis ${MAX_EMOJI_NAME} Zeichen: kleine Buchstaben, Ziffern und „-“.`,
    );
}

const taken = (name: string) =>
  badRequest(`Ein Emoji „:${name}:“ gibt es schon – bitte ein anderer Name.`);

/** A name one has now is no other's former one any more: `:name:` means a single emoji. */
const claimName = (db: Pick<Database, 'update'>, workspaceId: string, name: string) =>
  db
    .update(workspaceEmoji)
    .set({ former: sql`${workspaceEmoji.former} - ${name}::text` })
    .where(
      and(
        eq(workspaceEmoji.workspaceId, workspaceId),
        sql`${workspaceEmoji.former} @> ${JSON.stringify([name])}::jsonb`,
      ),
    );

/** The reactions made with one in this workspace. */
const reactionsWith = (db: Pick<Database, 'select'>, workspaceId: string, name: string) =>
  and(
    eq(chatReactions.kind, `:${name}:`),
    inArray(
      chatReactions.messageId,
      db
        .select({ id: chatMessages.id })
        .from(chatMessages)
        .innerJoin(chatChannels, eq(chatChannels.id, chatMessages.channelId))
        .where(eq(chatChannels.workspaceId, workspaceId)),
    ),
  );

/** `PUT /workspaces/:id/emoji/:name`: adds one – a name that is taken is refused. */
export async function addWorkspaceEmoji(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  name: string,
  bytes: Uint8Array,
  /** The app's own: added again after a lost answer, it is there once. */
  id: string = crypto.randomUUID(),
): Promise<void> {
  await requireRole(
    deps.db,
    workspaceId,
    userId,
    'member',
    'Eigene Emoji fügen Mitglieder und Admins des Workspace hinzu.',
  );
  checkName(name);
  // In the workspace's folder: it goes with it.
  const key = `${blobKeys.workspacePrefix(workspaceId)}emoji/${id}.png`;
  const [[known], [same], [all]] = await Promise.all([
    deps.db
      .select({ createdBy: workspaceEmoji.createdBy })
      .from(workspaceEmoji)
      .where(and(eq(workspaceEmoji.workspaceId, workspaceId), eq(workspaceEmoji.key, key))),
    deps.db
      .select({ key: workspaceEmoji.key })
      .from(workspaceEmoji)
      .where(and(eq(workspaceEmoji.workspaceId, workspaceId), eq(workspaceEmoji.name, name))),
    deps.db
      .select({ count: count() })
      .from(workspaceEmoji)
      .where(eq(workspaceEmoji.workspaceId, workspaceId)),
  ]);
  // Its picture lies there already, whatever it is called by now – another's is not drawn over.
  if (known) {
    if (known.createdBy !== userId) throw notFound('Dieses Emoji gibt es nicht (mehr).');
    return;
  }
  if (same) throw taken(name);
  if ((all?.count ?? 0) >= MAX_WORKSPACE_EMOJI)
    throw badRequest(`Mehr als ${MAX_WORKSPACE_EMOJI} eigene Emoji gehen nicht.`);
  const drawn = await smallPng(bytes);
  await deps.storage.put(key, drawn);
  const kept = await deps.db
    .insert(workspaceEmoji)
    .values({ workspaceId, name, key, createdBy: userId, createdAt: deps.clock.now() })
    .onConflictDoNothing()
    .returning({ name: workspaceEmoji.name });
  if (kept.length === 0) {
    const [other] = await deps.db
      .select({ key: workspaceEmoji.key })
      .from(workspaceEmoji)
      .where(and(eq(workspaceEmoji.workspaceId, workspaceId), eq(workspaceEmoji.name, name)));
    // Both at once: the other one was first, its picture is this one.
    if (other?.key === key) return;
    await deps.storage.delete(key).catch(() => undefined);
    throw taken(name);
  }
  await claimName(deps.db, workspaceId, name);
  chatLive.publish(workspaceId, null, { type: 'emoji' });
}

/**
 * `PATCH /workspaces/:id/emoji/:name`: another name. Reactions made with it go along; messages stay
 * as written and find it by its former name. Who added it, or an admin.
 */
export async function renameWorkspaceEmoji(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  name: string,
  next: string,
): Promise<void> {
  const role = await requireRole(deps.db, workspaceId, userId);
  const at = and(eq(workspaceEmoji.workspaceId, workspaceId), eq(workspaceEmoji.name, name));
  const [row] = await deps.db.select().from(workspaceEmoji).where(at);
  if (!row) {
    // Sent again, its answer lost: it is called so already.
    const [done] = await deps.db
      .select({ former: workspaceEmoji.former })
      .from(workspaceEmoji)
      .where(and(eq(workspaceEmoji.workspaceId, workspaceId), eq(workspaceEmoji.name, next)));
    if (done?.former.includes(name)) return;
    throw notFound('Dieses Emoji gibt es nicht (mehr).');
  }
  if (role !== 'admin' && row.createdBy !== userId)
    throw forbidden('Das benennt um, wer es hinzugefügt hat, oder ein Admin.');
  checkName(next);
  if (next === name) return;
  try {
    await deps.db.transaction(async (tx) => {
      const renamed = await tx
        .update(workspaceEmoji)
        .set({ name: next, former: [...new Set([...row.former, name])] })
        .where(at)
        .returning({ name: workspaceEmoji.name });
      // Named otherwise or deleted at the same moment.
      if (renamed.length === 0) throw notFound('Dieses Emoji gibt es nicht (mehr).');
      await claimName(tx, workspaceId, next);
      await tx
        .update(chatReactions)
        .set({ kind: `:${next}:` })
        .where(reactionsWith(tx, workspaceId, name));
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw taken(next);
    throw error;
  }
  chatLive.publish(workspaceId, null, { type: 'emoji', renamed: { from: name, to: next } });
}

/**
 * `DELETE /workspaces/:id/emoji/:name`: gone with the reactions made with it; in messages its
 * `:name:` stays as words. Who added it, or an admin.
 */
export async function deleteWorkspaceEmoji(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  name: string,
): Promise<void> {
  const role = await requireRole(deps.db, workspaceId, userId);
  const at = and(eq(workspaceEmoji.workspaceId, workspaceId), eq(workspaceEmoji.name, name));
  const [row] = await deps.db.select().from(workspaceEmoji).where(at);
  if (!row) return;
  if (role !== 'admin' && row.createdBy !== userId)
    throw forbidden('Das löscht, wer es hinzugefügt hat, oder ein Admin.');
  await deps.db.transaction(async (tx) => {
    await tx.delete(workspaceEmoji).where(at);
    await tx.delete(chatReactions).where(reactionsWith(tx, workspaceId, name));
  });
  await deps.storage.delete(row.key).catch(() => undefined);
  chatLive.publish(workspaceId, null, { type: 'emoji', deleted: name });
}
