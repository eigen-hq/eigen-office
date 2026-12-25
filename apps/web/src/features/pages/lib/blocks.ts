import type { Editor } from '@tiptap/core';
import type { Node as PMNode, ResolvedPos } from '@tiptap/pm/model';
import { NodeSelection, TextSelection, type Transaction } from '@tiptap/pm/state';
import {
  absolutePositionToRelativePosition,
  relativePositionToAbsolutePosition,
  ySyncPluginKey,
} from '@tiptap/y-tiptap';

/*
 * Blocks put into the page where one is: the slash menu's, the format bar's, a drawing's.
 */

/** What holds a page's blocks one under the other: the page, a column of a row side by side. */
const isBlockHolder = (node: PMNode) => node.type.name === 'doc' || node.type.name === 'column';

/**
 * The depth of the page-level block around `$pos` – one on the page itself or in a column (a row
 * of columns is not one: its columns' blocks are); 0 where `$pos` stands between blocks.
 */
export function blockDepth($pos: ResolvedPos): number {
  let depth = 0;
  for (let d = 1; d <= $pos.depth; d += 1) if (isBlockHolder($pos.node(d - 1))) depth = d;
  return depth;
}

/** The page-level block around `pos` (on the page or in a column): where it starts and ends. */
function topBlockAt(doc: PMNode, pos: number) {
  const $pos = doc.resolve(Math.min(pos, doc.content.size));
  const depth = blockDepth($pos);
  if (depth === 0 || $pos.node(depth).type.name === 'columns') {
    const node = $pos.nodeAfter ?? $pos.nodeBefore;
    if (!node) return null;
    const from = $pos.nodeAfter ? $pos.pos : $pos.pos - node.nodeSize;
    return { from, to: from + node.nodeSize, node };
  }
  return { from: $pos.before(depth), to: $pos.after(depth), node: $pos.node(depth) };
}

/** A line with nothing in it – the heading a new page begins with too (`emptyPage`). */
export const isEmptyLine = (node: PMNode) =>
  (node.type.name === 'paragraph' || node.type.name === 'heading') && node.content.size === 0;

/**
 * `node` at the page's top where the block at `pos` stands: in its place if that is an empty
 * line, else under it. The caret goes on in the line after (made if there is none) – or the block
 * is picked (`pick`).
 */
export function placeBlock(tr: Transaction, pos: number, node: PMNode, pick = false): Transaction {
  const block = topBlockAt(tr.doc, pos);
  let at: number;
  if (!block) {
    at = tr.doc.content.size;
    tr.insert(at, node);
  } else if (isEmptyLine(block.node)) {
    at = block.from;
    tr.replaceWith(block.from, block.to, node);
  } else {
    at = block.to;
    tr.insert(at, node);
  }
  const after = at + node.nodeSize;
  if (pick) return tr.setSelection(NodeSelection.create(tr.doc, at));
  if (!node.isTextblock) {
    const next = tr.doc.resolve(after).nodeAfter;
    if (!next?.isTextblock) tr.insert(after, tr.doc.type.schema.nodes.paragraph!.create());
    return tr.setSelection(TextSelection.create(tr.doc, after + 1));
  }
  return tr.setSelection(TextSelection.create(tr.doc, at + 1 + node.content.size));
}

/**
 * A place in the page kept through what changes meanwhile (others typing while a page or a
 * diagram is made) – held in the Yjs document, where the others' changes do not move it.
 */
export function keepPos(editor: Editor, pos: number): () => number {
  const sync = ySyncPluginKey.getState(editor.state);
  if (!sync?.binding) return () => Math.min(pos, editor.state.doc.content.size);
  const { doc, type, binding } = sync;
  const kept = absolutePositionToRelativePosition(pos, type, binding.mapping);
  return () =>
    relativePositionToAbsolutePosition(doc, type, kept, binding.mapping) ??
    Math.min(pos, editor.state.doc.content.size);
}
