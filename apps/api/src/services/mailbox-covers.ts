import { createCanvas } from '@napi-rs/canvas';
import type { MailboxCovers } from '@slider/shared';
import { and, eq, like } from 'drizzle-orm';
import { headCovers } from '../db/schema';
import type { AppDeps } from '../deps';
import { badRequest } from '../http/errors';
import { imageSize } from '../import/any-file';
import { loadImage } from '../import/load-image';
import { fileUrl } from '../storage/file-urls';
import { ownAccount } from './mail';
import { checkUpload, MAX_PICTURE_PIXELS } from './user-pictures';
import { requireRole } from './workspaces/roles';

/*
 * A mailbox's picture over its page's head – its name, its path, its buttons (the user,
 * 2026-12-19): one's own, for each of one's mailboxes, kept by its head (`mail:<id>`) in
 * `head_covers`. Only what we drew is kept – a JPEG at most `WIDE` wide, nothing of the upload
 * (its format, its EXIF and place) stays, as with one's own picture (`user-pictures.ts`).
 */

/** Wide enough for a wide window's head at twice its pixels. */
const WIDE = 2400;
/** A picture far taller than wide is only its middle band: the head is wide, never tall. */
const TALLEST = 1.5;

const headOf = (accountId: string) => `mail:${accountId}`;
const coverKey = (userId: string) => `users/${userId}/mail-covers/${crypto.randomUUID()}.jpg`;
/** The blob a row keeps; `null`: none, or one from before (the pages' covers had other shapes). */
const keyOf = (cover: unknown): string | null =>
  cover && typeof cover === 'object' && typeof (cover as { key?: unknown }).key === 'string'
    ? (cover as { key: string }).key
    : null;

/** `bytes` as a JPEG at most `WIDE` wide and `TALLEST` times as tall – refused when no picture. */
async function wideJpeg(bytes: Uint8Array): Promise<Uint8Array> {
  const refusal = 'Das Bild ließ sich nicht lesen.';
  const size = imageSize(bytes);
  if (size && size.width * size.height > MAX_PICTURE_PIXELS)
    throw badRequest('Das Bild hat zu viele Pixel – höchstens 40 Megapixel.');
  const image = await loadImage(bytes, MAX_PICTURE_PIXELS).catch(() => {
    throw badRequest(refusal);
  });
  if (image.width < 1 || image.height < 1) throw badRequest(refusal);
  const band = Math.min(image.height, Math.round(image.width * TALLEST));
  const scale = Math.min(1, WIDE / image.width);
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(band * scale));
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, (image.height - band) / 2, image.width, band, 0, 0, width, height);
  return new Uint8Array(await canvas.encode('jpeg', 85));
}

const mine = (userId: string, workspaceId: string, head: string) =>
  and(
    eq(headCovers.workspaceId, workspaceId),
    eq(headCovers.userId, userId),
    eq(headCovers.head, head),
  );

/** `GET /workspaces/:id/mail/covers`: one's mailboxes' pictures there. */
export async function listMailboxCovers(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
): Promise<MailboxCovers> {
  await requireRole(deps.db, workspaceId, userId);
  const rows = await deps.db
    .select({ head: headCovers.head, cover: headCovers.cover })
    .from(headCovers)
    .where(
      and(
        eq(headCovers.workspaceId, workspaceId),
        eq(headCovers.userId, userId),
        like(headCovers.head, 'mail:%'),
      ),
    );
  const covers: MailboxCovers = {};
  for (const row of rows) {
    const key = keyOf(row.cover);
    if (key) covers[row.head.slice('mail:'.length)] = fileUrl(key);
  }
  return covers;
}

/** Keeps `bytes` as the picture of one's mailbox `accountId`; its link. */
export async function setMailboxCover(
  deps: AppDeps,
  userId: string,
  accountId: string,
  bytes: Uint8Array,
): Promise<string> {
  const account = await ownAccount(deps, userId, accountId);
  checkUpload(bytes);
  const drawn = await wideJpeg(bytes);
  const key = coverKey(userId);
  await deps.storage.put(key, drawn);
  const head = headOf(account.id);
  const where = mine(userId, account.workspaceId, head);
  const [before] = await deps.db.select({ cover: headCovers.cover }).from(headCovers).where(where);
  await deps.db
    .insert(headCovers)
    .values({ workspaceId: account.workspaceId, userId, head, cover: { key } })
    .onConflictDoUpdate({
      target: [headCovers.workspaceId, headCovers.userId, headCovers.head],
      set: { cover: { key }, updatedAt: new Date() },
    });
  const old = keyOf(before?.cover);
  if (old) await deps.storage.delete(old).catch(() => undefined);
  return fileUrl(key);
}

/** The picture of one's mailbox `accountId` gone – none there is fine. */
export async function deleteMailboxCover(
  deps: AppDeps,
  userId: string,
  accountId: string,
): Promise<void> {
  const account = await ownAccount(deps, userId, accountId, { calendar: true });
  await dropMailboxCover(deps, userId, account.workspaceId, account.id);
}

/** Its row and its blob gone – also as its mailbox goes (`deleteMailAccount`). */
export async function dropMailboxCover(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  accountId: string,
): Promise<void> {
  const where = mine(userId, workspaceId, headOf(accountId));
  const [before] = await deps.db
    .delete(headCovers)
    .where(where)
    .returning({ cover: headCovers.cover });
  const old = keyOf(before?.cover);
  if (old) await deps.storage.delete(old).catch(() => undefined);
}
