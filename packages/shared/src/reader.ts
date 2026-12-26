/** A stretch of a page as fractions of its width and height, from its top left corner. */
interface ReaderRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A signature is a small picture: a PNG as a data URL. */
export const READER_SIGNATURE_PREFIX = 'data:image/png;base64,';

/**
 * One thing filled in. `field`: a form field of the file, by its name (`id` is `field:<name>`),
 * a text or whether it is ticked or which choice is picked. The others lie on a page where they
 * were put: `text` typed there, `check` a tick, `signature` a signature's picture.
 */
export type ReaderMarkBody =
  | { kind: 'field'; page: number; name: string; value: string | boolean }
  /** `size`: in points of the page. */
  | { kind: 'text'; page: number; rect: ReaderRect; text: string; size: number }
  | { kind: 'check'; page: number; rect: ReaderRect }
  | { kind: 'signature'; page: number; rect: ReaderRect; image: string };

// ── Comments ────────────────────────────────────────────────────────────────

/**
 * Where a comment points: a page, and on it a stretch (a box drawn, or the box round the words
 * picked – their lines in `rects`, their words in `quote`). Without `rect` it is the whole page.
 */
export interface ReaderAnchor {
  page: number;
  rect?: ReaderRect;
  rects?: ReaderRect[];
  quote?: string;
}
