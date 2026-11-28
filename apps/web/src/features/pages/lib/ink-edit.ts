import { $getNodeByKey, type LexicalEditor, type LexicalNode, type NodeKey } from 'lexical';
import { useSyncExternalStore } from 'react';
import { INK_WIDTH, parseInk, replaceStrokes, type InkEntry, type InkStroke } from './ink';
import { $isRawBlockNode, type RawBlockNode } from './nodes';
import { NOTHING_HELD, penState, setPen } from './pen';

/*
 * Changes to the drawings of a page by what the lasso holds – the palette's („Löschen“, a colour)
 * and the keyboard's (⌫). Each is one step back in the page's history.
 */

/** Tagged on an update the ink tools make: a drawing they empty goes, nothing puts it back. */
export const INK_EDIT_TAG = 'ink-edit';

/**
 * A drawing's strokes changed by their keys (what takes each one's place; none: wiped). Ink over
 * the text that is left without a stroke goes; a drawing with room of its own stays, empty.
 */
export function $rewriteInk(key: NodeKey, changes: ReadonlyMap<string, readonly InkStroke[]>) {
  const node = $getNodeByKey(key);
  if (!$isRawBlockNode(node)) return;
  const now = node.getText();
  const ink = parseInk(now);
  const byIndex = new Map<number, readonly InkStroke[]>();
  ink.strokes.forEach((entry, index) => {
    const next = changes.get(entry.key);
    if (next) byIndex.set(index, next);
  });
  if (byIndex.size === 0) return;
  const text = replaceStrokes(now, byIndex);
  if (ink.height === 0 && parseInk(text).strokes.length === 0) node.remove();
  else node.setText(text);
}

/** The strokes the lasso holds, drawing by drawing, as the page has them now. */
export function heldStrokes(editor: LexicalEditor): { key: NodeKey; entries: InkEntry[] }[] {
  const held = penState().held;
  if (held.size === 0) return [];
  return editor.getEditorState().read(() =>
    [...held].flatMap(([key, keys]) => {
      const node = $getNodeByKey(key);
      if (!$isRawBlockNode(node)) return [];
      const entries = parseInk(node.getText()).strokes.filter((entry) => keys.has(entry.key));
      return entries.length > 0 ? [{ key, entries }] : [];
    }),
  );
}

/** What the lasso holds, deleted. */
export function deleteHeld(editor: LexicalEditor) {
  const held = heldStrokes(editor);
  if (held.length === 0) return;
  editor.update(
    () => {
      for (const { key, entries } of held)
        $rewriteInk(key, new Map(entries.map((entry) => [entry.key, []])));
    },
    { tag: INK_EDIT_TAG },
  );
  setPen({ held: NOTHING_HELD });
}

// ── Ink over the text (```ink 0) ────────────────────────────────────────

/** Ink over the text: no room of its own, it lies over the block after it. */
export const $isOverInk = (node: LexicalNode | null | undefined): node is RawBlockNode =>
  $isRawBlockNode(node) && node.isOverInk();

/** The class the element of such ink has (`RawBlockNode.createDOM`). */
export const OVER_INK = 'page-ink-over';

/**
 * Where ink over the text starts on the screen (its y 0): the top of the block it lies on – the
 * next one that is not ink over the text – or its own place, last on the page.
 */
export function originOf(fence: Element): number {
  let next = fence.nextElementSibling;
  while (next?.classList.contains(OVER_INK)) next = next.nextElementSibling;
  return (next ?? fence).getBoundingClientRect().top;
}

/** The text column on the screen – 1000 units of ink wide – and how large the page is drawn. */
export function columnOf(root: HTMLElement) {
  const box = root.getBoundingClientRect();
  const scale = box.width / Math.max(root.offsetWidth, 1) || 1;
  const style = getComputedStyle(root);
  const left = parseFloat(style.paddingLeft) || 0;
  const right = parseFloat(style.paddingRight) || 0;
  const width = Math.max(root.clientWidth - left - right, 1) * scale;
  return { left: box.left + left * scale, width, scale, unit: INK_WIDTH / width };
}

// ── What a stroke being wiped or moved looks like meanwhile ──────────────

export interface InkPreview {
  /** Strokes being wiped: by drawing, by stroke index, what is left of each. */
  wiped: ReadonlyMap<NodeKey, ReadonlyMap<number, readonly InkStroke[]>>;
  /** What the lasso holds being moved, this far (units). */
  moved: readonly [number, number] | null;
}

const RESTING: InkPreview = { wiped: new Map(), moved: null };
let preview = RESTING;
const watchers = new Set<() => void>();

export function setInkPreview(next: Partial<InkPreview> | null) {
  preview = next ? { ...preview, ...next } : RESTING;
  for (const watcher of watchers) watcher();
}

const watch = (watcher: () => void) => {
  watchers.add(watcher);
  return () => watchers.delete(watcher);
};
/** One part of it (a drawing's own): told only when that part changes. */
export function useInkPreviewOf<T>(select: (now: InkPreview) => T): T {
  const now = () => select(preview);
  return useSyncExternalStore(watch, now, now);
}
