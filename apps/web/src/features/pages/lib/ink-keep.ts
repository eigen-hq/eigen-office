import { Extension, type Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import {
  NodeSelection,
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
  type Transaction,
} from '@tiptap/pm/state';
import { canJoin } from '@tiptap/pm/transform';
import { ySyncPluginKey } from '@tiptap/y-tiptap';
import {
  boundsOf,
  INK_WIDTH,
  moveStroke,
  PAGE_MARGIN,
  PAGE_WIDTH,
  parseInk,
  replaceStrokes,
} from './ink';
import { blockDepth } from './blocks';
import { columnOf, INK_EDIT, INK_FOLLOWS, isOverInkNode } from './ink-edit';

/*
 * Typing never takes ink over the text (```ink 0) away from its words, and never deletes it:
 * - Enter at the start of the block it lies on: the new line goes above the ink, the words and
 *   their ink move down together.
 * - ⌫ at the start of that block (or Entf at the end of the one before): an empty line before it
 *   goes, the words and their ink move up together; a line with words joins it past the ink, the
 *   ink going along with the words to the end of that line – on the joined block now.
 * - Anything else that takes the ink's fence out (a selection deleted or typed over): it is put
 *   back, before the block it lay on (or the next one still there) – in the same step back. Cut
 *   takes it along (the clipboard has it, ⌘V brings it).
 * Undo, redo, the others' changes and the ink tools' own are left as they are.
 */

/** The sheet's margin beside the text column, in units. */
const MARGIN = (PAGE_MARGIN / (PAGE_WIDTH - 2 * PAGE_MARGIN)) * INK_WIDTH;

/**
 * Ink over the text moved with its words: by `dy` units, and the strokes on the first line (above
 * `firstLine`) by `dx` as well – moved no further than the sheet's edge (its margins included); a
 * stroke already out there stays where it is.
 */
export function moveInk(text: string, dx: number, dy: number, firstLine: number): string {
  const moved = new Map(
    parseInk(text).strokes.map(({ stroke }, index) => {
      const box = boundsOf([stroke]);
      let x = box && (box[1] + box[3]) / 2 < firstLine ? dx : 0;
      if (box && x < 0) x = Math.max(x, Math.min(0, -MARGIN - box[0]));
      if (box && x > 0) x = Math.min(x, Math.max(0, INK_WIDTH + MARGIN - box[2]));
      return [index, [moveStroke(stroke, x, dy)]];
    }),
  );
  return replaceStrokes(text, moved);
}

const LISTS = new Set(['bulletList', 'orderedList', 'taskList']);
const isList = (node: PMNode | null | undefined) => !!node && LISTS.has(node.type.name);
const textOf = (node: PMNode) => String(node.attrs.text ?? '');

/** The page-level block of a collapsed caret, and whether the caret is at its very start / end. */
function caretBlock(editor: Editor) {
  const { selection } = editor.state;
  if (!(selection instanceof TextSelection) || !selection.empty) return null;
  const $at = selection.$from;
  // On the page or in a column (where no ink over the text lies: nothing to keep there).
  const depth = blockDepth($at);
  if (depth < 1) return null;
  const from = $at.before(depth);
  const block = $at.node(depth);
  return {
    from,
    to: from + block.nodeSize,
    block,
    // Inside the block: its content starts one after where the block does.
    atStart: $at.pos === from + 1 + TextSelection.atStart(block).from,
    atEnd: $at.pos === from + 1 + TextSelection.atEnd(block).from,
  };
}

/** The fences of ink over the text standing right before `pos` (page level), first to last. */
function fencesBefore(doc: PMNode, pos: number): { from: number; to: number; nodes: PMNode[] } {
  const fences: PMNode[] = [];
  let at = pos;
  for (
    let before = doc.resolve(at).nodeBefore;
    isOverInkNode(before);
    before = doc.resolve(at).nodeBefore
  ) {
    fences.unshift(before);
    at -= before.nodeSize;
  }
  return { from: at, to: pos, nodes: fences };
}

/** Enter at the start of the block ink lies on: the empty line above the ink. */
function enterAboveInk(editor: Editor): boolean {
  const at = caretBlock(editor);
  if (!at?.atStart || isList(at.block) || at.block.content.size === 0) return false;
  const fences = fencesBefore(editor.state.doc, at.from);
  if (fences.nodes.length === 0) return false;
  editor.view.dispatch(
    editor.state.tr
      .setMeta(INK_EDIT, true)
      .insert(fences.from, editor.schema.nodes.paragraph!.create())
      .scrollIntoView(),
  );
  return true;
}

/**
 * ⌫ / Entf next to ink: the blocks on both sides joined, the ink kept where it is – moved with the
 * words that join the line before, measured once the join is drawn.
 */
function joinPastInk(editor: Editor, backward: boolean): boolean {
  const at = caretBlock(editor);
  if (!at) return false;
  const { doc } = editor.state;
  let fences: { from: number; to: number; nodes: PMNode[] };
  let into: { from: number; node: PMNode } | null;
  let from: { from: number; node: PMNode } | null;
  if (backward) {
    if (!at.atStart) return false;
    fences = fencesBefore(doc, at.from);
    if (fences.nodes.length === 0) return false;
    const before = doc.resolve(fences.from).nodeBefore;
    into = before ? { from: fences.from - before.nodeSize, node: before } : null;
    from = { from: at.from, node: at.block };
  } else {
    if (!at.atEnd) return false;
    let end = at.to;
    const found: PMNode[] = [];
    for (let after = doc.nodeAt(end); isOverInkNode(after); after = doc.nodeAt(end)) {
      found.push(after);
      end += after.nodeSize;
    }
    if (found.length === 0) return false;
    fences = { from: at.to, to: end, nodes: found };
    into = { from: at.from, node: at.block };
    const after = doc.nodeAt(end);
    from = after ? { from: end, node: after } : null;
  }
  // The words of a list item stop at the ink: the item is taken out of its list, the ink stays.
  if (backward && isList(from?.node)) {
    return (
      editor.commands.liftListItem('listItem') || editor.commands.liftListItem('taskItem') || true
    );
  }
  // Nothing on the other side, or blocks that do not join (a list, a table, a picture): the ink
  // stops the key – it never deletes the ink, nor picks it.
  if (!into || !from || !into.node.isTextblock || !from.node.isTextblock) {
    if (backward && !into && from?.node.type.name === 'heading')
      return editor.commands.setParagraph();
    return true;
  }
  const tr = editor.state.tr.setMeta(INK_EDIT, true);
  // An empty line above the words goes: they move up, their ink with them.
  if (into.node.type.name === 'paragraph' && into.node.content.size === 0) {
    tr.delete(into.from, into.from + into.node.nodeSize);
    if (!backward) tr.setSelection(TextSelection.create(tr.doc, tr.mapping.map(from.from) + 1));
    editor.view.dispatch(tr.scrollIntoView());
    return true;
  }
  // The fences go before the line the words join, then the two lines are one.
  const view = editor.view;
  const fromElement = view.nodeDOM(from.from) as HTMLElement | null;
  const was = fromElement?.getBoundingClientRect().top ?? 0;
  const words = from.node.content.size > 0 ? view.coordsAtPos(from.from + 1, 1) : null;
  const slice = doc.slice(fences.from, fences.to);
  tr.delete(fences.from, fences.to);
  tr.insert(into.from, slice.content);
  const boundary = tr.mapping.map(from.from, -1);
  if (!canJoin(tr.doc, boundary)) return true;
  tr.join(boundary);
  const joinAt = boundary - 1;
  tr.setSelection(TextSelection.create(tr.doc, joinAt));
  const fenceFrom = into.from;
  const count = fences.nodes.length;
  view.dispatch(tr.scrollIntoView());
  if (!fromElement || !words) return true;
  // Measured at once: the joined line is drawn as the change is dispatched.
  const now = editor.state.doc;
  const root = view.dom as HTMLElement;
  let end = fenceFrom;
  const kept: number[] = [];
  for (let index = 0; index < count; index++) {
    const node = now.nodeAt(end);
    if (!isOverInkNode(node)) return true;
    kept.push(end);
    end += node.nodeSize;
  }
  const joined = view.nodeDOM(end) as HTMLElement | null;
  if (!joined || joinAt > now.content.size) return true;
  const { unit } = columnOf(root);
  const after = view.coordsAtPos(joinAt, 1);
  const dx = (after.left - words.left) * unit;
  const dy = (was - joined.getBoundingClientRect().top + (after.top - words.top)) * unit;
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return true;
  const firstLine = (words.bottom - was) * unit;
  // Merged into the same step back (Yjs' history takes changes this close together as one).
  const move = editor.state.tr.setMeta(INK_EDIT, true).setMeta(INK_FOLLOWS, true);
  for (const pos of kept) {
    const node = move.doc.nodeAt(pos)!;
    move.setNodeMarkup(pos, undefined, {
      ...node.attrs,
      text: moveInk(textOf(node), dx, dy, firstLine),
    });
  }
  view.dispatch(move);
  return true;
}

/** Ink over the text on the page, by its text: how many of each. */
function fencesIn(doc: PMNode): Map<string, number> {
  const all = new Map<string, number>();
  doc.forEach((node) => {
    if (isOverInkNode(node)) all.set(textOf(node), (all.get(textOf(node)) ?? 0) + 1);
  });
  return all;
}

/** A change typed here that may take ink away: not the others', not undo, not the ink tools', not cut. */
function mayLoseInk(tr: Transaction): boolean {
  if (!tr.docChanged || tr.getMeta(INK_EDIT) || tr.getMeta('uiEvent') === 'cut') return false;
  const sync = tr.getMeta(ySyncPluginKey) as { isChangeOrigin?: boolean } | undefined;
  return !sync?.isChangeOrigin;
}

/** Ink taken out by typing: put back, before the block it lay on – or the caret's, or the last. */
const putBack = new Plugin({
  key: new PluginKey('page-ink-keep'),
  appendTransaction(transactions, before, after) {
    const typed = transactions.filter(mayLoseInk);
    if (typed.length === 0) return null;
    const now = fencesIn(after.doc);
    const lost: { text: string; next: number }[] = [];
    before.doc.forEach((node, offset) => {
      if (!isOverInkNode(node)) return;
      const text = textOf(node);
      const left = now.get(text) ?? 0;
      if (left > 0) {
        now.set(text, left - 1);
        return;
      }
      // The block it lay on: the next one that is not ink over the text.
      let next = offset + node.nodeSize;
      for (let at = before.doc.nodeAt(next); isOverInkNode(at); at = before.doc.nodeAt(next))
        next += at.nodeSize;
      lost.push({ text, next });
    });
    if (lost.length === 0) return null;
    // The mapping of only the changes typed here (the others' are not between).
    const tr = after.tr.setMeta(INK_EDIT, true);
    const mapped = (pos: number) => {
      let at = pos;
      for (const each of transactions) {
        const result = each.mapping.mapResult(at, 1);
        if (result.deleted) return null;
        at = result.pos;
      }
      return at;
    };
    const caret = after.selection.$from.depth > 0 ? after.selection.$from.before(1) : null;
    for (const { text, next } of lost.reverse()) {
      const kept = next < before.doc.content.size ? mapped(next) : null;
      let at = kept ?? caret;
      if (at !== null) {
        const $at = tr.doc.resolve(tr.mapping.map(at));
        at = $at.depth === 0 ? $at.pos : $at.before(1);
      } else {
        // Nothing after it is left: before the last block (ink is never last on the page).
        const last = tr.doc.lastChild;
        at = last ? tr.doc.content.size - last.nodeSize : 0;
      }
      tr.insert(at, tr.doc.type.schema.nodes.rawBlock!.create({ text, raw: 'ink' }));
    }
    return tr;
  },
});

/**
 * Ink over the text is no stop for the caret: the arrows (and whatever else would pick it) go past
 * it to the text beyond, as if it were not there – it is picked only with the lasso.
 */
const passOver = new Plugin({
  key: new PluginKey('page-ink-pass'),
  appendTransaction(transactions, before, after) {
    const { selection } = after;
    if (!(selection instanceof NodeSelection) || !isOverInkNode(selection.node)) return null;
    if (transactions.some((tr) => tr.getMeta(INK_EDIT))) return null;
    const back = selection.from < before.selection.from;
    const $from = after.doc.resolve(back ? selection.from : selection.to);
    const target =
      Selection.findFrom($from, back ? -1 : 1, true) ??
      Selection.findFrom(
        after.doc.resolve(back ? selection.to : selection.from),
        back ? 1 : -1,
        true,
      );
    return target ? after.tr.setSelection(target) : null;
  },
});

/** The page's ink kept on its words while one types (`PageNodes`). */
export const InkKeeper = Extension.create({
  name: 'pageInkKeeper',
  priority: 200,
  addKeyboardShortcuts() {
    return {
      Enter: () => enterAboveInk(this.editor),
      Backspace: () => joinPastInk(this.editor, true),
      Delete: () => joinPastInk(this.editor, false),
    };
  },
  addProseMirrorPlugins() {
    return [putBack, passOver];
  },
});
