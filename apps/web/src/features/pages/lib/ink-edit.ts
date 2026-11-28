import { $getNodeByKey, type LexicalEditor, type NodeKey } from 'lexical';
import { parseInk, replaceStrokes, type InkEntry, type InkStroke } from './ink';
import { $isRawBlockNode } from './nodes';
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
