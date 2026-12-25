import { getSchema, Mark, Node, type AnyExtension } from '@tiptap/core';
import Blockquote from '@tiptap/extension-blockquote';
import Bold from '@tiptap/extension-bold';
import Code from '@tiptap/extension-code';
import CodeBlock from '@tiptap/extension-code-block';
import Document from '@tiptap/extension-document';
import HardBreak from '@tiptap/extension-hard-break';
import Heading from '@tiptap/extension-heading';
import HorizontalRule from '@tiptap/extension-horizontal-rule';
import Italic from '@tiptap/extension-italic';
import Link from '@tiptap/extension-link';
import { BulletList, ListItem, OrderedList, TaskItem, TaskList } from '@tiptap/extension-list';
import Paragraph from '@tiptap/extension-paragraph';
import Strike from '@tiptap/extension-strike';
import Text from '@tiptap/extension-text';
import Underline from '@tiptap/extension-underline';
import { accentColorSchema } from '../model';

/*
 * What a page is made of, the same in the browser (the editor, `features/pages`) and on the
 * server (the page typed in together, `apps/api/src/services/page-live.ts`): the page lives as a Y document
 * of these nodes while it is open, and its Markdown file is written from them (`markdown.ts`).
 * The browser adds how each one looks and behaves (`extend`), never a node or an attribute: a
 * node one side does not know is deleted by the other – for everyone.
 *
 * Beside Markdown's headings, paragraphs, lists, check lists, quotes, code and rules:
 * - `pageLink` – a file, folder, area or presentation named in the text (`[[file:id|Name]]`, as
 *   the agents write them); a page under this one is such a link on a line of its own.
 * - `webChip` – a web address in a sentence (`https://…`, `<https://…>`): its site's icon and title.
 * - `webCard` – a web address alone on its line: its card (Notion's bookmark).
 * - `liveBlock` – what lives elsewhere, shown as it is now (`{{dateien}}`, …).
 * - `diagramEmbed` – a diagram from Cloud, drawn: its link alone on a line (`[[file:id|X.diagram]]`).
 * - `pageCard` – a page shown as a widget, its picture and name: its link alone on a line with its size
 *   behind it (`[[file:id|X.md]] <!-- widget: small -->`) – read anywhere else a link as any.
 * - `rawBlock` – what the page draws but does not type in: a table, a ```mermaid flowchart, a
 *   drawing (```ink), HTML or a reference; its Markdown kept as it stands (`text`).
 * - `callout` – a box with a tone (`> [!NOTE]`, as GitHub writes it).
 * - `columns` of `column`s – blocks side by side (Notion's columns): `<!-- columns -->`, its
 *   columns parted by `<!-- column -->`, closed by `<!-- /columns -->` – HTML comments, so the file
 *   read anywhere else shows the columns one under the other.
 * - the mark `textColor` – words in one of the accent colours: `<span style="color:red">…</span>`,
 *   a colour everywhere; here it follows the theme (`page.css`).
 * - the mark `highlight` – words on one of them: `<mark style="background:yellow">…</mark>`.
 */

/** Raised whenever a node or an attribute changes: an editor of another schema is refused. */
export const PAGE_SCHEMA_VERSION = 5;

export const PAGE_LINK_KINDS = ['file', 'folder', 'area', 'presentation'] as const;
export type PageLinkKind = (typeof PAGE_LINK_KINDS)[number];

/** What a live block shows: the pages under this one, the files beside it, the area's … */
export const LIVE_KINDS = ['unterseiten', 'dateien', 'aufgaben', 'personen', 'termine'] as const;
export type LiveKind = (typeof LIVE_KINDS)[number];
export const isLiveKind = (value: string): value is LiveKind =>
  (LIVE_KINDS as readonly string[]).includes(value);

/**
 * How large a page's widget is: `small` as wide as a list, `wide` as the page – both two rows high –,
 * `large` as wide and four rows high.
 */
export const PAGE_CARD_SIZES = ['small', 'wide', 'large'] as const;
export type PageCardSize = (typeof PAGE_CARD_SIZES)[number];

/**
 * `table`: drawn as a table; `diagram`: a ```mermaid flowchart, drawn; `ink`: a drawing by hand
 * (```ink); `raw`: shown as written.
 */
export const RAW_KINDS = ['table', 'diagram', 'ink', 'raw'] as const;
export type RawKind = (typeof RAW_KINDS)[number];

/** The tones GitHub writes (`> [!NOTE]`), each with its look. */
export const CALLOUT_TONES = ['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION'] as const;
export type CalloutTone = (typeof CALLOUT_TONES)[number];
export const isCalloutTone = (value: string): value is CalloutTone =>
  (CALLOUT_TONES as readonly string[]).includes(value);

/** An attribute kept in the node and copied with it (`data-…` in the clipboard's HTML). */
const kept = (name: string, fallback: unknown) => ({
  default: fallback,
  parseHTML: (element: { getAttribute(name: string): string | null }) => {
    const value = element.getAttribute(`data-${name}`);
    if (value === null) return fallback;
    return typeof fallback === 'boolean' ? value === 'true' : value;
  },
  renderHTML: (attributes: Record<string, unknown>) => ({
    [`data-${name}`]: String(attributes[name] ?? ''),
  }),
});

/** A node the page draws itself (the browser's node view), one block or one word wide. */
function atom(
  name: string,
  inline: boolean,
  attributes: Record<string, unknown>,
  className: string,
) {
  const tag = inline ? 'span' : 'div';
  return Node.create({
    name,
    group: inline ? 'inline' : 'block',
    inline,
    atom: true,
    selectable: true,
    draggable: false,
    addAttributes() {
      return Object.fromEntries(
        Object.entries(attributes).map(([key, fallback]) => [key, kept(key, fallback)]),
      );
    },
    parseHTML() {
      return [{ tag: `${tag}[data-${name}]` }];
    },
    renderHTML({ HTMLAttributes }) {
      return [tag, { ...HTMLAttributes, [`data-${name}`]: '', class: className }];
    },
  });
}

export const PageLinkNode = atom(
  'pageLink',
  true,
  { kind: 'file', target: '', name: '' },
  'page-link',
);
export const WebChipNode = atom('webChip', true, { url: '', pointy: false }, 'page-web');
export const WebCardNode = atom('webCard', false, { url: '' }, 'page-block');
export const LiveBlockNode = atom('liveBlock', false, { live: 'dateien' }, 'page-block');
export const DiagramEmbedNode = atom('diagramEmbed', false, { target: '', name: '' }, 'page-block');
export const PageCardNode = atom(
  'pageCard',
  false,
  { target: '', name: '', size: 'small' },
  'page-block',
);
export const RawBlockNode = atom('rawBlock', false, { text: '', raw: 'raw' }, 'page-block');

export const CalloutNode = Node.create({
  name: 'callout',
  group: 'block',
  content: 'inline*',
  defining: true,
  addAttributes() {
    return { tone: kept('tone', 'NOTE') };
  },
  parseHTML() {
    return [{ tag: 'div[data-callout]' }];
  },
  renderHTML({ node, HTMLAttributes }) {
    const tone = String(node.attrs.tone).toLowerCase();
    return [
      'div',
      { ...HTMLAttributes, 'data-callout': '', class: `page-callout page-callout--${tone}` },
      0,
    ];
  },
});

/** Blocks side by side: a row of columns, as wide each (`<!-- columns -->`). */
export const ColumnsNode = Node.create({
  name: 'columns',
  group: 'block',
  content: 'column+',
  isolating: true,
  selectable: false,
  draggable: false,
  parseHTML() {
    return [{ tag: 'div[data-columns]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', { ...HTMLAttributes, 'data-columns': '', class: 'page-columns' }, 0];
  },
});

/** One column of a row: blocks one under the other; never typed out of (`isolating`). */
export const ColumnNode = Node.create({
  name: 'column',
  content: 'block+',
  isolating: true,
  selectable: false,
  draggable: false,
  parseHTML() {
    return [{ tag: 'div[data-column]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', { ...HTMLAttributes, 'data-column': '', class: 'page-column' }, 0];
  },
});

/**
 * A colour words carry – an accent, as the pen's: `data-…` in the page, coloured by `page.css`. Not
 * Tiptap's `Color` and `Highlight`: they keep a CSS colour that knows no theme, and take over every
 * colour pasted.
 */
const colorMark = (name: string, tag: string, attribute: string) =>
  Mark.create({
    name,
    addAttributes() {
      return {
        color: {
          default: 'red',
          parseHTML: (element) => element.getAttribute(attribute),
          renderHTML: ({ color }) => ({ [attribute]: String(color) }),
        },
      };
    },
    parseHTML() {
      return [
        {
          tag: `${tag}[${attribute}]`,
          getAttrs: (element) =>
            accentColorSchema.safeParse(element.getAttribute(attribute)).success && null,
        },
      ];
    },
    renderHTML({ HTMLAttributes }) {
      return [tag, HTMLAttributes, 0];
    },
  });

/** The colour of words. */
const TextColor = colorMark('textColor', 'span', 'data-text-color');
/** The colour words stand on. */
const Highlight = colorMark('highlight', 'mark', 'data-highlight');

/** Every node and mark of a page, as the browser and the server both know them. */
export const PAGE_EXTENSIONS: AnyExtension[] = [
  Document,
  Paragraph.configure({ HTMLAttributes: { class: 'page-p' } }),
  Text,
  Heading.configure({ levels: [1, 2, 3, 4, 5, 6] }),
  Blockquote.configure({ HTMLAttributes: { class: 'page-quote' } }),
  BulletList.configure({ HTMLAttributes: { class: 'page-ul' } }),
  OrderedList.configure({ HTMLAttributes: { class: 'page-ol' } }),
  ListItem.configure({ HTMLAttributes: { class: 'page-li' } }),
  TaskList.configure({ HTMLAttributes: { class: 'page-checklist' } }),
  TaskItem.configure({
    nested: true,
    HTMLAttributes: { class: 'page-li-check' },
    a11y: { checkboxLabel: (node) => `Erledigt: ${node.textContent || 'leere Aufgabe'}` },
  }),
  CodeBlock.configure({ HTMLAttributes: { class: 'page-code' } }),
  HorizontalRule.configure({ HTMLAttributes: { class: 'page-rule' } }),
  HardBreak,
  CalloutNode,
  ColumnsNode,
  ColumnNode,
  PageLinkNode,
  WebChipNode,
  WebCardNode,
  LiveBlockNode,
  DiagramEmbedNode,
  PageCardNode,
  RawBlockNode,
  // Before the others: written outermost, so `**` never stands between a letter and its tag.
  TextColor,
  Highlight,
  Bold.configure({ HTMLAttributes: { class: 'page-bold' } }),
  Italic.configure({ HTMLAttributes: { class: 'page-italic' } }),
  Underline.configure({ HTMLAttributes: { class: 'page-underline' } }),
  Strike.configure({ HTMLAttributes: { class: 'page-strike' } }),
  Code.configure({ HTMLAttributes: { class: 'page-inline-code' } }),
  Link.configure({
    openOnClick: false,
    autolink: false,
    linkOnPaste: false,
    protocols: ['http', 'https', 'mailto'],
    HTMLAttributes: { class: 'page-anchor', target: null, rel: null },
  }),
];

/** The schema of a page – on the server too, where no editor runs. */
export const pageSchema = getSchema(PAGE_EXTENSIONS);
