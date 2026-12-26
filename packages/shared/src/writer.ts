import { z } from 'zod';
import { authorSchema } from './model';
import { imageCreditSchema } from './editing';

/*
 * Text documents, as the server reads and changes them: a document is a text file (.odt, .md) in
 * the workspace's Cloud – its id is the file's. It is changed by operations on paragraph ids, made on the server
 * (`page-live.ts` from what is typed in a page through Yjs, MCP's `edit_document`); each step is
 * written into the file (`@slider/odt`) as its next version.
 */

/** Lengths of a page and of a paragraph's look are points (1/72 inch), as CSS `pt`. */
const points = z.number().finite();

/** An id inside the file (`xml:id`, a table's or a picture's name): safe as an XML name. */
const writerIdSchema = z.string().regex(/^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/);

const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** A link a document may carry: the web, a mail, a phone number – nothing that runs. */
export const isWriterLink = (href: string): boolean => /^(https?:\/\/|mailto:|tel:)/i.test(href);

export const MAX_PARAGRAPH_TEXT = 20_000;
const MAX_PARAGRAPH_RUNS = 400;

/** A picture standing in a paragraph. */
const writerPictureSchema = z.object({
  /** Its part in the file (`Pictures/…`). */
  path: z.string().max(300),
  width: points,
  height: points,
  /** A photo service's photo: who took it, read from the file (`svg:desc`). */
  credit: imageCreditSchema.optional(),
});
export type WriterPicture = z.infer<typeof writerPictureSchema>;

/** The one character a picture standing in a line is in the text: every place counts it as one. */
export const WRITER_PICTURE_CHAR = '\uFFFC';

/** A stretch of text of one look. The marks say how it looks, not how it differs. */
const writerRunSchema = z.object({
  text: z.string().max(MAX_PARAGRAPH_TEXT),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  strike: z.boolean().optional(),
  /** Its own colour; absent: the paragraph's. */
  color: colorSchema.optional(),
  /** A marker behind it. */
  highlight: colorSchema.optional(),
  link: z.string().max(2000).refine(isWriterLink).optional(),
  /** Its own font (a family's name) and size; absent: the paragraph's. */
  font: z.string().max(200).optional(),
  size: points.optional(),
  /** The file's own style of this stretch: kept through an edit, so nothing of it is lost. */
  style: z.string().max(200).optional(),
  /** A picture standing in the line like a letter: the stretch is `WRITER_PICTURE_CHAR` alone. */
  picture: writerPictureSchema.optional(),
});
export type WriterRun = z.infer<typeof writerRunSchema>;

export const WRITER_KINDS = [
  'text',
  'title',
  'subtitle',
  'heading',
  'quote',
  'preformatted',
  'caption',
] as const;
export const writerKindSchema = z.enum(WRITER_KINDS);
export type WriterKind = z.infer<typeof writerKindSchema>;

const WRITER_ALIGNS = ['left', 'center', 'right', 'justify'] as const;
export const writerAlignSchema = z.enum(WRITER_ALIGNS);
export type WriterAlign = z.infer<typeof writerAlignSchema>;

const MAX_LIST_LEVEL = 8;
/** A list level's step in points (0.75 cm): the marker hangs in it. File and browser draw with the same. */
export const WRITER_LIST_STEP_PT = (0.75 * 72) / 2.54;
const writerListSchema = z.object({
  kind: z.enum(['bullet', 'number']),
  level: z.number().int().min(0).max(MAX_LIST_LEVEL),
});
export type WriterList = z.infer<typeof writerListSchema>;

/** A line spacing as a factor of the font's own line. */
const writerLineHeightSchema = z.number().finite().min(0.5).max(4);

/** What a paragraph is, as an operation sets it. */
export const writerParagraphSchema = z
  .object({
    kind: writerKindSchema,
    /** A heading's level, 1–6. */
    level: z.number().int().min(1).max(6).optional(),
    /** Absent: as its format says. */
    align: writerAlignSchema.optional(),
    list: writerListSchema.optional(),
    /** Starts on a new page. */
    breakBefore: z.boolean().optional(),
    /** Its own line spacing, a factor of the font's line (1 = single). Absent: as its format says. */
    lineHeight: writerLineHeightSchema.optional(),
    runs: z.array(writerRunSchema).max(MAX_PARAGRAPH_RUNS),
  })
  .refine(
    (paragraph) =>
      paragraph.runs.reduce((sum, run) => sum + run.text.length, 0) <= MAX_PARAGRAPH_TEXT,
    { message: 'Der Absatz ist zu lang.' },
  );
export type WriterParagraph = z.infer<typeof writerParagraphSchema>;

/** How a paragraph is drawn where its runs say nothing else – read from the file's styles. */
const writerLookSchema = z.object({
  font: z.string(),
  size: points,
  color: colorSchema,
  bold: z.boolean(),
  italic: z.boolean(),
  /** A factor of the font's own line (1 = single). */
  lineHeight: z.number().finite(),
  spaceBefore: points,
  spaceAfter: points,
  indentLeft: points,
  indentRight: points,
  indentFirst: points,
  align: writerAlignSchema,
});
export type WriterLook = z.infer<typeof writerLookSchema>;

const writerParagraphBlockSchema = z.object({
  type: z.literal('paragraph'),
  id: writerIdSchema,
  kind: writerKindSchema,
  level: z.number().int().min(1).max(6).optional(),
  align: writerAlignSchema.optional(),
  list: writerListSchema.optional(),
  breakBefore: z.boolean().optional(),
  /** Its own line spacing; absent: its format's. */
  lineHeight: writerLineHeightSchema.optional(),
  runs: z.array(writerRunSchema),
  /** Absent for a Markdown file's line: it has none. */
  look: writerLookSchema.optional(),
  /** Holds what no operation writes (a field, a note, a frame): shown, not changed. */
  locked: z.boolean().optional(),
  /** In a write-protected section: neither changed nor deleted. */
  protect: z.boolean().optional(),
  /** Pictures in it, in their order. */
  pictures: z.array(writerPictureSchema).optional(),
});
export type WriterParagraphBlock = z.infer<typeof writerParagraphBlockSchema>;

interface WriterTableCell {
  blocks: WriterParagraphBlock[];
  colSpan?: number | undefined;
  rowSpan?: number | undefined;
}
export interface WriterTableBlock {
  type: 'table';
  id: string;
  /** Each column's share of the width, adding up to 1. */
  columns: number[];
  rows: WriterTableCell[][];
  /** In a write-protected section: neither its cells changed nor it deleted. */
  protect?: boolean;
}

const writerTableBlockSchema: z.ZodType<WriterTableBlock> = z.object({
  type: z.literal('table'),
  id: writerIdSchema,
  columns: z.array(z.number().finite()),
  rows: z.array(
    z.array(
      z.object({
        blocks: z.array(writerParagraphBlockSchema),
        colSpan: z.number().int().optional(),
        rowSpan: z.number().int().optional(),
      }),
    ),
  ),
  protect: z.boolean().optional(),
});

const writerBlockSchema = z.union([writerParagraphBlockSchema, writerTableBlockSchema]);
export type WriterBlock = z.infer<typeof writerBlockSchema>;

/** A document's page, its lengths in points. */
export interface WriterPage {
  width: number;
  height: number;
  marginTop: number;
  marginRight: number;
  marginBottom: number;
  marginLeft: number;
  /** The page's number at its foot. */
  numbers: boolean;
  /** The words over every page's text (its head) and under it (its foot). */
  header?: string;
  footer?: string;
}

const writerContentSchema = z.object({
  /** The step the file stands at. */
  seq: z.number().int(),
  /** The file's version these blocks were read from. */
  versionId: z.string().nullable(),
  blocks: z.array(writerBlockSchema),
});
export type WriterContent = z.infer<typeof writerContentSchema>;

// ── Operations ──────────────────────────────────────────────────────────────

const place = {
  /** The paragraph or table it comes after … */
  afterId: writerIdSchema.optional(),
  /** … or before. */
  beforeId: writerIdSchema.optional(),
};

const writerOperationSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('setParagraph'),
    id: writerIdSchema,
    paragraph: writerParagraphSchema,
  }),
  z.object({
    type: z.literal('insertParagraph'),
    id: writerIdSchema,
    ...place,
    paragraph: writerParagraphSchema,
  }),
  /** A paragraph, a picture's paragraph or a whole table. */
  z.object({ type: z.literal('remove'), id: writerIdSchema }),
  /** A Markdown file's line put elsewhere, as it is. */
  z.object({
    type: z.literal('moveBlock'),
    id: writerIdSchema,
    ...place,
  }),
]);
export type WriterOperation = z.infer<typeof writerOperationSchema>;

const MAX_WRITER_OPERATIONS = 200;

export const writerEditInputSchema = z.object({
  operations: z.array(writerOperationSchema).min(1).max(MAX_WRITER_OPERATIONS),
  /** The step the sender had seen. */
  baseSeq: z.number().int().optional(),
  /** The sender's own id of this edit: it tells its step by it among those heard. */
  clientEditId: z.string().uuid(),
});
export type WriterEditInput = z.infer<typeof writerEditInputSchema>;

export const writerEditResultSchema = z.object({
  seq: z.number().int(),
  versionId: z.string().nullable(),
  /** Indexes of the operations that no longer fitted the file (their paragraph is gone). */
  dropped: z.array(z.number().int()),
});
export type WriterEditResult = z.infer<typeof writerEditResultSchema>;

// ── Comments ────────────────────────────────────────────────────────────────

/**
 * Where a comment points: a stretch of a paragraph, with its words as they were. With `to` the
 * stretch runs on from `start` through the paragraphs after it, up to `to.offset` in that one.
 */
export const writerAnchorSchema = z.object({
  paragraphId: writerIdSchema,
  start: z.number().int().min(0).max(MAX_PARAGRAPH_TEXT),
  end: z.number().int().min(0).max(MAX_PARAGRAPH_TEXT),
  quote: z.string().max(600),
  to: z
    .object({
      paragraphId: writerIdSchema,
      offset: z.number().int().min(0).max(MAX_PARAGRAPH_TEXT),
    })
    .optional(),
});
export type WriterAnchor = z.infer<typeof writerAnchorSchema>;

/**
 * Where a stretch of a paragraph lies after its text changed: what was typed before it moves
 * it, what was typed in it stretches it. Told by the text's common start and end alone – right
 * for typing, deleting and pasting at one place, which is what a step is.
 */
export function movedRange(
  before: string,
  after: string,
  start: number,
  end: number,
): { start: number; end: number } {
  if (before === after) return { start, end };
  const limit = Math.min(before.length, after.length);
  let head = 0;
  while (head < limit && before[head] === after[head]) head += 1;
  let tail = 0;
  while (
    tail < limit - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  ) {
    tail += 1;
  }
  const oldEnd = before.length - tail;
  const newEnd = after.length - tail;
  const move = (offset: number, edge: 'start' | 'end') => {
    if (offset <= head) return offset;
    if (offset >= oldEnd) return offset + (newEnd - oldEnd);
    return edge === 'start' ? head : newEnd;
  };
  const moved = { start: move(start, 'start'), end: move(end, 'end') };
  return { start: Math.min(moved.start, after.length), end: Math.min(moved.end, after.length) };
}

/**
 * A comment's place after paragraphs changed (`textOf`: a changed paragraph's words before and
 * after, `undefined` for one left alone). The same object when nothing moved.
 */
export function movedAnchor(
  anchor: WriterAnchor,
  textOf: (paragraphId: string) => { before: string; after: string } | undefined,
): WriterAnchor {
  let next = anchor;
  const first = textOf(anchor.paragraphId);
  if (first) {
    // Running on into the next paragraph, the stretch ends where this one ends.
    const moved = movedRange(
      first.before,
      first.after,
      anchor.start,
      anchor.to ? first.before.length : anchor.end,
    );
    const end = anchor.to ? first.after.length : moved.end;
    if (moved.start !== anchor.start || end !== anchor.end) {
      next = { ...next, start: moved.start, end };
    }
  }
  const last = anchor.to ? textOf(anchor.to.paragraphId) : undefined;
  if (anchor.to && last) {
    const offset = movedRange(last.before, last.after, 0, anchor.to.offset).end;
    if (offset !== anchor.to.offset) next = { ...next, to: { ...anchor.to, offset } };
  }
  return next;
}

export const writerText = (paragraph: { runs: readonly { text: string }[] }): string =>
  paragraph.runs.map((run) => run.text).join('');

// ── The document itself ─────────────────────────────────────────────────────

const writerPermissionsSchema = z.object({
  canEdit: z.boolean(),
  canComment: z.boolean(),
  canManage: z.boolean(),
});

const writerDocumentSchema = z.object({
  /** The file's id in Cloud. */
  id: z.string(),
  workspaceId: z.string(),
  title: z.string(),
  fileName: z.string(),
  /** Where it lies („Mein Bereich“, an area, a folder in one). */
  place: z.string(),
  sizeBytes: z.number(),
  pinned: z.boolean().optional(),
  hasThumbnail: z.boolean(),
  versionId: z.string().nullable(),
  updatedBy: authorSchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable(),
  permissions: writerPermissionsSchema,
});
export type WriterDocument = z.infer<typeof writerDocumentSchema>;

export const writerOpenedSchema = z.object({
  document: writerDocumentSchema,
  content: writerContentSchema,
});
export type WriterOpened = z.infer<typeof writerOpenedSchema>;

/** A text document as Writer opens it, beside Markdown. */
const WRITER_EXTENSION = 'odt';
export const WRITER_MIME = 'application/vnd.oasis.opendocument.text';

/** What a live connection of a document hears. */
export const writerStepSchema = z.object({
  seq: z.number().int(),
  versionId: z.string().nullable(),
  operations: z.array(writerOperationSchema),
  clientEditId: z.string().nullable(),
  authorId: z.string().nullable(),
});
export type WriterStep = z.infer<typeof writerStepSchema>;

/** Markdown files Writer opens as they are – drawn raw or rendered, never made into a document. */
const WRITER_MARKDOWN_EXTENSIONS = ['md', 'markdown'] as const;
export const WRITER_MARKDOWN_MIME = 'text/markdown';
export const isWriterMarkdown = (name: string): boolean => /\.(md|markdown)$/i.test(name);

/**
 * A page's drawings by hand (```ink, one stroke a line of coordinates – `features/pages/lib/ink.ts`):
 * the lines of its strokes, by index. Nothing to read or search – a page of handwriting is
 * thousands of numbers – so the AI and the search leave them out; the fences stay, and so does
 * the `text` line of what the handwriting says.
 */
export function inkStrokeLines(lines: readonly string[]): Set<number> {
  const strokes = new Set<number>();
  let fence: string | null = null;
  // Every fence is followed: a ```ink line inside another code block is that block's text.
  let ink = false;
  lines.forEach((line, index) => {
    if (fence === null) {
      const open = /^\s{0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (!open) return;
      fence = open[1]!;
      ink = /^\s*ink(?:\s+\d+)?\s*$/i.test(open[2]!);
      return;
    }
    const trimmed = line.trim();
    if (trimmed.startsWith(fence) && /^[`~]+$/.test(trimmed)) fence = null;
    else if (ink && !/^\s*text\s/.test(line)) strokes.add(index);
  });
  return strokes;
}
/** Every file Writer opens as it is. */
export const WRITER_OPENS: readonly string[] = [WRITER_EXTENSION, ...WRITER_MARKDOWN_EXTENSIONS];
