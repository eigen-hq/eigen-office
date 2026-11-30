import { isOverInk } from '@slider/shared/page';
import type { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import { useSyncExternalStore } from 'react';
import { INK_WIDTH, parseInk, replaceStrokes, type InkEntry, type InkStroke } from './ink';
import { NOTHING_HELD, penState, setPen, type InkKey } from './pen';

/*
 * The drawings of a page and the changes to them by what the lasso holds – the palette's
 * („Löschen“, a colour) and the keyboard's (⌫). Each is one step back in the page's history.
 *
 * A drawing is known by a key its view holds while it is drawn (`useInkKey`): a node has no name
 * of its own in the page, its place moves as one types.
 */

/** Set on a transaction the ink tools make: a drawing they empty goes, nothing puts it back. */
export const INK_EDIT = 'page-ink-edit';
/** Set on a drawing moved along with its words just after: part of their step back (`PageSteps`). */
export const INK_FOLLOWS = 'page-ink-follows';

interface InkView {
  editor: Editor;
  getPos: () => number | undefined;
  element: () => HTMLElement | null;
}

const views = new Map<InkKey, InkView>();

/** A drawing's view, known by its key while it is drawn. */
export function registerInk(key: InkKey, view: InkView): () => void {
  views.set(key, view);
  return () => {
    if (views.get(key) === view) views.delete(key);
  };
}

/** A drawing as the page has it now: where it stands, its node, its element. */
export function inkOf(
  key: InkKey,
): { editor: Editor; pos: number; node: PMNode; element: HTMLElement | null } | null {
  const view = views.get(key);
  if (!view || view.editor.isDestroyed) return null;
  const pos = view.getPos();
  if (typeof pos !== 'number') return null;
  const node = view.editor.state.doc.nodeAt(pos);
  if (node?.type.name !== 'rawBlock' || node.attrs.raw !== 'ink') return null;
  return { editor: view.editor, pos, node, element: view.element() };
}

/** The key of the drawing an element of the page is (its view's element), if it is one. */
export const inkKeyOf = (element: Element | null): InkKey | null =>
  (element instanceof HTMLElement && element.dataset.inkKey) || null;

const textOf = (node: PMNode) => String(node.attrs.text ?? '');

/** A drawing's text written anew (or the drawing taken out) in `tr`, wherever it stands by now. */
export function setInkText(tr: Transaction, key: InkKey, change: (text: string) => string | null) {
  const ink = inkOf(key);
  if (!ink) return;
  const pos = tr.mapping.map(ink.pos);
  const node = tr.doc.nodeAt(pos);
  if (node?.type.name !== 'rawBlock') return;
  const next = change(textOf(node));
  if (next === null) tr.delete(pos, pos + node.nodeSize);
  else if (next !== textOf(node)) tr.setNodeMarkup(pos, undefined, { ...node.attrs, text: next });
}

/**
 * A drawing's strokes changed by their keys (what takes each one's place; none: wiped). Ink over
 * the text that is left without a stroke goes; a drawing with room of its own stays, empty.
 */
export function rewriteInk(
  tr: Transaction,
  key: InkKey,
  changes: ReadonlyMap<string, readonly InkStroke[]>,
) {
  setInkText(tr, key, (now) => {
    const ink = parseInk(now);
    const byIndex = new Map<number, readonly InkStroke[]>();
    ink.strokes.forEach((entry, index) => {
      const next = changes.get(entry.key);
      if (next) byIndex.set(index, next);
    });
    if (byIndex.size === 0) return now;
    const text = replaceStrokes(now, byIndex);
    return ink.height === 0 && parseInk(text).strokes.length === 0 ? null : text;
  });
}

/** The strokes the lasso holds, drawing by drawing, as the page has them now. */
export function heldStrokes(): { key: InkKey; entries: InkEntry[] }[] {
  const held = penState().held;
  if (held.size === 0) return [];
  return [...held].flatMap(([key, keys]) => {
    const ink = inkOf(key);
    if (!ink) return [];
    const entries = parseInk(textOf(ink.node)).strokes.filter((entry) => keys.has(entry.key));
    return entries.length > 0 ? [{ key, entries }] : [];
  });
}

/** What the lasso holds, deleted. */
export function deleteHeld(editor: Editor) {
  const held = heldStrokes();
  if (held.length === 0) return;
  const tr = editor.state.tr.setMeta(INK_EDIT, true);
  for (const { key, entries } of held)
    rewriteInk(tr, key, new Map(entries.map((entry) => [entry.key, []])));
  editor.view.dispatch(tr);
  setPen({ held: NOTHING_HELD });
}

/** Told when the page turns typable or not (Tiptap says so only as an update). */
export function watchEditable(editor: Editor, told: (editable: boolean) => void): () => void {
  let was = editor.isEditable;
  const check = () => {
    if (editor.isEditable === was) return;
    was = editor.isEditable;
    told(was);
  };
  editor.on('update', check);
  return () => {
    editor.off('update', check);
  };
}

/** Where the page-level block an element of the page draws starts (null: not one of its blocks). */
export function blockPosOf(editor: Editor, element: Element): number | null {
  if (!element.isConnected || element.parentElement !== editor.view.dom) return null;
  try {
    const pos = editor.view.posAtDOM(element, 0);
    const $pos = editor.state.doc.resolve(pos);
    return $pos.depth === 0 ? pos : $pos.before(1);
  } catch {
    return null;
  }
}

/** The drawings of a page drawn now, in the page's order. */
export function inksOf(editor: Editor): { key: InkKey; pos: number; node: PMNode }[] {
  const all: { key: InkKey; pos: number; node: PMNode }[] = [];
  for (const [key, view] of views) {
    if (view.editor !== editor) continue;
    const ink = inkOf(key);
    if (ink) all.push({ key, pos: ink.pos, node: ink.node });
  }
  return all.sort((one, other) => one.pos - other.pos);
}

/** The key of the drawing standing at `pos` – once its view is drawn. */
export function inkKeyAt(editor: Editor, pos: number): InkKey | null {
  for (const [key, view] of views) if (view.editor === editor && view.getPos() === pos) return key;
  return null;
}

// ── Ink over the text (```ink 0) ────────────────────────────────────────

/** Ink over the text: no room of its own, it lies over the block after it. */
export const isOverInkNode = (node: PMNode | null | undefined): node is PMNode =>
  !!node && node.type.name === 'rawBlock' && node.attrs.raw === 'ink' && isOverInk(textOf(node));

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
  wiped: ReadonlyMap<InkKey, ReadonlyMap<number, readonly InkStroke[]>>;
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
