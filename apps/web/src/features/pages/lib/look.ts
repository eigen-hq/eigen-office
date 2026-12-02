import type { WriterAnchor } from '@slider/shared';
import type { Line } from '@slider/shared/page';
import type { Editor } from '@tiptap/core';
import type { PageLines } from './lines';

/*
 * Where one is on a page, in the file's terms – the line ids the server knows: the caret or the
 * words picked (what „hier“ means to the AI). A block typed since the file was last written has no
 * lines yet: it is left out.
 */

/** The page-level block at `pos`: its index and where it starts. */
function blockAt(editor: Editor, pos: number) {
  const $pos = editor.state.doc.resolve(pos);
  if ($pos.depth === 0) return null;
  return { index: $pos.index(0), from: $pos.before(1) };
}

/** The line holding `text`, and where in it the text begins. */
function placeIn(lines: readonly Line[], text: string): { line: Line; base: number } | null {
  if (lines.length === 0) return null;
  if (text) {
    for (const line of lines) {
      const at = line.text.indexOf(text);
      if (at >= 0) return { line, base: at };
    }
  }
  return { line: lines[0]!, base: 0 };
}

/** The caret or the words picked, as a comment's place. */
export function anchorOf(editor: Editor, lines: PageLines): WriterAnchor | null {
  const { selection, doc } = editor.state;
  const block = blockAt(editor, selection.from);
  if (!block) return null;
  const $from = selection.$from;
  // The text of the caret's line in its block, as the file has it: found by what it says.
  const parent = $from.parent;
  const before = parent.textBetween(0, $from.parentOffset, undefined, '');
  const place = placeIn(lines.of(doc)[block.index] ?? [], parent.textContent);
  if (!place) return null;
  const { line, base } = place;
  const length = line.text.length;
  const quote = selection.empty
    ? ''
    : doc.textBetween(selection.from, selection.to, '\n').slice(0, 600);
  const start = Math.min(length, base + before.length);
  // Words picked past the line: those of this line from the caret on.
  const end = Math.min(length, start + quote.length);
  return { paragraphId: line.id, start, end, quote: line.text.slice(start, end) };
}
