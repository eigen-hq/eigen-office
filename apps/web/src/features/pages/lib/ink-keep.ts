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
  COLLABORATION_TAG,
  COMMAND_PRIORITY_LOW,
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
import { moveStroke, parseInk, replaceStrokes } from './ink';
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
 * - Anything else that takes the ink's fence out (a selection deleted, cut, typed over): it is put
 *   back, before the block it lay on (or the next one still there) – in the same step back.
 * Undo, redo, the file read anew (someone else's change, the AI's) and the ink tools' own changes
 * are left as they are.
 */

/** Ink over the text, every stroke moved by (dx, dy) units. */
function moveInk(text: string, dx: number, dy: number): string {
  const moved = new Map(
    parseInk(text).strokes.map(({ stroke }, index) => [index, [moveStroke(stroke, dx, dy)]]),
  );
  return replaceStrokes(text, moved);
}

const LEFT_ALONE = [HISTORIC_TAG, COLLABORATION_TAG, INK_EDIT_TAG, 'page-load'];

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

/** The client rects of an element's text, in order (none for an empty one). */
function textRects(element: HTMLElement): DOMRectList {
  const range = element.ownerDocument.createRange();
  range.selectNodeContents(element);
  return range.getClientRects();
}

/**
 * Ink lying on `from` laid on `to`, which `from`'s words join at its end: each fence before `to`,
 * its strokes moved along with the words – from where they start now to the end of `to`'s last
 * line (measured as the page stands, before the join).
 */
function $carry(
  editor: LexicalEditor,
  fences: readonly RawBlockNode[],
  from: LexicalNode,
  to: LexicalNode,
) {
  const root = editor.getRootElement();
  const a = editor.getElementByKey(from.getKey());
  const b = editor.getElementByKey(to.getKey());
  let dx = 0;
  let dy = 0;
  if (root && a && b) {
    const { unit } = columnOf(root);
    const words = textRects(a)[0];
    const tail = [...textRects(b)].at(-1);
    const shift = words && tail ? [tail.right - words.left, tail.top - words.top] : [0, 0];
    dx = shift[0]! * unit;
    dy = (a.getBoundingClientRect().top - b.getBoundingClientRect().top + shift[1]!) * unit;
  }
  for (const fence of fences) {
    if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) fence.setText(moveInk(fence.getText(), dx, dy));
    to.insertBefore(fence);
  }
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
        // Only blocks of text join (as without the ink); a table or a list beyond: nothing, as before.
        if (!$isElementNode(into) || !$isElementNode(from) || $isListNode(from)) return true;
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
          for (const { text, after } of lost) {
            const fence = $createRawBlockNode(text, 'ink');
            const on = after
              .map((key) => $getNodeByKey(key))
              .find((node) => node?.getParent()?.is(root));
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
