import { $isListNode } from '@lexical/list';
import { mergeRegister } from '@lexical/utils';
import {
  $addUpdateTag,
  $createParagraphNode,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  $onUpdate,
  COLLABORATION_TAG,
  COMMAND_PRIORITY_LOW,
  CUT_TAG,
  DELETE_CHARACTER_COMMAND,
  HISTORIC_TAG,
  HISTORY_MERGE_TAG,
  INSERT_PARAGRAPH_COMMAND,
  type ElementNode,
  type LexicalEditor,
  type LexicalNode,
  type NodeKey,
  type RangeSelection,
} from 'lexical';
import {
  boundsOf,
  INK_WIDTH,
  moveStroke,
  PAGE_MARGIN,
  PAGE_WIDTH,
  parseInk,
  replaceStrokes,
} from './ink';
import { $isOverInk, columnOf, INK_EDIT_TAG } from './ink-edit';
import { $createRawBlockNode, RawBlockNode } from './nodes';
import { NOTHING_HELD, setPen } from './pen';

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
 * Undo, redo, the file read anew (someone else's change, the AI's) and the ink tools' own changes
 * are left as they are.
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

/** Cut (⌘X) takes the ink along, as Figma: on the clipboard with its words, ⌘V brings it back. */
const LEFT_ALONE = [HISTORIC_TAG, COLLABORATION_TAG, INK_EDIT_TAG, CUT_TAG, 'page-load'];

/** The caret is at the very start of the block (nothing before it inside). */
function atStart(selection: RangeSelection, block: ElementNode): boolean {
  if (selection.anchor.offset !== 0) return false;
  for (let at: LexicalNode = selection.anchor.getNode(); !at.is(block);) {
    if (at.getPreviousSibling()) return false;
    const parent = at.getParent();
    if (!parent) return false;
    at = parent;
  }
  return true;
}

/** The caret is at the very end of the block. */
function atEnd(selection: RangeSelection, block: ElementNode): boolean {
  const point = selection.anchor;
  const node = point.getNode();
  const size = $isElementNode(node) ? node.getChildrenSize() : node.getTextContentSize();
  if (point.offset !== size) return false;
  for (let at: LexicalNode = node; !at.is(block);) {
    if (at.getNextSibling()) return false;
    const parent = at.getParent();
    if (!parent) return false;
    at = parent;
  }
  return true;
}

/** Where the character at `offset` of an element's text is drawn (none past its end). */
function charRect(element: HTMLElement, offset: number): DOMRect | null {
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let left = offset;
  for (let text = walker.nextNode() as Text | null; text; text = walker.nextNode() as Text | null) {
    if (left < text.data.length) {
      const range = element.ownerDocument.createRange();
      range.setStart(text, left);
      range.setEnd(text, left + 1);
      return range.getClientRects()[0] ?? range.getBoundingClientRect();
    }
    left -= text.data.length;
  }
  return null;
}

/**
 * Ink lying on `from` laid on `to`, which `from`'s words join at its end: each fence before `to`,
 * its strokes moved along with the words – measured once the join is drawn, from where the first
 * of them stood to where it stands now (at the end of `to`'s last line, or on the line below when
 * it does not fit there). Strokes on the first line go along; those further down only up or down.
 * In the same step back.
 */
function $carry(
  editor: LexicalEditor,
  fences: readonly RawBlockNode[],
  from: LexicalNode,
  to: LexicalNode,
) {
  const root = editor.getRootElement();
  const a = editor.getElementByKey(from.getKey());
  const toKey = to.getKey();
  for (const fence of fences) to.insertBefore(fence);
  if (!root || !a) return;
  const was = a.getBoundingClientRect().top;
  const words = charRect(a, 0);
  const offset = to.getTextContentSize();
  const keys = fences.map((fence) => fence.getKey());
  $onUpdate(() => {
    const b = editor.getElementByKey(toKey);
    if (!b) return;
    const { unit } = columnOf(root);
    const now = words ? charRect(b, offset) : null;
    const dx = words && now ? (now.left - words.left) * unit : 0;
    const dy =
      (was - b.getBoundingClientRect().top + (words && now ? now.top - words.top : 0)) * unit;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
    const firstLine = words ? (words.bottom - was) * unit : 0;
    editor.update(
      () => {
        for (const key of keys) {
          const fence = $getNodeByKey(key);
          if ($isOverInk(fence)) fence.setText(moveInk(fence.getText(), dx, dy, firstLine));
        }
      },
      { tag: [HISTORY_MERGE_TAG, INK_EDIT_TAG] },
    );
  });
}

/** The top-level block of a collapsed caret. */
function caretBlock(): { selection: RangeSelection; block: ElementNode } | null {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || !selection.isCollapsed()) return null;
  const block = selection.anchor.getNode().getTopLevelElement();
  return $isElementNode(block) ? { selection, block } : null;
}

export function registerInkKeeper(editor: LexicalEditor): () => void {
  return mergeRegister(
    // Enter at the start of the block ink lies on: the empty line above the ink.
    editor.registerCommand(
      INSERT_PARAGRAPH_COMMAND,
      () => {
        const at = caretBlock();
        if (!at || $isListNode(at.block) || at.block.isEmpty() || !atStart(at.selection, at.block))
          return false;
        let first = at.block.getPreviousSibling();
        if (!$isOverInk(first)) return false;
        while ($isOverInk(first.getPreviousSibling())) first = first.getPreviousSibling()!;
        first.insertBefore($createParagraphNode());
        $addUpdateTag(INK_EDIT_TAG);
        return true;
      },
      COMMAND_PRIORITY_LOW,
    ),
    // ⌫ / Entf next to ink: the blocks on both sides joined, the ink kept where it is.
    editor.registerCommand(
      DELETE_CHARACTER_COMMAND,
      (backward) => {
        const at = caretBlock();
        if (!at) return false;
        const { selection, block } = at;
        const fences: RawBlockNode[] = [];
        let into: LexicalNode | null;
        let from: LexicalNode | null;
        if (backward) {
          if (!atStart(selection, block)) return false;
          let before = block.getPreviousSibling();
          while ($isOverInk(before)) {
            fences.unshift(before);
            before = before.getPreviousSibling();
          }
          into = before;
          from = block;
        } else {
          if (!atEnd(selection, block)) return false;
          let after = block.getNextSibling();
          while ($isOverInk(after)) {
            fences.push(after);
            after = after.getNextSibling();
          }
          into = block;
          from = after;
        }
        if (fences.length === 0) return false;
        // Only blocks of text join past the ink; anything else is Lexical's (a list item outdented, a
        // heading at the top made text) – it stops at the ink (`isIsolated`), the ink stays.
        if (!$isElementNode(into) || !$isElementNode(from) || $isListNode(from)) return false;
        $addUpdateTag(INK_EDIT_TAG);
        // An empty line above the words goes: they move up, their ink with them.
        if (into.isEmpty() && !$isListNode(into)) {
          into.remove();
          if (!backward) from.selectStart();
          return true;
        }
        $carry(editor, fences, from, into);
        selection.deleteCharacter(backward);
        return true;
      },
      COMMAND_PRIORITY_LOW,
    ),
    // Ink taken out by typing: put back.
    editor.registerMutationListener(
      RawBlockNode,
      (mutations, { prevEditorState, updateTags }) => {
        if (LEFT_ALONE.some((tag) => updateTags.has(tag))) return;
        const lost: { text: string; after: NodeKey[] }[] = [];
        prevEditorState.read(
          () => {
            for (const [key, mutation] of mutations) {
              if (mutation !== 'destroyed') continue;
              const node = $getNodeByKey(key);
              if (!$isOverInk(node) || !$isElementNode(node.getParent())) continue;
              const after = node
                .getNextSiblings()
                .filter((each) => !$isOverInk(each))
                .map((each) => each.getKey());
              lost.push({ text: node.getText(), after });
            }
          },
          { editor },
        );
        if (lost.length === 0) return;
        editor.update(() => {
          $addUpdateTag(HISTORY_MERGE_TAG);
          $addUpdateTag(INK_EDIT_TAG);
          const root = $getRoot();
          // Its block gone with the words typed over: on the block the caret is in – where the words
          // left of the selection and after it stand now.
          const selection = $getSelection();
          const caret = $isRangeSelection(selection)
            ? selection.anchor.getNode().getTopLevelElement()
            : null;
          for (const { text, after } of lost) {
            const fence = $createRawBlockNode(text, 'ink');
            const own = after[0] ? $getNodeByKey(after[0]) : null;
            const on = own?.getParent()?.is(root)
              ? own
              : (caret ??
                after.map((key) => $getNodeByKey(key)).find((node) => node?.getParent()?.is(root)));
            if (on) {
              on.insertBefore(fence);
              continue;
            }
            // Nothing after it is left: on the last block (ink is never last on the page).
            const last = root.getLastChild();
            if (last) last.insertBefore(fence);
            else root.append(fence, $createParagraphNode());
          }
        });
      },
      { skipInitialization: true },
    ),
    // The file read anew: its nodes are new, the lasso holds nothing of them.
    editor.registerUpdateListener(({ tags }) => {
      if (tags.has('page-load')) setPen({ held: NOTHING_HELD });
    }),
  );
}
