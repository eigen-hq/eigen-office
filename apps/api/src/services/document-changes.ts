import { z } from 'zod';
import {
  inkStrokeLines,
  isWriterLink,
  MAX_PARAGRAPH_TEXT,
  writerKindSchema,
  writerParagraphSchema,
  writerText,
  type WriterBlock,
  type WriterOperation,
  type WriterParagraph,
  type WriterParagraphBlock,
  type WriterRun,
} from '@slider/shared';

/*
 * A document's text as an app reads it over MCP – paragraphs under their ids, marks as
 * `**bold**` – and its changes (`edit_document`) as the steps that write them.
 */

export const MAX_CHANGES = 150;

export const changeSchema = z.object({
  action: z.enum(['replace', 'insert', 'delete']),
  id: z.string().min(1).max(64),
  before: z.boolean().optional(),
  text: z.string().max(MAX_PARAGRAPH_TEXT).optional(),
  kind: writerKindSchema.optional(),
  level: z.number().int().min(1).max(6).optional(),
  list: z.enum(['none', 'bullet', 'number']).optional(),
});
type Change = z.infer<typeof changeSchema>;

// ── The text as it is read and written ──────────────────────────────────

const escaped = (text: string) => text.replace(/([\\*[])/g, '\\$1').replace(/<(\/?u>)/g, '\\<$1');

/** A paragraph's runs as one line: `**bold**`, `*italic*`, `<u>…</u>`, `[words](link)`. */
function markedText(runs: readonly WriterRun[]): string {
  return runs
    .map((run) => {
      if (run.text === '') return '';
      let text = escaped(run.text);
      if (run.link) text = `[${text}](${run.link})`;
      if (run.underline) text = `<u>${text}</u>`;
      if (run.italic) text = `*${text}*`;
      if (run.bold) text = `**${text}**`;
      return text;
    })
    .join('');
}

/** What every stretch of a paragraph has in common beyond its marks: a rewritten one keeps it. */
function lookOf(runs: readonly WriterRun[]): Partial<WriterRun> {
  const written = runs.filter((run) => run.text !== '');
  const [first] = written;
  if (!first) return {};
  const look: Partial<WriterRun> = {};
  if (first.color && written.every((run) => run.color === first.color)) look.color = first.color;
  if (first.highlight && written.every((run) => run.highlight === first.highlight))
    look.highlight = first.highlight;
  if (first.font && written.every((run) => run.font === first.font)) look.font = first.font;
  if (first.size && written.every((run) => run.size === first.size)) look.size = first.size;
  return look;
}

/** The line back into runs. A sign that opens nothing is the sign itself. */
function runsOf(text: string, look: Partial<WriterRun> = {}): WriterRun[] {
  const runs: WriterRun[] = [];
  const marks = { bold: false, italic: false, underline: false };
  let buffer = '';
  const flush = (link?: string) => {
    if (buffer === '') return;
    runs.push({
      ...look,
      text: buffer,
      ...(marks.bold && { bold: true }),
      ...(marks.italic && { italic: true }),
      ...(marks.underline && { underline: true }),
      ...(link && { link }),
    });
    buffer = '';
  };
  /** Another of the sign after `from`, not escaped. */
  const closes = (sign: string, from: number) => {
    for (let at = from; at < text.length; at += 1) {
      if (text[at] === '\\') at += 1;
      else if (text.startsWith(sign, at)) return true;
    }
    return false;
  };
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at];
    if (char === '\\' && at + 1 < text.length) {
      buffer += text[at + 1];
      at += 1;
    } else if (text.startsWith('**', at) && (marks.bold || closes('**', at + 2))) {
      flush();
      marks.bold = !marks.bold;
      at += 1;
    } else if (char === '*' && (marks.italic || closes('*', at + 1))) {
      flush();
      marks.italic = !marks.italic;
    } else if (text.startsWith('<u>', at) && closes('</u>', at + 3)) {
      flush();
      marks.underline = true;
      at += 2;
    } else if (text.startsWith('</u>', at) && marks.underline) {
      flush();
      marks.underline = false;
      at += 3;
    } else {
      const link =
        char === '[' ? /^\[((?:\\.|[^\]\\])*)\]\(([^)\s]+)\)/.exec(text.slice(at)) : null;
      if (link?.[2] && isWriterLink(link[2])) {
        flush();
        const inner = { ...marks };
        for (const run of runsOf(link[1] ?? '', look)) {
          runs.push({
            ...run,
            ...(inner.bold && { bold: true }),
            ...(inner.italic && { italic: true }),
            ...(inner.underline && { underline: true }),
            link: link[2],
          });
        }
        at += link[0].length - 1;
      } else buffer += char;
    }
  }
  flush();
  return runs;
}

const fixed = (block: WriterParagraphBlock) =>
  block.locked === true ||
  (block.pictures?.length ?? 0) > 0 ||
  // A picture in the line is one character of the text that cannot be written.
  block.runs.some((run) => run.picture !== undefined);

function paragraphLine(block: WriterParagraphBlock, raw = false): string {
  if (raw) return `<p id="${block.id}">${writerText(block)}</p>`;
  const said = [
    `id="${block.id}"`,
    ...(block.kind !== 'text' ? [`kind="${block.kind}"`] : []),
    ...(block.kind === 'heading' ? [`level="${block.level ?? 1}"`] : []),
    ...(block.list ? [`list="${block.list.kind}"`] : []),
    ...(fixed(block) ? ['locked="true"'] : []),
  ];
  return `<p ${said.join(' ')}>${markedText(block.runs)}</p>`;
}

/**
 * A Markdown page's drawings by hand: their strokes left out – nothing to read or
 * write, and a page of handwriting is thousands of numbers.
 */
function withoutInk(blocks: readonly WriterBlock[]): WriterBlock[] {
  const strokes = inkStrokeLines(
    blocks.map((block) => (block.type === 'paragraph' ? writerText(block) : '')),
  );
  return blocks.filter((_, index) => !strokes.has(index));
}

/** The whole text, paragraph by paragraph, tables with their cells. */
export function documentForPrompt(blocks: readonly WriterBlock[], raw = false): string {
  return (raw ? withoutInk(blocks) : blocks)
    .map((block) =>
      block.type === 'paragraph'
        ? paragraphLine(block, raw)
        : [
            `<table id="${block.id}">`,
            ...block.rows.map(
              (row) =>
                `<row>${row.map((cell) => `<cell>${cell.blocks.map((each) => paragraphLine(each, raw)).join('')}</cell>`).join('')}</row>`,
            ),
            '</table>',
          ].join('\n'),
    )
    .join('\n');
}

// ── Its changes as steps ────────────────────────────────────────────────────

/** A call the app has to send again: said to it as the tool's answer. */
export class PlanError extends Error {}

const newParagraphId = () =>
  `p${Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(36).padStart(2, '0')).join('')}`.slice(
    0,
    14,
  );

function paragraphFrom(
  change: Change,
  old: WriterParagraphBlock | null,
  raw: boolean,
): WriterParagraph {
  if (change.text === undefined && !old) throw new PlanError('An inserted paragraph needs "text".');
  const kind = change.kind ?? old?.kind ?? 'text';
  const list =
    change.list === 'none'
      ? undefined
      : change.list
        ? { kind: change.list, level: old?.list?.level ?? 0 }
        : old?.list;
  const paragraph = writerParagraphSchema.safeParse({
    kind,
    ...(kind === 'heading' && { level: change.level ?? old?.level ?? 1 }),
    ...(old?.align !== undefined && { align: old.align }),
    ...(list && { list }),
    ...(old?.breakBefore !== undefined && { breakBefore: old.breakBefore }),
    runs:
      change.text === undefined
        ? (old?.runs ?? [])
        : raw
          ? [{ text: change.text }]
          : runsOf(change.text, lookOf(old?.runs ?? [])),
  });
  if (!paragraph.success) {
    throw new PlanError(
      `Paragraph "${change.id}" cannot be written like that: ${paragraph.error.issues[0]?.message ?? 'too long'}.`,
    );
  }
  return paragraph.data;
}

/** The changes as the step that writes them; `raw`: a Markdown page, its lines as they are sent. */
export function planChanges(
  blocks: readonly WriterBlock[],
  changes: readonly Change[],
  raw = false,
): WriterOperation[] {
  type Siblings = readonly { id: string }[];
  const where = new Map<string, { block: WriterParagraphBlock; siblings: Siblings }>();
  const tables = new Set<string>();
  for (const block of blocks) {
    if (block.type === 'paragraph') where.set(block.id, { block, siblings: blocks });
    else {
      tables.add(block.id);
      for (const row of block.rows) {
        for (const cell of row) {
          for (const each of cell.blocks)
            where.set(each.id, { block: each, siblings: cell.blocks });
        }
      }
    }
  }
  const operations: WriterOperation[] = [];
  const deleted = new Set<string>();
  const replaced = new Set<string>();
  const anchors = new Set<string>();
  /** The last paragraph put in after each one: the next comes after that. */
  const last = new Map<string, string>();
  for (const change of changes) {
    if (change.action === 'insert') {
      if (!where.has(change.id) && !tables.has(change.id))
        throw new PlanError(`There is no paragraph "${change.id}".`);
      const id = newParagraphId();
      const paragraph = paragraphFrom(change, null, raw);
      anchors.add(change.id);
      if (change.before)
        operations.push({ type: 'insertParagraph', id, beforeId: change.id, paragraph });
      else {
        operations.push({
          type: 'insertParagraph',
          id,
          afterId: last.get(change.id) ?? change.id,
          paragraph,
        });
        last.set(change.id, id);
      }
      continue;
    }
    const found = where.get(change.id);
    if (!found) throw new PlanError(`There is no paragraph "${change.id}".`);
    if (fixed(found.block)) throw new PlanError(`Paragraph "${change.id}" is locked: leave it.`);
    if (deleted.has(change.id) || replaced.has(change.id))
      throw new PlanError(`Paragraph "${change.id}" is changed twice: once is enough.`);
    if (change.action === 'replace') {
      replaced.add(change.id);
      operations.push({
        type: 'setParagraph',
        id: change.id,
        paragraph: paragraphFrom(change, found.block, raw),
      });
    } else {
      deleted.add(change.id);
      operations.push({ type: 'remove', id: change.id });
    }
  }
  const seen = new Set<Siblings>();
  for (const id of deleted) {
    if (anchors.has(id))
      throw new PlanError(
        `Paragraph "${id}" is deleted and a new one put beside it: name another.`,
      );
    const siblings = where.get(id)?.siblings;
    if (!siblings || seen.has(siblings)) continue;
    seen.add(siblings);
    if (siblings.every((each) => deleted.has(each.id))) {
      throw new PlanError(
        siblings === blocks
          ? 'The document cannot be emptied: keep a paragraph.'
          : `A table's cell keeps a paragraph: give "${id}" an empty text instead of deleting it.`,
      );
    }
  }
  return operations;
}
