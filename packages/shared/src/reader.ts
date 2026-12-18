import { z } from 'zod';

/** A stretch of a page as fractions of its width and height, from its top left corner. */
export const readerRectSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().min(0).max(1),
  h: z.number().min(0).max(1),
});

export const MAX_READER_MARK_TEXT = 5000;
/** A signature is a small picture: a PNG as a data URL. */
export const MAX_READER_SIGNATURE_CHARS = 400_000;
export const READER_SIGNATURE_PREFIX = 'data:image/png;base64,';

const signatureImageSchema = z
  .string()
  .max(MAX_READER_SIGNATURE_CHARS)
  .refine((value) => value.startsWith(READER_SIGNATURE_PREFIX), 'Eine Unterschrift ist ein Bild.');

/**
 * One thing filled in. `field`: a form field of the file, by its name (`id` is `field:<name>`),
 * a text or whether it is ticked or which choice is picked. The others lie on a page where they
 * were put: `text` typed there, `check` a tick, `signature` a signature's picture.
 */
export const readerMarkBodySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('field'),
    page: z.number().int().min(0).max(100_000),
    name: z.string().min(1).max(500),
    value: z.union([z.string().max(MAX_READER_MARK_TEXT), z.boolean()]),
  }),
  z.object({
    kind: z.literal('text'),
    page: z.number().int().min(0).max(100_000),
    rect: readerRectSchema,
    text: z.string().max(MAX_READER_MARK_TEXT),
    /** In points of the page. */
    size: z.number().min(6).max(72),
  }),
  z.object({
    kind: z.literal('check'),
    page: z.number().int().min(0).max(100_000),
    rect: readerRectSchema,
  }),
  z.object({
    kind: z.literal('signature'),
    page: z.number().int().min(0).max(100_000),
    rect: readerRectSchema,
    image: signatureImageSchema,
  }),
]);
export type ReaderMarkBody = z.infer<typeof readerMarkBodySchema>;

// ── Comments ────────────────────────────────────────────────────────────────

/**
 * Where a comment points: a page, and on it a stretch (a box drawn, or the box round the words
 * picked – their lines in `rects`, their words in `quote`). Without `rect` it is the whole page.
 */
export const readerAnchorSchema = z.object({
  page: z.number().int().min(0).max(100_000),
  rect: readerRectSchema.optional(),
  rects: z.array(readerRectSchema).max(60).optional(),
  quote: z.string().max(600).optional(),
});
export type ReaderAnchor = z.infer<typeof readerAnchorSchema>;
