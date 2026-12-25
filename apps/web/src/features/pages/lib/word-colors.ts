import type { Editor } from '@tiptap/core';
import type { Mark } from '@tiptap/pm/model';
import type { EditorState } from '@tiptap/pm/state';
import type { AccentColor } from '@slider/shared';
import type { InkColor } from './ink';

/** The colours a page offers, the pen's: for ink, words and what they stand on. */
export const PAGE_COLORS: AccentColor[] = ['red', 'blue', 'green', 'violet', 'yellow'];

/** Which colour of words: their own (`textColor`) or the one they stand on (`highlight`). */
export type WordColorMark = 'textColor' | 'highlight';

/**
 * That colour of what is selected, or of what is typed next – `text`: none; `null`: more than one.
 */
export function wordColorOf(
  { selection, storedMarks, doc }: EditorState,
  name: WordColorMark,
): InkColor | null {
  const colorIn = (marks: readonly Mark[]): InkColor =>
    marks.find((mark) => mark.type.name === name)?.attrs.color ?? 'text';
  if (selection.empty) return colorIn(storedMarks ?? selection.$from.marks());
  const colors = new Set<InkColor>();
  doc.nodesBetween(selection.from, selection.to, (node) => {
    if (node.isText) colors.add(colorIn(node.marks));
  });
  return colors.size > 1 ? null : ([...colors][0] ?? 'text');
}

/** Gives the words selected, else what is typed next, that colour; `text` takes it away. */
export function setWordColor(editor: Editor, name: WordColorMark, color: InkColor) {
  if (color === 'text') editor.commands.unsetMark(name);
  else editor.commands.setMark(name, { color });
}
