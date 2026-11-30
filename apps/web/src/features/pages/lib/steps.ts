import { Extension } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state';
import { ySyncPluginKey, yUndoPluginKey } from '@tiptap/y-tiptap';
import { INK_FOLLOWS } from './ink-edit';

/*
 * The steps ⌘Z goes back by. Yjs' history takes every change within half a second of the one
 * before as one step – typed without a pause, a whole page would be one. As ProseMirror's own
 * history (and Lexical's before), a step also ends where the next change is elsewhere on the page,
 * and a new line or two lines joined are a step of their own: what one sees as one thing done.
 */

type Range = readonly [number, number];

/** A change made in this browser: not the others' (nor a step back, which Yjs makes as theirs). */
export const typedHere = (tr: Transaction) => {
  const sync = tr.getMeta(ySyncPluginKey) as { isChangeOrigin?: boolean } | undefined;
  return !sync?.isChangeOrigin;
};

const textblocks = (doc: PMNode) => {
  let count = 0;
  doc.descendants((node) => {
    if (node.isTextblock) count += 1;
    return !node.isTextblock;
  });
  return count;
};

/** Where `tr` changed its document (in the document after it), or null if nowhere. */
function changedIn(tr: Transaction): Range | null {
  let from = Infinity;
  let to = -Infinity;
  tr.mapping.maps.forEach((map, index) => {
    const after = tr.mapping.slice(index + 1);
    map.forEach((_oldStart, _oldEnd, newStart, newEnd) => {
      from = Math.min(from, after.map(newStart, -1));
      to = Math.max(to, after.map(newEnd, 1));
    });
  });
  return from <= to ? [from, to] : null;
}

const key = new PluginKey<Range | null>('page-steps');

const steps = new Plugin<Range | null>({
  key,
  state: {
    init: () => null,
    // The last change typed here, kept where it is as the page changes.
    apply(tr, last) {
      if (!tr.docChanged) return last;
      if (typedHere(tr)) return changedIn(tr) ?? last;
      if (!last) return null;
      const from = tr.mapping.mapResult(last[0], -1);
      const to = tr.mapping.mapResult(last[1], 1);
      return from.deleted && to.deleted ? null : [from.pos, to.pos];
    },
  },
  appendTransaction(transactions, before) {
    const typed = transactions.filter((tr) => tr.docChanged && typedHere(tr));
    if (typed.length === 0) return null;
    // A drawing moved along with its words belongs to their step.
    if (typed.every((tr) => tr.getMeta(INK_FOLLOWS))) return null;
    const last = key.getState(before);
    const first = typed[0]!;
    const here = changedIn(first);
    const elsewhere =
      !last ||
      !here ||
      here[0] > first.mapping.map(last[1], 1) ||
      here[1] < first.mapping.map(last[0], -1);
    const lines = textblocks(first.before) !== textblocks(first.doc);
    if (elsewhere || lines) yUndoPluginKey.getState(before)?.undoManager.stopCapturing();
    return null;
  },
});

/** The steps ⌘Z goes back by (`PageNodes`). */
export const PageSteps = Extension.create({
  name: 'pageSteps',
  addProseMirrorPlugins() {
    return [steps];
  },
});
