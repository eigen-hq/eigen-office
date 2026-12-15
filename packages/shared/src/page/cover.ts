import { z } from 'zod';
import { imageCreditSchema } from '../editing';
import { newLineId, type Line } from './write';
import type { PhotoProvider } from '../integrations';

/*
 * A page's „Hintergrundbild“: a picture or a video behind its path, title and tools – kept in its
 * file's front matter (`cover: {…}`, JSON is YAML), so it goes with the page wherever the file
 * goes (a copy, a version, the download) and the page's own typing never touches it
 * (`write.ts` keeps the front matter as it stands).
 */

/** How a video plays: over and over, or on to its end and back again. */
export const PAGE_COVER_MOTIONS = ['loop', 'bounce'] as const;
export const pageCoverMotionSchema = z.enum(PAGE_COVER_MOTIONS);
export type PageCoverMotion = z.infer<typeof pageCoverMotionSchema>;

/**
 * Which part of a picture taller than its field shows: from its top (0) to its bottom (100) – the
 * middle where none is set (`object-position`'s second value).
 */
export const pageCoverYSchema = z.number().min(0).max(100);

/** Where a photo service's pictures are shown from – no other address is fetched for a cover. */
export const PAGE_COVER_HOSTS = ['images.unsplash.com', 'images.pexels.com'] as const;

const photoUrlSchema = z.url().refine((url) => {
  const { protocol, hostname } = new URL(url);
  return protocol === 'https:' && (PAGE_COVER_HOSTS as readonly string[]).includes(hostname);
});

export const pageCoverSchema = z.union([
  /** A photo of the workspace's photo service, shown from there (hotlinked) with its credit. */
  z.object({ url: photoUrlSchema, credit: imageCreditSchema, y: pageCoverYSchema.optional() }),
  /** A picture or a video of one's own, a file beside the page. */
  z.object({
    fileId: z.string().min(1).max(64),
    video: z.boolean().optional(),
    motion: pageCoverMotionSchema.optional(),
    /** The page it was put up for (`app: 'pages'`): goes with it, not with a copy of the page. */
    of: z.string().min(1).max(64).optional(),
    y: pageCoverYSchema.optional(),
  }),
]);
export type PageCover = z.infer<typeof pageCoverSchema>;

/**
 * `PUT /documents/:id/cover`: a photo picked, a file taken, how its video plays, which part of it
 * shows – or none.
 */
export const setPageCoverInputSchema = z.union([
  z.object({ photoId: z.string().min(1).max(200) }),
  z.object({ fileId: z.string().min(1).max(64), motion: pageCoverMotionSchema.optional() }),
  z.object({ motion: pageCoverMotionSchema }),
  z.object({ y: pageCoverYSchema }),
  z.object({ remove: z.literal(true) }),
]);
export type SetPageCoverInput = z.infer<typeof setPageCoverInputSchema>;

/*
 * Cloud's pages without a file of their own have a „Hintergrundbild“ too, kept by their name (a
 * head): the workspace's pages one for everyone in it, one's own pages one's own – each of one's
 * mailboxes its own (`mail:<id>`), „Post“ for all of them together. An area's views show its
 * Startseite's (`usePlaceCover`).
 */

/** The workspace's pages: one picture for everyone, set by who may edit there. */
export const SHARED_HEADS = ['overview', 'files', 'todos', 'agents', 'contacts'] as const;
/** One's own pages: one's own picture. */
export const OWN_HEADS = [
  'recent',
  'notes',
  'drafts',
  'calendar',
  'mail',
  'connections',
  'search',
] as const;
export type SharedHead = (typeof SHARED_HEADS)[number];
export type OwnHead = (typeof OWN_HEADS)[number];
/**
 * A head: one of those, one of one's mailboxes, or a conversation one sees – a chat's picture is
 * one's own, as a messenger's chat wallpaper.
 */
export type HeadKey = SharedHead | OwnHead | `mail:${string}` | `chat:${string}`;

// Short enough that `head:<key>` fits a cover's `of`.
const MAILBOX_HEAD = /^mail:([A-Za-z0-9_-]{1,48})$/;
const CHAT_HEAD = /^chat:([A-Za-z0-9_-]{1,48})$/;

export const isSharedHead = (key: string): key is SharedHead =>
  (SHARED_HEADS as readonly string[]).includes(key);
/** The mailbox a head is of; `null`: none. */
export const mailboxOfHead = (key: string) => MAILBOX_HEAD.exec(key)?.[1] ?? null;
export const mailboxHead = (accountId: string): HeadKey => `mail:${accountId}`;
/** The conversation a head is of; `null`: none. */
export const chatOfHead = (key: string) => CHAT_HEAD.exec(key)?.[1] ?? null;
export const chatHead = (channelId: string): HeadKey => `chat:${channelId}`;
export const isHeadKey = (key: string): key is HeadKey =>
  isSharedHead(key) ||
  (OWN_HEADS as readonly string[]).includes(key) ||
  MAILBOX_HEAD.test(key) ||
  CHAT_HEAD.test(key);

/**
 * `GET /workspaces/:id/heads`: the pictures of the heads one sees there, by head; the workspace's
 * photo service (`null`: none); whether one may set the workspace's pages' pictures.
 */
export interface HeadCovers {
  covers: Partial<Record<HeadKey, PageCover>>;
  photoSource: PhotoProvider | null;
  canEditShared: boolean;
}

const COVER_LINE = /^cover:\s*(.*)$/;

/** Where the front matter's lines are: its opening and closing `---`, or none. */
function frontOf(texts: readonly string[]): { close: number } | null {
  if (texts[0] !== '---') return null;
  // As `splitUnits` finds it.
  const close = texts.findIndex((text, index) => index > 0 && index < 60 && text === '---');
  return close > 0 ? { close } : null;
}

/** The cover the file's lines name; `null`: none, or none that can be read. */
export function readCover(texts: readonly string[]): PageCover | null {
  const front = frontOf(texts);
  if (!front) return null;
  for (let at = 1; at < front.close; at += 1) {
    const value = COVER_LINE.exec(texts[at]!)?.[1];
    if (value === undefined) continue;
    try {
      const parsed = pageCoverSchema.safeParse(JSON.parse(value));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }
  return null;
}

/** The file's lines with `cover` as its cover (`null`: none) – everything else as it was. */
export function writeCover(lines: readonly Line[], cover: PageCover | null): Line[] {
  const texts = lines.map((line) => line.text);
  const front = frontOf(texts);
  const line = cover ? { id: newLineId(), text: `cover: ${JSON.stringify(cover)}` } : null;
  if (!front) {
    if (!line) return [...lines];
    // A front matter of its own, a blank line after it as Markdown writes one.
    return [
      { id: newLineId(), text: '---' },
      line,
      { id: newLineId(), text: '---' },
      ...(texts[0]?.trim() === '' ? [] : [{ id: newLineId(), text: '' }]),
      ...lines,
    ];
  }
  const inside = lines.slice(1, front.close);
  const at = inside.findIndex((each) => COVER_LINE.test(each.text));
  const kept =
    at < 0
      ? line
        ? [...inside, line]
        : inside
      : line
        ? inside.map((each, index) => (index === at ? { ...each, text: line.text } : each))
        : inside.filter((_, index) => index !== at);
  const rest = lines.slice(front.close + 1);
  // Nothing left in it: the front matter goes, and the blank line it stood over.
  if (kept.length === 0) return rest[0]?.text.trim() === '' ? rest.slice(1) : rest;
  return [lines[0]!, ...kept, lines[front.close]!, ...rest];
}

/**
 * A page written anew as a whole (the AI's `write_page`): the front matter it had – its cover –
 * stays, unless the new text brings its own.
 */
export function keepFrontMatter(before: string, after: string): string {
  const lines = before.split('\n');
  const front = frontOf(lines.map((line) => line.replace(/\r$/, '')));
  if (!front || after.startsWith('---')) return after;
  return [...lines.slice(0, front.close + 1), '', after.replace(/^\n+/, '')].join('\n');
}
