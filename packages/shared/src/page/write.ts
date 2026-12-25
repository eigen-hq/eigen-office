import type { Node as PMNode } from '@tiptap/pm/model';
import type { WriterOperation } from '../writer';
import { COLUMN_MARKS, isEmptyBlock, parseUnit, serializeBlock } from './markdown';
import { pageSchema } from './schema';
import { columnParts, splitUnits, type Line, type Unit } from './units';

/*
 * Between a page's file and the page as it is typed in (its Y document's nodes). The file is
 * read block by block (`units.ts`), each block one node (`parseUnit`). Written back, a node that
 * says what a block of the file says gets that block exactly as it stood – its lines, their ids,
 * the blank lines after it –, only what was changed is written anew, a new block gets new line
 * ids. So a file made elsewhere is never rewritten by opening it, nor by typing in one place of
 * it. Which node is which block is found by comparing what they say (not by a mark carried in the
 * node, which two people typing at once could leave behind on changed words).
 */

export type { Line, Unit } from './units';

/** An id a line takes on the server (`MARKDOWN_ID` there), as Writer makes them. */
export function newLineId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `p${Array.from(bytes, (byte) => byte.toString(36).padStart(2, '0')).join('')}`.slice(
    0,
    14,
  );
}

/** A file's blocks without its front matter (kept beside the page, never shown). */
function blocksOf(lines: readonly Line[]) {
  const { lead, units } = splitUnits(lines);
  const front = units[0]?.kind === 'front' ? units.shift()! : null;
  return { front, lead, units };
}

/** A page that says nothing yet: its first line a heading, to be typed into (the user, 2026-12-25). */
export const emptyPage = (): PMNode =>
  pageSchema.nodes.doc!.create(null, [pageSchema.nodes.heading!.create({ level: 1 })]);

const isEmptyHeading = (node: PMNode | undefined) =>
  node?.type.name === 'heading' && node.content.size === 0;

/** Whether the page is one line with nothing in it. */
export const isEmptyPage = (page: PMNode) =>
  page.childCount === 1 && (isEmptyBlock(page.firstChild!) || isEmptyHeading(page.firstChild!));

/** The page's file as its document: one node a block, `emptyPage` where it says nothing. */
export function readPage(lines: readonly Line[]): PMNode {
  const { units } = blocksOf(lines);
  const blocks = units.map(parseUnit);
  return blocks.length > 0 ? pageSchema.nodes.doc!.create(null, blocks) : emptyPage();
}

/** What a node says, to compare with another: the same text, marks and attributes. */
const keyOf = (node: PMNode) => JSON.stringify(node.toJSON());

/** The cells of the comparison table beyond which blocks are matched by place alone. */
const MAX_TABLE = 1_000_000;

/**
 * Which block of the file each node stands for (its index into `units`, or -1): the longest run
 * of both in the same order that say the same (a block put in between changes no other).
 */
function alignBlocks(units: readonly Unit[], nodes: readonly PMNode[]): number[] {
  const a = units.map((unit) => keyOf(parseUnit(unit)));
  const b = nodes.map(keyOf);
  const match = new Array<number>(b.length).fill(-1);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    match[start] = start;
    start += 1;
  }
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
    match[endB] = endA;
  }
  const n = endA - start;
  const m = endB - start;
  if (n === 0 || m === 0) return match;
  if (n * m > MAX_TABLE) {
    // Too big to compare all with all: by place.
    for (let k = 0; k < Math.min(n, m); k += 1) {
      if (a[start + k] === b[start + k]) match[start + k] = start + k;
    }
    return match;
  }
  const table = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1)
    for (let j = m - 1; j >= 0; j -= 1)
      table[i]![j] =
        a[start + i] === b[start + j]
          ? table[i + 1]![j + 1]! + 1
          : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
  for (let i = 0, j = 0; i < n && j < m;) {
    if (a[start + i] === b[start + j]) {
      match[start + j] = start + i;
      i += 1;
      j += 1;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) i += 1;
    else j += 1;
  }
  return match;
}

/**
 * The page's document as the file's lines, measured against the file it was read from (`base`):
 * blocks it still says as they stood, the rest written anew. A block written anew keeps the line
 * ids of the block it took the place of (between the same blocks kept), so a line typed in stays
 * that line for the server (a comment on it stays) and someone's edit of another is not undone.
 */
export function writePage(base: readonly Line[], doc: PMNode): Line[] {
  const { front, lead, units } = blocksOf(base);
  const nodes: PMNode[] = [];
  // The heading an empty page begins with, left empty, is nothing in the file either – unless the
  // file has one itself.
  const own = units[0] !== undefined && isEmptyHeading(parseUnit(units[0]));
  doc.forEach((child, _offset, index) => {
    if (index === 0 && !own && isEmptyHeading(child)) return;
    if (!isEmptyBlock(child)) nodes.push(child);
  });
  const match = alignBlocks(units, nodes);
  // A block moved (dragged by its handle): a node saying what a block no node kept says, out of
  // order – that block as it stood, its lines moved, ids and all.
  const moved = new Array<number>(nodes.length).fill(-1);
  {
    const taken = new Set(match.filter((at) => at >= 0));
    const free = new Map<string, number[]>();
    units.forEach((unit, at) => {
      if (taken.has(at)) return;
      const key = keyOf(parseUnit(unit));
      free.set(key, [...(free.get(key) ?? []), at]);
    });
    nodes.forEach((node, index) => {
      if (match[index]! >= 0) return;
      const at = free.get(keyOf(node))?.shift();
      if (at !== undefined) moved[index] = at;
    });
  }
  const movedUnits = new Set(moved.filter((at) => at >= 0));
  // Each node written anew takes the place of the blocks no node kept between the same kept ones.
  const replaces = new Array<Unit | null>(nodes.length).fill(null);
  {
    let unit = 0;
    let pending: Unit[] = [];
    nodes.forEach((_, index) => {
      if (match[index]! >= 0) {
        unit = match[index]! + 1;
        pending = [];
        return;
      }
      if (moved[index]! >= 0) return;
      if (pending.length === 0) {
        const next = match.slice(index).find((at) => at >= 0) ?? units.length;
        pending = units.slice(unit, next).filter((_, k) => !movedUnits.has(unit + k));
        unit = next;
      }
      replaces[index] = pending.shift() ?? null;
    });
  }

  const out: Line[] = [];
  if (front) out.push(...front.lines, ...front.gap);
  out.push(...lead);
  const separate = () => {
    const last = out.at(-1);
    if (last && last.text.trim() !== '') out.push({ id: newLineId(), text: '' });
  };
  // What went into `out` last: the file's start, a block as it stood, or one written anew. A
  // block that stood right after the one before it follows it as it did – with no blank line put
  // between where the file had none (`## A` over its text, a list after „Intro:“); blank lines
  // are only made around what is written anew.
  let previous: number | 'start' | 'new' = 'start';
  nodes.forEach((node, index) => {
    const at = match[index]!;
    if (at >= 0) {
      const unit = units[at]!;
      if (previous !== (at === 0 ? 'start' : at - 1)) separate();
      out.push(...unit.lines, ...unit.gap);
      previous = at;
      return;
    }
    if (moved[index]! >= 0) {
      const unit = units[moved[index]!]!;
      separate();
      out.push(...unit.lines, ...unit.gap);
      previous = 'new';
      return;
    }
    const was = replaces[index];
    // A row of columns changed in one column: every other column's lines as they stood.
    if (node.type.name === 'columns' && was?.kind === 'columns') {
      separate();
      out.push(...writeColumns(was, node), ...was.gap);
      previous = 'new';
      return;
    }
    const texts = serializeBlock(node).split('\n');
    const ids = was ? reusedIds(was.lines, texts) : [];
    separate();
    texts.forEach((text, line) => out.push({ id: ids[line] ?? newLineId(), text }));
    if (was) out.push(...was.gap);
    previous = 'new';
  });
  // Nothing left: the file keeps one blank line, its first. The server keeps a text's last line
  // (`packages/odt` markdown) – taking it out is dropped.
  if (out.length === 0 && base.length > 0) out.push({ id: base[0]!.id, text: '' });
  return out;
}

/**
 * A row of columns written against the row it was: its marker lines kept, each column written as
 * a page of its own against that column's lines (`writePage`) – a column nobody touched stays
 * byte for byte, ids and all.
 */
function writeColumns(was: Unit, node: PMNode): Line[] {
  const parts = columnParts(was);
  const out: Line[] = [parts.open];
  const blankLine = () => out.push({ id: newLineId(), text: '' });
  node.forEach((column, _offset, index) => {
    if (index > 0)
      out.push(parts.splits[index - 1] ?? { id: newLineId(), text: COLUMN_MARKS.split });
    const base = parts.columns[index] ?? [];
    const inner = writePage(base, column.type.schema.nodes.doc!.create(null, column.content));
    const said = inner.some((line) => line.text.trim() !== '');
    if (!said) {
      // Empty: its blank lines as they were (none for a column made empty now).
      out.push(...base.filter((line) => line.text.trim() === '').slice(0, 1));
      return;
    }
    if (inner[0]!.text.trim() !== '') blankLine();
    out.push(...inner);
    if (inner.at(-1)!.text.trim() !== '') blankLine();
  });
  out.push(parts.close);
  return out;
}

/**
 * The page's document with what changed in its file from elsewhere (`base` to `next`: the AI,
 * Writer, a version brought back) – what is typed here meanwhile and not written yet stays. A
 * three-way merge by block: a block changed in the file is taken from the file (changed here as
 * well: the file's); one put in there comes in, one taken out there goes; a block typed in here
 * stays after the block it followed, one taken out here stays out (unless the file changed it);
 * the empty paragraphs typed between blocks stay after their block.
 */
export function mergeFile(base: readonly Line[], next: readonly Line[], doc: PMNode): PMNode {
  const was = blocksOf(base).units;
  const now = blocksOf(next).units;
  const children: PMNode[] = [];
  doc.forEach((child) => children.push(child));
  const filled = children.flatMap((child, index) => (isEmptyBlock(child) ? [] : [index]));
  const match = alignBlocks(
    was,
    filled.map((index) => children[index]!),
  );
  // The document's node of each block of the file it was read from.
  const nodeOf = new Map<number, number>();
  filled.forEach((child, index) => {
    if (match[index]! >= 0) nodeOf.set(match[index]!, child);
  });
  const known = new Set(nodeOf.values());
  // What follows a known node up to the next known one: empty paragraphs and blocks typed here.
  const followers = (child: number) => {
    const out: PMNode[] = [];
    for (let at = child + 1; at < children.length && !known.has(at); at += 1)
      out.push(children[at]!);
    return out;
  };
  const unitOfLine = new Map<string, number>();
  was.forEach((unit, index) => {
    for (const line of unit.lines) unitOfLine.set(line.id, index);
  });
  const sameText = (a: Unit, b: Unit) =>
    a.kind === b.kind &&
    a.lines.length === b.lines.length &&
    a.lines.every((line, index) => line.text === b.lines[index]!.text);

  // Each block of the file it came from: the block of the file now, if it is still there.
  const kept = new Map<number, number>();
  const cameFrom = new Map<number, number>();
  now.forEach((unit, index) => {
    const from = unit.lines.map((line) => unitOfLine.get(line.id)).find((at) => at !== undefined);
    if (from === undefined || kept.has(from)) return;
    kept.set(from, index);
    cameFrom.set(index, from);
  });
  // What followed a block taken out of the file follows the block before it that is still there.
  const after = new Map<number, PMNode[]>();
  let lead: PMNode[] = [];
  for (let at = 0; at < children.length && !known.has(at); at += 1) lead.push(children[at]!);
  let last: number | null = null;
  was.forEach((_unit, index) => {
    const child = nodeOf.get(index);
    if (kept.has(index)) last = index;
    if (child === undefined) return;
    const rest = followers(child);
    if (last === null) lead = [...lead, ...rest];
    else after.set(last, [...(after.get(last) ?? []), ...rest]);
  });

  const out: PMNode[] = [...lead];
  now.forEach((unit, index) => {
    const from = cameFrom.get(index);
    if (from === undefined) {
      out.push(parseUnit(unit));
      return;
    }
    const child = nodeOf.get(from);
    const unchanged = sameText(was[from]!, unit);
    // Taken out here and not changed there: it stays out.
    if (child !== undefined || !unchanged) {
      out.push(child !== undefined && unchanged ? children[child]! : parseUnit(unit));
    }
    out.push(...(after.get(from) ?? []));
  });
  // Words came into a page that said nothing: not under its empty heading.
  if (was.length === 0 && now.length > 0 && isEmptyHeading(out[0])) out.shift();
  if (out.length === 0) return emptyPage();
  return pageSchema.nodes.doc!.create(null, out);
}

/**
 * The ids a block written anew keeps from what it was: a line that still says the same keeps its
 * own (longest common run, so a line put in above the others changes none of them), the others
 * take the old ones between the same kept lines in order; what is left over is new (`undefined`).
 */
function reusedIds(old: readonly Line[], texts: readonly string[]): (string | undefined)[] {
  const n = old.length;
  const m = texts.length;
  const ids: (string | undefined)[] = new Array<string | undefined>(m).fill(undefined);
  const pairs: [number, number][] = [];
  if (n * m <= 250_000) {
    const table = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i -= 1)
      for (let j = m - 1; j >= 0; j -= 1)
        table[i]![j] =
          old[i]!.text === texts[j]
            ? table[i + 1]![j + 1]! + 1
            : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    for (let i = 0, j = 0; i < n && j < m;) {
      if (old[i]!.text === texts[j]) pairs.push([i++, j++]);
      else if (table[i + 1]![j]! >= table[i]![j + 1]!) i += 1;
      else j += 1;
    }
  }
  let fromOld = 0;
  let fromNew = 0;
  for (const [i, j] of [...pairs, [n, m] as [number, number]]) {
    for (let k = 0; fromNew + k < j && fromOld + k < i; k += 1)
      ids[fromNew + k] = old[fromOld + k]!.id;
    if (i < n) ids[j] = old[i]!.id;
    fromOld = i + 1;
    fromNew = j + 1;
  }
  return ids;
}

const paragraph = (text: string) => ({
  kind: 'text' as const,
  runs: text ? [{ text }] : [],
});

/**
 * The steps that make the file's `after` lines of its `before` ones, by line id – what the server
 * writes into the file (`setParagraph`, `insertParagraph`, `moveBlock`, `remove`). Removals go
 * last: the server keeps a text's one line, a line turned into another block puts the new one in
 * first.
 */
export function lineSteps(before: readonly Line[], after: readonly Line[]): WriterOperation[] {
  const ops: WriterOperation[] = [];
  const old = new Map(before.map((line) => [line.id, line.text]));
  const keep = new Set(after.map((line) => line.id));
  // The lines as the server will have them, step by step (without those that go).
  const order = before.map((line) => line.id).filter((id) => keep.has(id));
  after.forEach((line, index) => {
    const prev = index > 0 ? after[index - 1]!.id : undefined;
    const place =
      prev !== undefined ? { afterId: prev } : order.length ? { beforeId: order[0]! } : {};
    if (!old.has(line.id)) {
      ops.push({ type: 'insertParagraph', id: line.id, ...place, paragraph: paragraph(line.text) });
      order.splice(index, 0, line.id);
      return;
    }
    if (order[index] !== line.id) {
      ops.push({ type: 'moveBlock', id: line.id, ...place });
      order.splice(order.indexOf(line.id), 1);
      order.splice(index, 0, line.id);
    }
    if (old.get(line.id) !== line.text) {
      ops.push({ type: 'setParagraph', id: line.id, paragraph: paragraph(line.text) });
    }
  });
  for (const line of before) {
    if (!keep.has(line.id)) ops.push({ type: 'remove', id: line.id });
  }
  return ops;
}

/** Whether two runs of lines say the same with the same ids. */
export const sameLines = (a: readonly Line[], b: readonly Line[]) =>
  a.length === b.length &&
  a.every((line, index) => line.id === b[index]!.id && line.text === b[index]!.text);

/**
 * A page written anew as a whole (the AI's `write_page`): the front matter it had stays, unless
 * the new text brings its own.
 */
export function keepFrontMatter(before: string, after: string): string {
  const lines = before.split('\n');
  const texts = lines.map((line) => line.replace(/\r$/, ''));
  // As `splitUnits` finds it.
  const close =
    texts[0] === '---'
      ? texts.findIndex((text, index) => index > 0 && index < 60 && text === '---')
      : -1;
  if (close <= 0 || after.startsWith('---')) return after;
  return [...lines.slice(0, close + 1), '', after.replace(/^\n+/, '')].join('\n');
}
