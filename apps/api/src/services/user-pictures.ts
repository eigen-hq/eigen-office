import { createCanvas } from '@napi-rs/canvas';
import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import type { AppDeps } from '../deps';
import { users, workspaceMembers } from '../db/schema';
import { badRequest } from '../http/errors';
import { imageSize } from '../import/any-file';
import { loadImage } from '../import/load-image';
import { fileUrl } from '../storage/file-urls';
import { imageMediaType } from './image-type';

/*
 * A person's own picture (Konto › Profil), shown wherever their avatar is. Only pictures we drew
 * are kept – a square JPEG, so nothing of the upload (its format, its EXIF and place) stays.
 */

/** Width and height of a kept picture: sharp across a side panel on a 2× screen (`PanelHead` `cover`). */
const SIDE = 1024;
/** An upload larger than this is refused. */
export const MAX_PICTURE_BYTES = 15_000_000;
/** Pixels an own picture may have (any phone's photo; decoding takes 4 bytes each). */
export const MAX_PICTURE_PIXELS = 40_000_000;

const pictureKey = (userId: string) => `users/${userId}/pictures/${crypto.randomUUID()}.jpg`;

/** An upload's picture (`checkUpload` first) – refused when it is too large to draw or none. */
export async function readPicture(bytes: Uint8Array) {
  const size = imageSize(bytes);
  if (size && size.width * size.height > MAX_PICTURE_PIXELS)
    throw badRequest('Das Bild hat zu viele Pixel – höchstens 40 Megapixel.');
  const image = await loadImage(bytes, MAX_PICTURE_PIXELS).catch(() => null);
  if (!image || image.width < 1 || image.height < 1)
    throw badRequest('Das Bild ließ sich nicht lesen.');
  return image;
}

/** The middle square of `bytes`, `SIDE` wide, as a JPEG – refused when it is no picture. */
async function squareJpeg(bytes: Uint8Array): Promise<Uint8Array> {
  const image = await readPicture(bytes);
  const side = Math.min(image.width, image.height);
  const canvas = createCanvas(SIDE, SIDE);
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    image,
    (image.width - side) / 2,
    (image.height - side) / 2,
    side,
    side,
    0,
    0,
    SIDE,
    SIDE,
  );
  return new Uint8Array(await canvas.encode('jpeg', 88));
}

export function checkUpload(bytes: Uint8Array): void {
  if (bytes.byteLength === 0) throw badRequest('Bitte ein Bild mitsenden.');
  if (bytes.byteLength > MAX_PICTURE_BYTES)
    throw badRequest('Das Bild ist zu groß – höchstens 15 MB.');
  if (!imageMediaType(bytes))
    throw badRequest('Das geht nicht als Bild – bitte ein Foto als JPEG, PNG oder WebP.');
}

/** An upload as it is kept: its middle square, drawn anew – refused when it is no picture. */
export async function squarePicture(bytes: Uint8Array): Promise<Uint8Array> {
  checkUpload(bytes);
  return squareJpeg(bytes);
}

/** The person's picture as a link, `null` without one. */
export const pictureUrl = (key: string | null): string | null => (key ? fileUrl(key) : null);

/** Keeps `bytes` (an upload) as the person's picture. */
export async function setUserPicture(
  deps: AppDeps,
  userId: string,
  bytes: Uint8Array,
): Promise<string> {
  const drawn = await squarePicture(bytes);
  const key = pictureKey(userId);
  await deps.storage.put(key, drawn);
  const [before] = await deps.db
    .select({ picture: users.picture })
    .from(users)
    .where(eq(users.id, userId));
  await deps.db.update(users).set({ picture: key }).where(eq(users.id, userId));
  if (before?.picture) await deps.storage.delete(before.picture).catch(() => undefined);
  return fileUrl(key);
}

/** Back to the picture seeded by the name. */
export async function deleteUserPicture(deps: AppDeps, userId: string): Promise<void> {
  const [before] = await deps.db
    .select({ picture: users.picture })
    .from(users)
    .where(eq(users.id, userId));
  if (!before?.picture) return;
  await deps.db.update(users).set({ picture: null }).where(eq(users.id, userId));
  await deps.storage.delete(before.picture).catch(() => undefined);
}

/**
 * The pictures of the people the viewer sees – those in a workspace with them, and their own –
 * by user id, as links (`/files/…`, valid for hours: asked again before they run out).
 */
export async function peoplePictures(
  deps: AppDeps,
  userId: string,
): Promise<Record<string, string>> {
  const mine = deps.db
    .select({ workspaceId: workspaceMembers.workspaceId })
    .from(workspaceMembers)
    .where(eq(workspaceMembers.userId, userId));
  const [rows, own] = await Promise.all([
    deps.db
      .selectDistinct({ id: users.id, picture: users.picture })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(and(inArray(workspaceMembers.workspaceId, mine), isNotNull(users.picture))),
    deps.db
      .select({ id: users.id, picture: users.picture })
      .from(users)
      .where(and(eq(users.id, userId), isNotNull(users.picture))),
  ]);
  return Object.fromEntries(
    [...rows, ...own].flatMap((row) => (row.picture ? [[row.id, fileUrl(row.picture)]] : [])),
  );
}
