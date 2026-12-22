import { createCanvas } from '@napi-rs/canvas';
import { and, asc, count, eq, inArray } from 'drizzle-orm';
import {
  isEmojiName,
  MAX_EMOJI_NAME,
  MAX_WORKSPACE_EMOJI,
  type WorkspaceEmoji,
} from '@slider/shared';
import {
  senderChannels,
  senderMessages,
  senderReactions,
  users,
  workspaceEmoji,
} from '../db/schema';
import type { AppDeps } from '../deps';
import { badRequest, forbidden } from '../http/errors';
import { loadImage } from '../import/load-image';
import { blobKeys } from '../storage/blob-storage';
import { fileUrl } from '../storage/file-urls';
import { senderLive } from './sender';
import { checkUpload, MAX_PICTURE_PIXELS } from './user-pictures';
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
  const image = await loadImage(bytes, MAX_PICTURE_PIXELS).catch(() => {
    throw badRequest('Das Bild ließ sich nicht lesen.');
  });
  const most = Math.max(image.width, image.height);
  if (most < 1) throw badRequest('Das Bild ließ sich nicht lesen.');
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
      key: workspaceEmoji.key,
      createdBy: workspaceEmoji.createdBy,
      by: users.name,
    })
    .from(workspaceEmoji)
    .leftJoin(users, eq(users.id, workspaceEmoji.createdBy))
    .where(eq(workspaceEmoji.workspaceId, workspaceId))
    .orderBy(asc(workspaceEmoji.name));
  return rows.map(({ name, key, createdBy, by }) => ({
    name,
    url: fileUrl(key),
    by,
    canDelete: role === 'admin' || createdBy === userId,
  }));
}

/** `PUT /workspaces/:id/emoji/:name`: adds one – a name that is taken is refused. */
export async function addWorkspaceEmoji(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  name: string,
  bytes: Uint8Array,
): Promise<void> {
  await requireRole(
    deps.db,
    workspaceId,
    userId,
    'member',
    'Eigene Emoji fügen Mitglieder und Admins des Workspace hinzu.',
  );
  if (!isEmojiName(name))
    throw badRequest(
      `Der Name braucht 2 bis ${MAX_EMOJI_NAME} Zeichen: kleine Buchstaben, Ziffern und „-“.`,
    );
  const taken = () => badRequest(`Ein Emoji „:${name}:“ gibt es schon – bitte ein anderer Name.`);
  const [[same], [all]] = await Promise.all([
    deps.db
      .select({ name: workspaceEmoji.name })
      .from(workspaceEmoji)
      .where(and(eq(workspaceEmoji.workspaceId, workspaceId), eq(workspaceEmoji.name, name))),
    deps.db
      .select({ count: count() })
      .from(workspaceEmoji)
      .where(eq(workspaceEmoji.workspaceId, workspaceId)),
  ]);
  if (same) throw taken();
  if ((all?.count ?? 0) >= MAX_WORKSPACE_EMOJI)
    throw badRequest(`Mehr als ${MAX_WORKSPACE_EMOJI} eigene Emoji gehen nicht.`);
  const drawn = await smallPng(bytes);
  // In the workspace's folder: it goes with it.
  const key = `${blobKeys.workspacePrefix(workspaceId)}emoji/${crypto.randomUUID()}.png`;
  await deps.storage.put(key, drawn);
  const kept = await deps.db
    .insert(workspaceEmoji)
    .values({ workspaceId, name, key, createdBy: userId, createdAt: deps.clock.now() })
    .onConflictDoNothing()
    .returning({ name: workspaceEmoji.name });
  if (kept.length === 0) {
    await deps.storage.delete(key).catch(() => undefined);
    throw taken();
  }
  senderLive.publish(workspaceId, null, { type: 'emoji' });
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
    await tx
      .delete(senderReactions)
      .where(
        and(
          eq(senderReactions.kind, `:${name}:`),
          inArray(
            senderReactions.messageId,
            tx
              .select({ id: senderMessages.id })
              .from(senderMessages)
              .innerJoin(senderChannels, eq(senderChannels.id, senderMessages.channelId))
              .where(eq(senderChannels.workspaceId, workspaceId)),
          ),
        ),
      );
  });
  await deps.storage.delete(row.key).catch(() => undefined);
  senderLive.publish(workspaceId, null, { type: 'emoji', deleted: name });
}
