import { isBareWebUrl } from '@slider/shared/page';
import { getMarkRange } from '@tiptap/core';
import type { Node as PMNode, Schema } from '@tiptap/pm/model';
import { NodeSelection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { blockDepth } from './blocks';

/*
 * The three ways a web address stands on a page – Notion's „URL“, „Mention“, „Bookmark“:
 *
 * - `link`: words that lead there (`[Text](https://…)`, the `link` mark),
 * - `chip`: the site's icon and the page's title in the sentence (`webChip`, `<https://…>`),
 * - `card`: the page's card on a line of its own (`webCard`, `https://…` alone).
 *
 * All three are plain Markdown: elsewhere the file shows a link each time.
 */

export type WebLook = 'link' | 'chip' | 'card';

export interface WebTarget {
  look: WebLook;
  /** Where it starts; a link's words run to `to`. */
  from: number;
  to: number;
  url: string;
}

const WEB = /^https?:\/\//i;

/** What the selection is on: one picked chip or card, or the caret in a link's words. */
export function webTargetOf(state: EditorState): WebTarget | null {
  const { selection } = state;
  const { marks } = state.schema;
  if (selection instanceof NodeSelection) {
    const node = selection.node;
    const url = String(node.attrs.url ?? '');
    if (node.type.name === 'webChip')
      return { look: 'chip', from: selection.from, to: selection.to, url };
    if (node.type.name === 'webCard')
      return { look: 'card', from: selection.from, to: selection.to, url };
    return null;
  }
  if (!selection.empty) return null;
  const $at = selection.$from;
  const link = ($at.marks().find((mark) => mark.type === marks.link) ??
    $at.nodeAfter?.marks.find((mark) => mark.type === marks.link)) as
    { attrs: { href?: string } } | undefined;
  const href = String(link?.attrs.href ?? '');
  if (!link || !WEB.test(href)) return null;
  const range = getMarkRange($at, marks.link!, link.attrs);
  if (!range) return null;
  return { look: 'link', from: range.from, to: range.to, url: href };
}

const linkOf = (schema: Schema, url: string, title: string | null) =>
  schema.text(title ?? url, [schema.marks.link!.create({ href: url })]);

/** The page-level block around `pos` (a paragraph, a list …): where it starts and ends. */
function blockAround(doc: PMNode, pos: number) {
  const $pos = doc.resolve(pos);
  const depth = blockDepth($pos);
  if (depth === 0) return null;
  return {
    from: $pos.before(depth),
    to: $pos.after(depth),
    node: $pos.node(depth),
    parent: $pos.parent,
  };
}

/** What stands in a sentence (`from`–`to`) taken out, its card put under its block, picked. */
export function cardInstead(tr: Transaction, from: number, to: number, card: PMNode) {
  const block = blockAround(tr.doc, from);
  const { nodes } = tr.doc.type.schema;
  if (!block) return tr;
  const alone =
    block.node.type === nodes.paragraph &&
    block.parent === block.node &&
    block.node.content.size === to - from;
  if (alone) {
    tr.replaceWith(block.from, block.to, card);
    return tr.setSelection(NodeSelection.create(tr.doc, block.from));
  }
  tr.insert(block.to, card);
  tr.delete(from, to);
  const at = tr.mapping.map(block.to, -1);
  return tr.setSelection(NodeSelection.create(tr.doc, at));
}

/**
 * The address shown the other way; what is made is picked – a link with the caret at its end –
 * so the bar stays over it. `title`: the page's, for a link's words.
 */
export function setWebLook(
  state: EditorState,
  target: WebTarget,
  look: WebLook,
  title: string | null,
): Transaction | null {
  if (look === target.look) return null;
  const { url, from, to } = target;
  const tr = state.tr;
  const { nodes } = state.schema;
  if (target.look === 'chip') {
    if (look === 'card') return cardInstead(tr, from, to, nodes.webCard!.create({ url }));
    const link = linkOf(state.schema, url, title);
    tr.replaceWith(from, to, link);
    return tr.setSelection(TextSelection.create(tr.doc, from + link.nodeSize));
  }
  if (target.look === 'card') {
    if (look === 'chip') {
      tr.replaceWith(
        from,
        to,
        nodes.paragraph!.create(null, nodes.webChip!.create({ url, pointy: true })),
      );
      return tr.setSelection(NodeSelection.create(tr.doc, from + 1));
    }
    const link = linkOf(state.schema, url, title);
    tr.replaceWith(from, to, nodes.paragraph!.create(null, link));
    return tr.setSelection(TextSelection.create(tr.doc, from + 1 + link.nodeSize));
  }
  if (look === 'card') return cardInstead(tr, from, to, nodes.webCard!.create({ url }));
  tr.replaceWith(from, to, nodes.webChip!.create({ url, pointy: false }));
  return tr.setSelection(NodeSelection.create(tr.doc, from));
}

/** In code (a code block, or words formatted as code): an address there stays its letters. */
function inCode(state: EditorState): boolean {
  const { $from, $to, from, to } = state.selection;
  const { marks } = state.schema;
  if ($from.parent.type.spec.code || $to.parent.type.spec.code) return true;
  if (marks.code!.isInSet($from.marks())) return true;
  return from !== to && state.doc.rangeHasMark(from, to, marks.code!);
}

/**
 * A web address put in (⌘V of an address and nothing else): over picked words a link of them, on
 * an empty line its card (where it reads back as one), in a sentence its chip. `null`: not such
 * a paste – the editor's own (in code too).
 */
export function pasteWebAddress(state: EditorState, url: string): Transaction | null {
  const { selection } = state;
  if (!(selection instanceof TextSelection) || inCode(state)) return null;
  const tr = state.tr;
  const { nodes, marks } = state.schema;
  if (!selection.empty) {
    if (!state.doc.textBetween(selection.from, selection.to).trim()) return null;
    return tr
      .removeMark(selection.from, selection.to, marks.link)
      .addMark(selection.from, selection.to, marks.link!.create({ href: url }));
  }
  const block = blockAround(state.doc, selection.from);
  if (
    block &&
    block.node.type === nodes.paragraph &&
    block.node.content.size === 0 &&
    isBareWebUrl(url)
  ) {
    tr.replaceWith(block.from, block.to, nodes.webCard!.create({ url }));
    const after = block.from + 1;
    if (after >= tr.doc.content.size || !tr.doc.resolve(after).nodeAfter?.isTextblock) {
      tr.insert(after, nodes.paragraph!.create());
    }
    return tr.setSelection(TextSelection.near(tr.doc.resolve(after + 1)));
  }
  return tr.replaceSelectionWith(nodes.webChip!.create({ url, pointy: false }), false);
}
