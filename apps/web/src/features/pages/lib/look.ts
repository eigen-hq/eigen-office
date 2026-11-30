import type { WriterAnchor } from '@slider/shared';
import type { Line } from '@slider/shared/page';
import type { Editor } from '@tiptap/core';
import type { PageLines } from './lines';

/*
 * Where one is on a page, in the file's terms – the line ids the server knows: the caret or the
 * words picked (what „hier“ means to the AI), the blocks in the window and under the pointer
 * (what one looked at while speaking). A block typed since the file was last written has no lines
 * yet: it is left out.
 */

/** The page-level block at `pos`: its index and where it starts. */
function blockAt(editor: Editor, pos: number) {
  const $pos = editor.state.doc.resolve(pos);
  if ($pos.depth === 0) return null;
  return { index: $pos.index(0), from: $pos.before(1) };
}

/** The page-level block an element of the page is (or is inside). */
function blockOf(editor: Editor, element: Element) {
  const root = editor.view.dom;
  let at: Element | null = element;
  while (at && at.parentElement !== root) at = at.parentElement;
  if (!at) return null;
  return Array.prototype.indexOf.call(root.children, at) >= 0
    ? (() => {
        try {
          return blockAt(editor, editor.view.posAtDOM(at, 0));
        } catch {
          return null;
        }
      })()
    : null;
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

/** The first line of the block under a point on screen, if it is the page's. */
export function lineAt(editor: Editor, lines: PageLines, x: number, y: number): string | null {
  const under = document.elementFromPoint(x, y);
  if (!under || !editor.view.dom.contains(under)) return null;
  const block = blockOf(editor, under);
  return block ? (lines.of(editor.state.doc)[block.index]?.[0]?.id ?? null) : null;
}

/** The lines of the blocks in the window, top to bottom. */
export function linesInView(editor: Editor, lines: PageLines): string[] {
  const all = lines.of(editor.state.doc);
  const ids: string[] = [];
  for (const element of editor.view.dom.children) {
    const rect = element.getBoundingClientRect();
    if (rect.height === 0 || rect.bottom < 0 || rect.top > window.innerHeight) continue;
    const block = blockOf(editor, element);
    if (!block) continue;
    for (const line of all[block.index] ?? []) if (line.text.trim()) ids.push(line.id);
  }
  return ids;
}

/** A line brought into the window (the AI was asked to go there). */
export function showLine(editor: Editor, lines: PageLines, lineId: string) {
  const index = lines
    .of(editor.state.doc)
    .findIndex((each) => each.some((line) => line.id === lineId));
  if (index < 0) return;
  let pos = 0;
  for (let at = 0; at < index; at++) pos += editor.state.doc.child(at).nodeSize;
  (editor.view.nodeDOM(pos) as HTMLElement | null)?.scrollIntoView({
    block: 'center',
    behavior: 'smooth',
  });
}
