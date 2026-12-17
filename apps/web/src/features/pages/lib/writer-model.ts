import {
  writerFormatOf,
  writerTableGrid,
  type WriterBlock,
  type WriterFormat,
  type WriterFormatLook,
  WRITER_FORMAT_LOOK_KEYS,
  type WriterLook,
  type WriterOperation,
  type WriterPage,
  type WriterParagraph,
  type WriterParagraphBlock,
  type WriterPicture,
  type WriterRun,
  type WriterTableBlock,
  type WriterTableCell,
} from '@slider/shared';

/*
 * The document as the editor holds it: the blocks the server read from the file, never changed
 * in place – every edit answers a new list that shares what it left alone. What goes to the
 * server is told by comparing two such lists (`stepsBetween`), so undo is nothing but an older
 * list, and typing is sent as the paragraphs it left behind.
 */

export type Blocks = readonly WriterBlock[];
export type Formats = Record<WriterFormat, WriterLook>;
export type Marks = Omit<WriterRun, 'text'>;

/** An id the file takes (`xml:id`): made here, so a paragraph is the same one on both sides. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `p${Array.from(bytes, (byte) => byte.toString(36).padStart(2, '0')).join('')}`.slice(
    0,
    14,
  );
}

// ── Reading order ───────────────────────────────────────────────────────────

/** Where a paragraph stands: in the text itself, or in a table's cell. */
export interface Entry {
  block: WriterParagraphBlock;
  /** Index of its block (or its table) in the text. */
  top: number;
  cell?: { table: WriterTableBlock; row: number; col: number; index: number };
}

/** Every paragraph in reading order, the cells' among them. */
export function entries(blocks: Blocks): Entry[] {
  const list: Entry[] = [];
  blocks.forEach((block, top) => {
    if (block.type === 'paragraph') list.push({ block, top });
    else
      block.rows.forEach((row, rowIndex) =>
        row.forEach((cell, col) =>
          cell.blocks.forEach((each, index) =>
            list.push({ block: each, top, cell: { table: block, row: rowIndex, col, index } }),
          ),
        ),
      );
  });
  return list;
}

export const find = (blocks: Blocks, id: string): Entry | undefined =>
  entries(blocks).find((entry) => entry.block.id === id);

// ── Runs ────────────────────────────────────────────────────────────────────

const MARK_KEYS = [
  'bold',
  'italic',
  'underline',
  'strike',
  'color',
  'highlight',
  'link',
  'font',
  'size',
  'style',
] as const satisfies readonly (keyof Marks)[];

export const marksOf = ({ text: _text, ...marks }: WriterRun): Marks => marks;

const samePicture = (a: WriterPicture | undefined, b: WriterPicture | undefined) =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    a.path === b.path &&
    a.width === b.width &&
    a.height === b.height);

export function sameMarks(a: Marks, b: Marks): boolean {
  return (
    MARK_KEYS.every((key) => (a[key] || undefined) === (b[key] || undefined)) &&
    samePicture(a.picture, b.picture)
  );
}

/** Without what says nothing (`bold: false`), so equal looks are equal objects' worth. */
function tidy(marks: Marks): Marks {
  const out: Record<string, unknown> = {};
  for (const key of MARK_KEYS) if (marks[key]) out[key] = marks[key];
  if (marks.picture) out.picture = marks.picture;
  return out as Marks;
}

/** Neighbours of one look become one stretch; nothing of no text stays. A picture stays one of its own. */
export function normalize(runs: readonly WriterRun[]): WriterRun[] {
  const out: WriterRun[] = [];
  for (const run of runs) {
    if (run.text === '') continue;
    const last = out.at(-1);
    if (last && !last.picture && !run.picture && sameMarks(last, run)) last.text += run.text;
    else out.push({ ...tidy(marksOf(run)), text: run.text });
  }
  return out;
}

// ── Changing blocks ─────────────────────────────────────────────────────────

/** A paragraph swapped for what `change` makes of it, wherever it stands. */
export function withParagraph(
  blocks: Blocks,
  id: string,
  change: (block: WriterParagraphBlock) => WriterParagraphBlock,
): Blocks {
  return blocks.map((block) => {
    if (block.type === 'paragraph') return block.id === id ? change(block) : block;
    if (!block.rows.some((row) => row.some((cell) => cell.blocks.some((each) => each.id === id))))
      return block;
    return {
      ...block,
      rows: block.rows.map((row) =>
        row.map((cell) =>
          cell.blocks.some((each) => each.id === id)
            ? { ...cell, blocks: cell.blocks.map((each) => (each.id === id ? change(each) : each)) }
            : cell,
        ),
      ),
    };
  });
}

/** The list a paragraph lies in – the text's or its cell's – swapped for what `change` makes. */
function withContainer(
  blocks: Blocks,
  entry: Entry,
  change: (list: readonly WriterBlock[]) => readonly WriterBlock[],
): Blocks {
  const cell = entry.cell;
  if (!cell) return change(blocks);
  return blocks.map((block) =>
    block.type === 'table' && block.id === cell.table.id
      ? {
          ...block,
          rows: block.rows.map((row, rowIndex) =>
            rowIndex !== cell.row
              ? row
              : row.map((each, col) =>
                  col !== cell.col
                    ? each
                    : { ...each, blocks: change(each.blocks) as WriterParagraphBlock[] },
                ),
          ),
        }
      : block,
  );
}

export const emptyParagraph = (formats: Formats, id = newId()): WriterParagraphBlock => ({
  type: 'paragraph',
  id,
  kind: 'text',
  runs: [],
  look: formats.text,
});

const sameValue = (a: unknown, b: unknown) =>
  typeof a === 'number' && typeof b === 'number'
    ? Math.abs(a - b) < 0.005
    : typeof a === 'string' && typeof b === 'string'
      ? a.toLowerCase() === b.toLowerCase()
      : a === b;

/** What of `change` says something the look does not say already. */
function newIn(look: WriterLook, change: WriterFormatLook): WriterFormatLook {
  const out: Record<string, unknown> = {};
  for (const key of WRITER_FORMAT_LOOK_KEYS) {
    const value = change[key];
    if (value !== undefined && !sameValue(look[key], value)) out[key] = value;
  }
  return out as WriterFormatLook;
}

/**
 * A format's own look changed, for the whole document: every paragraph of the format follows
 * where it looked as the format said (one with a spacing or a size of its own in the file keeps
 * it). Text that was bold or slanted as the format was is so as the format is now; a font, a
 * size, a colour set by hand that the format now says itself is no word of the text's own.
 */
export function setFormatLook(
  blocks: Blocks,
  formats: Formats,
  format: WriterFormat,
  change: WriterFormatLook,
): { blocks: Blocks; formats: Formats } {
  const old = formats[format];
  const fresh = newIn(old, change);
  if (Object.keys(fresh).length === 0) return { blocks, formats };
  const next = { ...formats, [format]: { ...old, ...fresh } };
  const restyle = (block: WriterParagraphBlock): WriterParagraphBlock => {
    if (writerFormatOf(block) !== format) return block;
    const follows: Record<string, unknown> = {};
    for (const key of WRITER_FORMAT_LOOK_KEYS) {
      if (fresh[key] !== undefined && sameValue(block.look[key], old[key]))
        follows[key] = fresh[key];
    }
    if (Object.keys(follows).length === 0) return block;
    const was = block.look;
    const look = { ...was, ...follows } as WriterLook;
    const runs = block.locked
      ? block.runs
      : normalize(
          block.runs.map((run) => {
            if (run.picture) return run;
            const { font, size, color, ...rest } = run;
            return {
              ...rest,
              bold: Boolean(run.bold) === was.bold ? look.bold : run.bold,
              italic: Boolean(run.italic) === was.italic ? look.italic : run.italic,
              ...(font && font !== look.font && { font }),
              ...(size && Math.abs(size - look.size) > 0.01 && { size }),
              // A link's colour is the link's.
              ...(color && (run.link || !sameValue(color, look.color)) && { color }),
            };
          }),
        );
    return { ...block, look, runs };
  };
  const walk = (list: readonly WriterBlock[]): WriterBlock[] =>
    list.map((block) =>
      block.type === 'paragraph'
        ? restyle(block)
        : {
            ...block,
            rows: block.rows.map((row) =>
              row.map((cell) => ({ ...cell, blocks: cell.blocks.map(restyle) })),
            ),
          },
    );
  return { blocks: walk(blocks), formats: next };
}

const withTable = (
  blocks: Blocks,
  tableId: string,
  change: (table: WriterTableBlock) => WriterTableBlock | null,
): Blocks =>
  blocks.flatMap((block) => {
    if (block.id !== tableId || block.type !== 'table') return [block];
    const next = change(block);
    return next ? [next] : [];
  });

const spanned = (cell: WriterTableCell, colSpan: number, rowSpan: number): WriterTableCell => ({
  blocks: cell.blocks,
  ...(colSpan > 1 && { colSpan }),
  ...(rowSpan > 1 && { rowSpan }),
});

/**
 * A row gone – the table with it when it was the last. A cell reaching through the row loses
 * it; one that starts in it goes on in the row below, with what it holds.
 */
export function removeRow(blocks: Blocks, tableId: string, row: number): Blocks {
  return withTable(blocks, tableId, (table) => {
    if (!table.rows[row]) return table;
    const grid = writerTableGrid(table.rows);
    const shrunk = new Set<WriterTableCell>();
    for (const owner of grid.owner[row] ?? []) {
      const cell = owner ? table.rows[owner.row]?.[owner.index] : undefined;
      if (cell && (cell.rowSpan ?? 1) > 1) shrunk.add(cell);
    }
    const less = (cell: WriterTableCell) =>
      shrunk.has(cell) ? spanned(cell, cell.colSpan ?? 1, (cell.rowSpan ?? 1) - 1) : cell;
    // The cells of the row below, with the ones that come down to it, in their columns' order.
    const below = [
      ...(table.rows[row] ?? []).flatMap((cell, index) =>
        shrunk.has(cell) ? [{ cell: less(cell), column: grid.at[row]?.[index] ?? 0 }] : [],
      ),
      ...(table.rows[row + 1] ?? []).map((cell, index) => ({
        cell,
        column: grid.at[row + 1]?.[index] ?? 0,
      })),
    ].sort((a, b) => a.column - b.column);
    const rows = table.rows.flatMap((each, index) =>
      index === row
        ? []
        : index === row + 1
          ? [below.map((entry) => entry.cell)]
          : [each.some((cell) => shrunk.has(cell)) ? each.map(less) : each],
    );
    return rows.length === 0 ? null : { ...table, rows };
  });
}

type CellShape = Extract<WriterOperation, { type: 'setCells' }>['rows'][number][number];

/**
 * A table's cells laid out as `rows` say – as the server does it to the file: a paragraph a cell
 * names moves to it, with the unnamed ones standing behind it; a name the table does not know
 * is a new, empty paragraph; a cell none of whose paragraphs is named goes.
 */
function shapeCells(
  table: WriterTableBlock,
  rows: readonly (readonly CellShape[])[],
  blank: (id: string) => WriterParagraphBlock,
): WriterTableBlock {
  const wanted = new Set(rows.flatMap((row) => row.flatMap((cell) => cell.ids)));
  const known = new Set<string>();
  const groups = new Map<string, { blocks: WriterParagraphBlock[]; placed: boolean }>();
  for (const row of table.rows) {
    for (const cell of row) {
      let group: { blocks: WriterParagraphBlock[]; placed: boolean } | null = null;
      const ahead: WriterParagraphBlock[] = [];
      for (const block of cell.blocks) {
        known.add(block.id);
        if (wanted.has(block.id)) {
          group = { blocks: [...ahead.splice(0), block], placed: false };
          groups.set(block.id, group);
        } else if (group) group.blocks.push(block);
        else ahead.push(block);
      }
    }
  }
  return {
    ...table,
    rows: rows.map((row) =>
      row.map((cell) => {
        const blocks: WriterParagraphBlock[] = [];
        for (const id of cell.ids) {
          const group = groups.get(id);
          if (group && !group.placed) {
            group.placed = true;
            blocks.push(...group.blocks);
          } else if (!group && !known.has(id)) blocks.push(blank(id));
        }
        return spanned({ blocks }, cell.colSpan ?? 1, cell.rowSpan ?? 1);
      }),
    ),
  };
}

/**
 * A picture's size set: the one in the line at `offset`, or (`null`) the one standing alone –
 * that one is taken out and put back as a new paragraph, the only way the file is told.
 * Answers the blocks and the paragraph the picture stands in now.
 */
/** A block of the text locked or unlocked, as a slide's element („Ebenen“, ⇧⌘L). */
export function protectBlock(blocks: Blocks, id: string, protect: boolean): Blocks {
  if (!blocks.some((block) => block.id === id && Boolean(block.protect) !== protect)) return blocks;
  return blocks.map((block) => {
    if (block.id !== id) return block;
    const { protect: _was, ...rest } = block;
    return (protect ? { ...rest, protect: true } : rest) as WriterBlock;
  });
}

// ── What comes from the server ──────────────────────────────────────────────

function fromShape(
  paragraph: WriterParagraph,
  id: string,
  formats: Formats,
  old?: WriterParagraphBlock,
): WriterParagraphBlock {
  const format = writerFormatOf(paragraph);
  return {
    type: 'paragraph',
    id,
    kind: paragraph.kind,
    ...(paragraph.kind === 'heading' && { level: paragraph.level ?? 1 }),
    ...(paragraph.align && { align: paragraph.align }),
    ...(paragraph.list && { list: paragraph.list }),
    ...(paragraph.breakBefore && { breakBefore: true }),
    ...(paragraph.lineHeight && { lineHeight: paragraph.lineHeight }),
    runs: normalize(paragraph.runs),
    // Its own look where the format stayed (an indent of the file's); else the format's.
    look: old && writerFormatOf(old) === format ? old.look : formats[format],
  };
}

function placeIn(
  blocks: Blocks,
  place: { afterId?: string | undefined; beforeId?: string | undefined },
  added: WriterBlock,
): Blocks | null {
  const ref = place.afterId ?? place.beforeId;
  if (!ref) return [...blocks, added];
  const put = (list: readonly WriterBlock[]) =>
    list.flatMap((block) =>
      block.id !== ref ? [block] : place.afterId ? [block, added] : [added, block],
    );
  if (blocks.some((block) => block.id === ref)) return put(blocks);
  const entry = find(blocks, ref);
  if (!entry?.cell || added.type !== 'paragraph') return null;
  return withContainer(blocks, entry, put);
}

/**
 * Someone else's steps, done to these blocks as the server did them to the file. A step whose
 * paragraph is not there (any more) is left out; `keep` names paragraphs whose text here is
 * newer than the step and stays.
 */
export function applySteps(
  blocks: Blocks,
  ops: readonly WriterOperation[],
  formats: Formats,
  keep: (id: string) => boolean = () => false,
): { blocks: Blocks; page?: WriterPage; formats: Formats } {
  let next = blocks;
  let page: WriterPage | undefined;
  const known = () => new Set(entries(next).map((entry) => entry.block.id));
  for (const op of ops) {
    if (op.type === 'setPage') page = op.page;
    else if (op.type === 'setFormatLook') {
      // What follows in the same step is read in the format as it is now.
      ({ blocks: next, formats } = setFormatLook(next, formats, op.format, op.look));
    } else if (op.type === 'setParagraph') {
      if (keep(op.id)) continue;
      next = withParagraph(next, op.id, (block) =>
        block.locked ? block : fromShape(op.paragraph, op.id, formats, block),
      );
    } else if (op.type === 'insertParagraph') {
      if (known().has(op.id)) continue;
      next = placeIn(next, op, fromShape(op.paragraph, op.id, formats)) ?? next;
    } else if (op.type === 'protectBlock') {
      next = protectBlock(next, op.id, op.protect);
    } else if (op.type === 'moveBlock') {
      const block = next.find((each) => each.id === op.id);
      if (!block) continue;
      next =
        placeIn(
          next.filter((each) => each !== block),
          op,
          block,
        ) ?? next;
    } else if (op.type === 'insertPicture') {
      if (known().has(op.id)) continue;
      const block: WriterParagraphBlock = {
        ...emptyParagraph(formats, op.id),
        locked: true,
        pictures: [op.picture],
        ...(op.align && { align: op.align }),
      };
      next = placeIn(next, op, block) ?? next;
    } else if (op.type === 'insertTable') {
      if (next.some((block) => block.id === op.id)) continue;
      const columns = op.cells[0]?.length ?? 1;
      const table: WriterTableBlock = {
        type: 'table',
        id: op.id,
        columns: Array.from({ length: columns }, () => 1 / columns),
        rows: op.cells.map((row) => row.map((id) => ({ blocks: [emptyParagraph(formats, id)] }))),
      };
      next = placeIn(next, op, table) ?? next;
    } else if (op.type === 'insertRow') {
      next = next.map((block) => {
        if (block.id !== op.tableId || block.type !== 'table') return block;
        const row = op.cells.map((id) => ({ blocks: [emptyParagraph(formats, id)] }));
        return {
          ...block,
          rows: [...block.rows.slice(0, op.after + 1), row, ...block.rows.slice(op.after + 1)],
        };
      });
    } else if (op.type === 'removeRow') {
      next = removeRow(next, op.tableId, op.row);
    } else if (op.type === 'setCells') {
      next = withTable(next, op.tableId, (table) => ({
        ...shapeCells(table, op.rows, (id) => emptyParagraph(formats, id)),
        ...(op.columns && { columns: op.columns }),
      }));
    } else if (op.type === 'setColumns') {
      next = withTable(next, op.tableId, (table) =>
        op.columns.length === table.columns.length ? { ...table, columns: op.columns } : table,
      );
    } else {
      // A paragraph or a table gone – from the text, or from its cell.
      if (next.some((block) => block.id === op.id)) {
        next = next.filter((block) => block.id !== op.id);
      } else {
        const entry = find(next, op.id);
        if (entry) {
          next = withContainer(next, entry, (container) =>
            container.length > 1 ? container.filter((block) => block.id !== op.id) : container,
          );
        }
      }
    }
  }
  if (next.length === 0) next = [emptyParagraph(formats)];
  return page ? { blocks: next, page, formats } : { blocks: next, formats };
}
