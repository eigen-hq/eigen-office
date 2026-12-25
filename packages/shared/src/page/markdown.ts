import markdownIt, { type Token } from 'markdown-it';
import type { Node as PMNode } from '@tiptap/pm/model';
import {
  MarkdownParser,
  MarkdownSerializer,
  type MarkdownSerializerState,
} from 'prosemirror-markdown';
import { isCalloutTone, isLiveKind, pageSchema, type RawKind } from './schema';
import { HIGHLIGHT_OPEN, isBareWebUrl, TEXT_COLOR_OPEN, WEB_URL } from './fences';
import {
  columnParts,
  DIAGRAM_LINE,
  PAGE_CARD_LINE,
  splitUnits,
  unitText,
  type Line,
  type Unit,
} from './units';

export { isBareWebUrl, WEB_URL };

/*
 * One block of a page's file as the page's node, and a node as Markdown – the dialect the agents
 * write and read: GitHub's Markdown, a file named in the text as `[[file:id|Name]]`, a web
 * address bare or `<…>`, a live block `{{dateien}}`, a callout `> [!NOTE]`. A block the page does
 * not type in (a table, HTML, a drawing, a flowchart, anything it would not read back as it
 * shows it) is a `rawBlock`, kept as written. Read the same in the browser and on the server.
 */

// ── Web addresses and links in the text ─────────────────────────────────────

const WEB_URL_START = new RegExp(`^${WEB_URL}`);
/** `url` written bare with `after` behind it reads back as just `url`. */
const readsBackAs = (url: string, after: string) => WEB_URL_START.exec(url + after)?.[0] === url;

/** `[[file:id|Name]]` – as the agents write a file into their answers (`cloud/lib/named.ts`). */
export const PAGE_LINK = /\[\[(file|folder|area|presentation):([0-9a-f-]{36})\|([^\]\n}]+)\]\]/;

/** What a link's name may not hold (it ends the link): kept out, as Cloud never names so. */
export const linkName = (name: string) => name.replace(/[\]}\n]/g, ' ').trim();

/** A diagram's link alone on its line: the diagram, drawn. */
const DIAGRAM_EMBED = DIAGRAM_LINE;
/** A live block alone on its line. */
const LIVE = /^\{\{\s*([a-zäöü]+)\s*\}\}\s*$/;
const CALLOUT_HEAD = /^\s{0,3}>\s*\[!([A-Z]+)\]\s*$/;
const TASK = /^\[([ xX])\] /;

const IN_TEXT = new RegExp(`${PAGE_LINK.source}|<(https?:\\/\\/[^\\s<>]+)>|(${WEB_URL})`, 'g');

// ── Reading ─────────────────────────────────────────────────────────────────

const md = markdownIt('default', { html: true, linkify: false, typographer: false }).disable([
  'table',
  'image',
  'autolink',
]);

/** The tags that carry a colour, by name: the token they become, and how one with an accent reads. */
const COLOR_TAGS = {
  span: { type: 'color', accent: new RegExp(`^${TEXT_COLOR_OPEN.source}$`, 'i') },
  mark: { type: 'highlight', accent: new RegExp(`^${HIGHLIGHT_OPEN.source}$`, 'i') },
} as const;

/**
 * markdown-it's tokens as the parser below takes them: `<u>` underlines, a `<span>` or `<mark>`
 * with an accent colour that is closed again colours the words or their ground, other HTML is text.
 */
function inlineTokens(tokens: Token[]): Token[] {
  const opened = {
    span: [] as { token: Token; color: string | undefined }[],
    mark: [] as { token: Token; color: string | undefined }[],
  };
  for (const token of tokens) {
    if (token.children) inlineTokens(token.children);
    if (token.type !== 'html_inline') continue;
    if (/^<u>$/i.test(token.content)) token.type = 'u_open';
    else if (/^<\/u>$/i.test(token.content)) token.type = 'u_close';
    else {
      token.type = 'text';
      const tag = /^<(\/?)(span|mark)(?=[\s>])/i.exec(token.content);
      if (!tag) continue;
      const name = tag[2]!.toLowerCase() as keyof typeof COLOR_TAGS;
      const { type, accent } = COLOR_TAGS[name];
      if (!tag[1]) {
        opened[name].push({ token, color: accent.exec(token.content)?.[1]?.toLowerCase() });
        continue;
      }
      const open = opened[name].pop();
      // One colour in another: the inner one stays as written.
      if (!open?.color || opened[name].some((outer) => outer.color)) continue;
      open.token.type = `${type}_open`;
      open.token.attrSet('color', open.color);
      token.type = `${type}_close`;
    }
  }
  return tokens;
}

const parser = new MarkdownParser(
  pageSchema,
  { parse: (src: string) => inlineTokens(md.parse(src, {})) } as unknown as ConstructorParameters<
    typeof MarkdownParser
  >[1],
  {
    blockquote: { block: 'blockquote' },
    paragraph: { block: 'paragraph' },
    list_item: { block: 'listItem' },
    bullet_list: { block: 'bulletList' },
    ordered_list: {
      block: 'orderedList',
      getAttrs: (token) => ({ start: Number(token.attrGet('start')) || 1 }),
    },
    heading: { block: 'heading', getAttrs: (token) => ({ level: Number(token.tag.slice(1)) }) },
    code_block: { block: 'codeBlock', noCloseToken: true },
    fence: {
      block: 'codeBlock',
      getAttrs: (token) => ({ language: token.info.trim() || null }),
      noCloseToken: true,
    },
    hr: { node: 'horizontalRule' },
    hardbreak: { node: 'hardBreak' },
    softbreak: { node: 'hardBreak' },
    em: { mark: 'italic' },
    strong: { mark: 'bold' },
    s: { mark: 'strike' },
    u: { mark: 'underline' },
    color: { mark: 'textColor', getAttrs: (token) => ({ color: token.attrGet('color') }) },
    highlight: { mark: 'highlight', getAttrs: (token) => ({ color: token.attrGet('color') }) },
    code_inline: { mark: 'code', noCloseToken: true },
    link: {
      mark: 'link',
      getAttrs: (token) => ({
        href: token.attrGet('href'),
        title: token.attrGet('title') || null,
      }),
    },
  },
);

type Json = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: Json[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  text?: string;
};

/** A text's links to files and its web addresses as their nodes (not inside a link or code). */
function splitText(node: Json): Json[] {
  const text = node.text ?? '';
  if (node.marks?.some((mark) => mark.type === 'link' || mark.type === 'code')) return [node];
  const out: Json[] = [];
  let at = 0;
  const plain = (end: number) => {
    if (end > at) out.push({ ...node, text: text.slice(at, end) });
  };
  for (const match of text.matchAll(IN_TEXT)) {
    const start = match.index;
    plain(start);
    if (match[1]) {
      out.push({
        type: 'pageLink',
        attrs: { kind: match[1], target: match[2], name: match[3]!.trim() },
      });
    } else {
      out.push({ type: 'webChip', attrs: { url: match[4] ?? match[5], pointy: !!match[4] } });
    }
    at = start + match[0].length;
  }
  plain(text.length);
  return out;
}

/** Check lists (`- [ ] …`, every item one) and the text's own nodes, through the tree. */
function finish(node: Json): Json {
  let content = node.content?.flatMap((child) =>
    child.type === 'text' ? splitText(child) : [finish(child)],
  );
  if (node.type === 'bulletList' && content?.length) {
    const firstText = (item: Json) => item.content?.[0]?.content?.[0];
    const tasks = content.every((item) => {
      const first = firstText(item);
      return first?.type === 'text' && !first.marks?.length && TASK.test(first.text ?? '');
    });
    if (tasks) {
      content = content.map((item) => {
        const [paragraph, ...rest] = item.content!;
        const [first, ...words] = paragraph!.content!;
        const checked = TASK.exec(first!.text!)![1] !== ' ';
        const left = first!.text!.replace(TASK, '');
        return {
          type: 'taskItem',
          attrs: { checked },
          content: [
            { ...paragraph!, content: left ? [{ ...first!, text: left }, ...words] : words },
            ...rest,
          ],
        };
      });
      return { ...node, type: 'taskList', content };
    }
  }
  return content ? { ...node, content } : node;
}

const raw = (text: string, kind: RawKind = 'raw'): PMNode =>
  pageSchema.nodes.rawBlock!.create({ text, raw: kind });

/** Markdown read as blocks: exactly one, or none where it says nothing. */
function parseBlocks(text: string): PMNode[] | null {
  try {
    const doc = parser.parse(text);
    if (!doc) return null;
    const json = finish(doc.toJSON() as Json);
    const blocks = pageSchema.nodeFromJSON(json);
    blocks.check();
    const out: PMNode[] = [];
    blocks.forEach((child) => out.push(child));
    return out;
  } catch {
    return null;
  }
}

function callout(unit: Unit): PMNode | null {
  const tone = CALLOUT_HEAD.exec(unit.lines[0]!.text)?.[1];
  if (!tone || !isCalloutTone(tone)) return null;
  const inner = unit.lines
    .slice(1)
    .map((line) => line.text.replace(/^\s{0,3}>\s?/, ''))
    .join('\n');
  if (!inner.trim()) return pageSchema.nodes.callout!.create({ tone });
  const blocks = parseBlocks(inner);
  // Only text inside: anything more stays as it is written.
  if (blocks?.length !== 1 || blocks[0]!.type.name !== 'paragraph') return null;
  return pageSchema.nodes.callout!.create({ tone }, blocks[0]!.content);
}

const parsed = new Map<string, PMNode>();
/** As many blocks' nodes as a page has, kept between reads of the same file. */
const PARSED_KEPT = 4000;

/**
 * A block of the file as the page's one node: what the page types in as its node, the rest as
 * written (`rawBlock`). The same text is the same node every time it is read.
 */
export function parseUnit(unit: Unit): PMNode {
  const text = unitText(unit);
  const key = `${unit.kind}\u0000${text}`;
  const known = parsed.get(key);
  if (known) return known;
  const node = readUnit(unit, text);
  if (parsed.size >= PARSED_KEPT) parsed.delete(parsed.keys().next().value!);
  parsed.set(key, node);
  return node;
}

/** A column's lines as its blocks: an empty line where it says nothing. */
function columnOf(lines: readonly Line[]): PMNode {
  const { nodes } = pageSchema;
  const blocks = splitUnits(lines).units.map((unit) =>
    unit.kind === 'front' ? raw(unitText(unit)) : parseUnit(unit),
  );
  return nodes.column!.create(null, blocks.length > 0 ? blocks : [nodes.paragraph!.create()]);
}

function readUnit(unit: Unit, text: string): PMNode {
  const { nodes } = pageSchema;
  switch (unit.kind) {
    case 'columns':
      return nodes.columns!.create(null, columnParts(unit).columns.map(columnOf));
    case 'raw':
    case 'table':
    case 'diagram':
    case 'ink':
    case 'front':
      return raw(text, unit.kind === 'front' ? 'raw' : unit.kind);
    case 'rule':
      return nodes.horizontalRule!.create();
    case 'live': {
      const kind = LIVE.exec(text)?.[1] ?? '';
      return isLiveKind(kind) ? nodes.liveBlock!.create({ live: kind }) : raw(text);
    }
    case 'quote': {
      const box = callout(unit);
      if (box) return box;
      if (CALLOUT_HEAD.test(unit.lines[0]!.text)) return raw(text);
      break;
    }
    case 'paragraph': {
      if (unit.lines.length === 1) {
        const line = unit.lines[0]!.text.trim();
        const diagram = DIAGRAM_EMBED.exec(line);
        if (diagram) return nodes.diagramEmbed!.create({ target: diagram[1], name: diagram[2] });
        const card = PAGE_CARD_LINE.exec(line);
        if (card)
          return nodes.pageCard!.create({ target: card[1], name: card[2]!.trim(), size: card[3] });
        if (isBareWebUrl(line)) return nodes.webCard!.create({ url: line });
      }
      break;
    }
    default:
      break;
  }
  const blocks = parseBlocks(text);
  return blocks?.length === 1 ? blocks[0]! : raw(text);
}

// ── Writing ─────────────────────────────────────────────────────────────────

/** What would start another block at a line's start, beyond what `esc` already escapes. */
const LINE_START = /^(\{\{|<|=+\s*$|\d+\)\s|\|)/;

type State = MarkdownSerializerState & {
  atBlockStart: boolean;
  atBlank(): boolean;
  esc(text: string, startOfLine?: boolean): string;
};

function text(state: State, node: PMNode) {
  const lineStart = state.atBlank() || state.atBlockStart;
  let out = state.esc(node.text ?? '', lineStart);
  if (lineStart) out = out.replace(LINE_START, (match) => `\\${match}`);
  state.text(out, false);
}

/** A web address in the text: bare where it reads back so, `<…>` where it would not. */
function webChip(state: State, node: PMNode, parent: PMNode, index: number) {
  const url = String(node.attrs.url);
  const next = index + 1 < parent.childCount ? parent.child(index + 1) : null;
  const after = !next ? '' : next.isText && next.marks.length === 0 ? next.text! : null;
  const alone = parent.childCount === 1;
  const bare = !node.attrs.pointy && !alone && after !== null && readsBackAs(url, after);
  state.write(bare ? url : `<${url}>`);
}

function fence(content: string) {
  const longest = Math.max(0, ...[...content.matchAll(/`+/g)].map((run) => run[0].length));
  return '`'.repeat(Math.max(3, longest + 1));
}

const serializer = new MarkdownSerializer(
  {
    doc: (state, node) => state.renderContent(node),
    paragraph: (state, node) => {
      state.renderInline(node);
      state.closeBlock(node);
    },
    heading: (state, node) => {
      state.write(`${'#'.repeat(Number(node.attrs.level))} `);
      state.renderInline(node, false);
      state.closeBlock(node);
    },
    blockquote: (state, node) => state.wrapBlock('> ', null, node, () => state.renderContent(node)),
    callout: (state, node) =>
      state.wrapBlock('> ', null, node, () => {
        state.write(`[!${String(node.attrs.tone)}]`);
        if (node.childCount > 0) {
          state.ensureNewLine();
          state.renderInline(node);
        }
      }),
    bulletList: (state, node) => state.renderList(node, '  ', () => '- '),
    taskList: (state, node) => state.renderList(node, '  ', () => '- '),
    orderedList: (state, node) => {
      const start = Number(node.attrs.start) || 1;
      const widest = String(start + node.childCount - 1).length;
      state.renderList(node, ' '.repeat(widest + 2), (index) => {
        const number = String(start + index);
        return `${' '.repeat(widest - number.length)}${number}. `;
      });
    },
    listItem: (state, node) => state.renderContent(node),
    taskItem: (state, node) => {
      state.write(node.attrs.checked ? '[x] ' : '[ ] ');
      state.renderContent(node);
    },
    codeBlock: (state, node) => {
      const mark = fence(node.textContent);
      state.write(`${mark}${(node.attrs.language as string | null) ?? ''}\n`);
      state.text(node.textContent, false);
      state.ensureNewLine();
      state.write(mark);
      state.closeBlock(node);
    },
    horizontalRule: (state, node) => {
      state.write('---');
      state.closeBlock(node);
    },
    hardBreak: (state, node, parent, index) => {
      // The last thing in its block is nothing in the file; a heading has one line.
      if (index + 1 >= parent.childCount) return;
      if (parent.type.name === 'heading') state.write(' ');
      else state.write('\n');
    },
    text: (state, node) => text(state as State, node),
    pageLink: (state, node) =>
      state.write(
        `[[${String(node.attrs.kind)}:${String(node.attrs.target)}|${linkName(String(node.attrs.name))}]]`,
      ),
    webChip: (state, node, parent, index) => webChip(state as State, node, parent, index),
    webCard: (state, node) => {
      const url = String(node.attrs.url);
      state.write(isBareWebUrl(url) ? url : `<${url}>`);
      state.closeBlock(node);
    },
    liveBlock: (state, node) => {
      state.write(`{{${String(node.attrs.live)}}}`);
      state.closeBlock(node);
    },
    diagramEmbed: (state, node) => {
      state.write(`[[file:${String(node.attrs.target)}|${linkName(String(node.attrs.name))}]]`);
      state.closeBlock(node);
    },
    pageCard: (state, node) => {
      const { target, name, size } = node.attrs;
      state.write(
        `[[file:${String(target)}|${linkName(String(name))}]] <!-- widget: ${String(size)} -->`,
      );
      state.closeBlock(node);
    },
    rawBlock: (state, node) => {
      state.text(String(node.attrs.text), false);
      state.closeBlock(node);
    },
  },
  {
    textColor: {
      open: (_state, mark) => `<span style="color:${String(mark.attrs.color)}">`,
      close: '</span>',
      expelEnclosingWhitespace: true,
    },
    highlight: {
      open: (_state, mark) => `<mark style="background:${String(mark.attrs.color)}">`,
      close: '</mark>',
      expelEnclosingWhitespace: true,
    },
    italic: { open: '*', close: '*', mixable: true, expelEnclosingWhitespace: true },
    bold: { open: '**', close: '**', mixable: true, expelEnclosingWhitespace: true },
    underline: { open: '<u>', close: '</u>', mixable: true, expelEnclosingWhitespace: true },
    strike: { open: '~~', close: '~~', mixable: true, expelEnclosingWhitespace: true },
    code: { open: '`', close: '`', escape: false, expelEnclosingWhitespace: true },
    link: {
      open: '[',
      close: (_state, mark) => {
        const href = String(mark.attrs.href ?? '').replace(/[()\s]/g, (char) =>
          char === ' ' ? '%20' : `\\${char}`,
        );
        const title = mark.attrs.title ? ` "${String(mark.attrs.title).replace(/"/g, '\\"')}"` : '';
        return `](${href}${title})`;
      },
    },
  },
  { strict: true, hardBreakNodeName: 'hardBreak' },
);

/** The marker lines of a row of columns, as they are written anew. */
export const COLUMN_MARKS = {
  open: '<!-- columns -->',
  split: '<!-- column -->',
  close: '<!-- /columns -->',
} as const;

/** A column's blocks as Markdown, a blank line between two; nothing for an empty one. */
export function serializeColumn(column: PMNode): string {
  const out: string[] = [];
  column.forEach((child) => {
    if (!isEmptyBlock(child)) out.push(serializeBlock(child));
  });
  return out.join('\n\n');
}

/** A block of the page as Markdown, as it is written into the file anew. */
export function serializeBlock(node: PMNode): string {
  if (node.type.name === 'columns') {
    const parts: string[] = [COLUMN_MARKS.open];
    node.forEach((column, _offset, index) => {
      if (index > 0) parts.push(COLUMN_MARKS.split);
      const inner = serializeColumn(column);
      parts.push(inner ? `\n${inner}\n` : '');
    });
    parts.push(COLUMN_MARKS.close);
    return parts.join('\n');
  }
  const doc = pageSchema.nodes.doc!.create(null, node);
  return serializer.serialize(doc, { tightLists: true }).replace(/\n+$/, '');
}

/** Whether a block says nothing (an empty paragraph): nothing in the file. */
export const isEmptyBlock = (node: PMNode) =>
  node.type.name === 'paragraph' && node.content.size === 0;
