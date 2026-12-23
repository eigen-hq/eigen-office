import { createCanvas } from '@napi-rs/canvas';
import { COVER_BANNER_PRESETS, type MailboxCover, type MailboxCovers } from '@slider/shared';
import { and, eq, isNull, like } from 'drizzle-orm';
import { headCovers } from '../db/schema';
import type { AppDeps } from '../deps';
import { badRequest } from '../http/errors';
import { imageSize } from '../import/any-file';
import { loadImage } from '../import/load-image';
import { fileUrl } from '../storage/file-urls';
import { ownAccount } from './mail';
import decodeHeic from 'heic-decode';
import { checkUpload, MAX_PICTURE_BYTES, MAX_PICTURE_PIXELS } from './user-pictures';
import { requireRole } from './workspaces/roles';

/*
 * A head's picture: an area's for all who see it (`area:<id>`, no `userId`), and – the first –
 * a mailbox's picture over its page's head – its name, its path, its buttons (the user,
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
/** What a row keeps: its blob, and whether the head's band of it is dark. */
export interface Kept {
  key?: string;
  dark?: boolean;
  /** One of the app's own banners instead (`setMailboxPreset`): no blob of ours. */
  preset?: string;
}
/**
 * The banner a row keeps, by the name it is offered under (`COVER_BANNERS`). One kept in a fixed
 * colouring from before (`strom-glut`) is its motif's; one we no longer have (`berge-tag`) is none:
 * the head shows its default.
 */
const presetOf = (cover: unknown): string | null => {
  const preset = cover && typeof cover === 'object' ? (cover as Kept).preset : undefined;
  if (typeof preset !== 'string') return null;
  const [motif] = preset.split('-');
  return COVER_BANNER_PRESETS.find((offered) => offered === `${motif}-tag`) ?? null;
};
/** The blob a row keeps; `null`: none, or one from before (the pages' covers had other shapes). */
export const keyOf = (cover: unknown): string | null =>
  cover && typeof cover === 'object' && typeof (cover as { key?: unknown }).key === 'string'
    ? (cover as { key: string }).key
    : null;
const shownOf = (cover: unknown): MailboxCover | null => {
  const preset = presetOf(cover);
  if (preset) return { url: `/covers/${preset}-hell.webp`, dark: null, preset };
  const key = keyOf(cover);
  if (!key) return null;
  const dark = (cover as Kept).dark;
  return { url: fileUrl(key), dark: typeof dark === 'boolean' ? dark : null };
};
/**
 * The head's band of a picture as wide as a window's head is (about ten times as wide as high,
 * from its middle, as `object-cover` shows it): dark on the whole – its relative luminance under
 * a half – or light.
 */
const HEAD_BAND = 10;

/** Whether the head's band of a drawn picture (`width` × `height`) is dark – see `HEAD_BAND`. */
function headIsDark(
  context: ReturnType<ReturnType<typeof createCanvas>['getContext']>,
  width: number,
  height: number,
): boolean {
  const bandHigh = Math.max(1, Math.min(height, Math.round(width / HEAD_BAND)));
  const pixels = context.getImageData(0, Math.floor((height - bandHigh) / 2), width, bandHigh).data;
  // Every fourth pixel is plenty for a mean.
  let sum = 0;
  let count = 0;
  for (let at = 0; at < pixels.length; at += 16) {
    const linear = (value: number) => {
      const c = value / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    sum +=
      0.2126 * linear(pixels[at]!) +
      0.7152 * linear(pixels[at + 1]!) +
      0.0722 * linear(pixels[at + 2]!);
    count += 1;
  }
  // Where black and white words read alike well (WCAG: the luminance of equal contrast to both).
  return sum / Math.max(1, count) < 0.179;
}

/**
 * The tone of a kept picture from before it was measured, measured now and kept – `null` when its
 * blob is gone or unreadable.
 */
async function measureKept(
  deps: Pick<AppDeps, 'db' | 'storage'>,
  row: CoverHead,
  key: string,
): Promise<boolean | null> {
  const bytes = await deps.storage.get(key);
  if (!bytes) return null;
  const image = await loadImage(bytes, MAX_PICTURE_PIXELS).catch(() => null);
  if (!image || image.width < 1 || image.height < 1) return null;
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  const dark = headIsDark(context, image.width, image.height);
  await deps.db
    .update(headCovers)
    .set({ cover: { key, dark } satisfies Kept })
    .where(whereHead(row));
  return dark;
}

/** An iPhone's photo (HEIC/HEIF, by its first bytes): browsers and our canvas cannot read it. */
const isHeif = (bytes: Uint8Array): boolean => {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  return (
    ascii(4, 8) === 'ftyp' &&
    ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'hevm', 'hevs', 'mif1', 'msf1'].includes(
      ascii(8, 12),
    )
  );
};

/**
 * An upload made readable: a HEIC/HEIF as a PNG (libheif, `heic-decode`), anything else as it
 * came – then checked as every picture (`checkUpload`).
 */
async function fromHeif(bytes: Uint8Array): Promise<Uint8Array> {
  if (!isHeif(bytes)) {
    checkUpload(bytes);
    return bytes;
  }
  if (bytes.byteLength > MAX_PICTURE_BYTES)
    throw badRequest('Das Bild ist zu groß – höchstens 15 MB.');
  const unreadable = () => {
    throw badRequest('Das Bild ließ sich nicht lesen.');
  };
  const found = await decodeHeic.all({ buffer: bytes }).catch(unreadable);
  let image: { width: number; height: number; data: Uint8ClampedArray };
  try {
    const first = found[0] ?? unreadable();
    // Before it is decoded: a small file can claim any size.
    if (first.width * first.height > MAX_PICTURE_PIXELS)
      throw badRequest('Das Bild hat zu viele Pixel – höchstens 40 Megapixel.');
    image = await first.decode().catch(unreadable);
  } finally {
    found.dispose();
  }
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  const pixels = context.createImageData(image.width, image.height);
  pixels.data.set(image.data);
  context.putImageData(pixels, 0, 0);
  return new Uint8Array(await canvas.encode('png'));
}

/**
 * `bytes` as a JPEG at most `WIDE` wide and `TALLEST` times as tall, and whether its head's band
 * is dark – refused when no picture.
 */
async function wideJpeg(bytes: Uint8Array): Promise<{ jpeg: Uint8Array; dark: boolean }> {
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
  const dark = headIsDark(context, width, height);
  return { jpeg: new Uint8Array(await canvas.encode('jpeg', 85)), dark };
}

/** A head's picture's row: one's own (a mailbox's) or everyone's (`userId` null, an area's). */
export interface CoverHead {
  workspaceId: string;
  userId: string | null;
  head: string;
}
const whereHead = ({ workspaceId, userId, head }: CoverHead) =>
  and(
    eq(headCovers.workspaceId, workspaceId),
    userId ? eq(headCovers.userId, userId) : isNull(headCovers.userId),
    eq(headCovers.head, head),
  );

/** The pictures of heads starting with `prefix` (`mail:`, `area:`), by what follows it. */
export async function listCovers(
  deps: Pick<AppDeps, 'db' | 'storage'>,
  workspaceId: string,
  userId: string | null,
  prefix: string,
): Promise<Record<string, MailboxCover>> {
  const rows = await deps.db
    .select({ head: headCovers.head, cover: headCovers.cover })
    .from(headCovers)
    .where(
      and(
        eq(headCovers.workspaceId, workspaceId),
        userId ? eq(headCovers.userId, userId) : isNull(headCovers.userId),
        like(headCovers.head, `${prefix}%`),
      ),
    );
  const covers: Record<string, MailboxCover> = {};
  for (const row of rows) {
    const shown = shownOf(row.cover);
    if (!shown) continue;
    // Kept before its tone was measured: measured once now (the next list has it).
    if (shown.dark === null && !shown.preset)
      shown.dark = await measureKept(
        deps,
        { workspaceId, userId, head: row.head },
        keyOf(row.cover)!,
      );
    covers[row.head.slice(prefix.length)] = shown;
  }
  return covers;
}

/** `kept` as the head's picture; the blob of the one before goes. */
export async function keepCover(deps: AppDeps, at: CoverHead, kept: Kept): Promise<void> {
  const [before] = await deps.db
    .select({ cover: headCovers.cover })
    .from(headCovers)
    .where(whereHead(at));
  await deps.db
    .insert(headCovers)
    .values({ ...at, cover: kept })
    .onConflictDoUpdate({
      target: [headCovers.workspaceId, headCovers.userId, headCovers.head],
      set: { cover: kept, updatedAt: new Date() },
    });
  const old = keyOf(before?.cover);
  if (old) await deps.storage.delete(old).catch(() => undefined);
}

/** `bytes` drawn and kept as the head's picture, its blob at `key`; as it is shown. */
export async function drawCover(
  deps: AppDeps,
  at: CoverHead,
  bytes: Uint8Array,
  key: string,
): Promise<MailboxCover> {
  const drawn = await wideJpeg(await fromHeif(bytes));
  await deps.storage.put(key, drawn.jpeg);
  await keepCover(deps, at, { key, dark: drawn.dark });
  return { url: fileUrl(key), dark: drawn.dark };
}

/** One of the app's own banners as the head's picture: kept by its name. */
export async function presetCover(
  deps: AppDeps,
  at: CoverHead,
  preset: string,
): Promise<MailboxCover> {
  const offered = presetOf({ preset });
  if (!offered) throw badRequest('Dieses Bild gibt es nicht.');
  const kept: Kept = { preset: offered };
  await keepCover(deps, at, kept);
  return shownOf(kept)!;
}

/** The head's picture gone, row and blob – none there is fine. */
export async function dropCover(deps: AppDeps, at: CoverHead): Promise<void> {
  const [before] = await deps.db
    .delete(headCovers)
    .where(whereHead(at))
    .returning({ cover: headCovers.cover });
  const old = keyOf(before?.cover);
  if (old) await deps.storage.delete(old).catch(() => undefined);
}

/** `GET /workspaces/:id/mail/covers`: one's mailboxes' pictures there. */
export async function listMailboxCovers(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
): Promise<MailboxCovers> {
  await requireRole(deps.db, workspaceId, userId);
  return listCovers(deps, workspaceId, userId, 'mail:');
}

/** Keeps `bytes` as the picture of one's mailbox `accountId`; as it is shown. */
export async function setMailboxCover(
  deps: AppDeps,
  userId: string,
  accountId: string,
  bytes: Uint8Array,
): Promise<MailboxCover> {
  const account = await ownAccount(deps, userId, accountId);
  const at = { workspaceId: account.workspaceId, userId, head: headOf(account.id) };
  return drawCover(deps, at, bytes, coverKey(userId));
}

/**
 * One of the app's own banners as the picture of one's mailbox `accountId` (the user,
 * 2026-12-20): kept by its name, light and dark are the app's – an upload before goes.
 */
export async function setMailboxPreset(
  deps: AppDeps,
  userId: string,
  accountId: string,
  preset: string,
): Promise<MailboxCover> {
  const account = await ownAccount(deps, userId, accountId);
  return presetCover(
    deps,
    { workspaceId: account.workspaceId, userId, head: headOf(account.id) },
    preset,
  );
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
  await dropCover(deps, { workspaceId, userId, head: headOf(accountId) });
}

/*
 * A person's own picture (the user, 2026-12-21): each sets theirs for themselves – in the chat with
 * oneself – and whoever chats with them sees it over that chat's head. One per person and
 * workspace (`person`, their `userId`).
 */
const PERSON_HEAD = 'person';
const personHead = (workspaceId: string, userId: string): CoverHead => ({
  workspaceId,
  userId,
  head: PERSON_HEAD,
});

/** `GET /workspaces/:id/member-covers`: the workspace's people's own pictures, by their id. */
export async function listPeopleCovers(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
): Promise<MailboxCovers> {
  await requireRole(deps.db, workspaceId, userId);
  const rows = await deps.db
    .select({ userId: headCovers.userId, cover: headCovers.cover })
    .from(headCovers)
    .where(and(eq(headCovers.workspaceId, workspaceId), eq(headCovers.head, PERSON_HEAD)));
  const covers: MailboxCovers = {};
  for (const row of rows) {
    const shown = row.userId ? shownOf(row.cover) : null;
    if (shown && row.userId) covers[row.userId] = shown;
  }
  return covers;
}

/** `PUT /workspaces/:id/me/cover`: one's own picture – an upload or one of the app's banners. */
export async function setOwnCover(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  input: { bytes: Uint8Array } | { preset: string },
): Promise<MailboxCover> {
  await requireRole(deps.db, workspaceId, userId);
  const at = personHead(workspaceId, userId);
  return 'preset' in input
    ? presetCover(deps, at, input.preset)
    : drawCover(deps, at, input.bytes, `users/${userId}/covers/${crypto.randomUUID()}.jpg`);
}

/** `DELETE /workspaces/:id/me/cover`: the app's default again. */
export async function deleteOwnCover(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
): Promise<void> {
  await requireRole(deps.db, workspaceId, userId);
  await dropCover(deps, personHead(workspaceId, userId));
}
