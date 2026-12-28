import type { Editor } from '@tiptap/core';
import type { Node as PMNode, Schema } from '@tiptap/pm/model';
import { NodeSelection, Selection, type Transaction } from '@tiptap/pm/state';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { isOverInkNode } from '../lib/ink-edit';
import { PAGE_MARGIN } from '../lib/ink';
import { Button } from '@/components/ui/button';
import { useMediaQuery } from '@/hooks/use-media-query';
import { NARROW_QUERY } from '@/lib/narrow-query';
import { scrollerOf } from '@/lib/press';
import { DotsSixVerticalIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/*
 * The grip beside a block while one writes („Schreiben“), as Notion's ⋮⋮: it stands left of the
 * block the mouse is over (in the sheet's margin, or in the gap before a column – the text never
 * moves for it). Dragged, the block goes where the line shows: between two blocks (on the page or
 * in a column), or – a line upright at a block's side – beside it: a row of columns made of the
 * two, or a column more in the row. A column left empty goes, a row left with one column is blocks
 * one under the other again. The ink over a block's text (```ink 0, lying over the block after it)
 * goes along; such a block is not put into a column (the ink would lie over the whole row). Clicked,
 * the block is picked whole (⌫ deletes it, ⌘C copies it). One step: ⌘Z puts it back. Nothing is
 * sent by hovering.
 *
 * A finger does not hover (the user, 2026-12-26): there the grip stands by the block the caret is in
 * (or that is picked). On a phone at the right, under the thumb – the page has no room left of its
 * text – and blocks go only above and below each other: side by side they have no room there.
 */

/** A block a grip may stand by, or a row of columns (a place to drop between, no grip of its own). */
interface Spot {
  /** Where the ink over it begins (or the block, without ink). */
  from: number;
  /** Where the block itself begins. */
  at: number;
  to: number;
  node: PMNode;
  element: HTMLElement;
  /** The column it stands in (where it begins), null on the page. */
  column: number | null;
}

interface Line {
  left: number;
  top: number;
  /** A line across (between blocks) or upright (beside a block). */
  width?: number;
  height?: number;
}

/** Where a dragged block goes. */
type Drop = { line: Line } & (
  | { kind: 'between'; pos: number }
  | { kind: 'beside'; at: number; side: 'left' | 'right' }
  | { kind: 'column'; pos: number }
);

/** A drag begins this many pixels from where the grip was pressed; less is a click. */
const DRAG_SLOP = 4;
/** Near the scroll box's edge by this much, a drag scrolls it. */
const EDGE = 48;
/** At most this many columns side by side. */
const MAX_COLUMNS = 4;
/** How far into a block (px on screen) a drop still lands left beside it. */
const SIDE_IN = 40;
/**
 * The grip's width and its gap to the block: both within the 24px the page's scroll box keeps left
 * of the sheet (`CloudPage`), or its hover box is cut there.
 */
const GRIP = 24;
const GRIP_GAP = 2;

/** The page's blocks, its rows of columns and their columns' blocks, top to bottom. */
function spotsOf(editor: Editor): Spot[] {
  const { view } = editor;
  const out: Spot[] = [];
  const walk = (parent: PMNode, start: number, column: number | null) => {
    let inkFrom: number | null = null;
    parent.forEach((node, offset) => {
      const at = start + offset;
      const to = at + node.nodeSize;
      if (overInk(node)) {
        inkFrom ??= at;
        return;
      }
      const element = view.nodeDOM(at);
      if (element instanceof HTMLElement) {
        out.push({ from: inkFrom ?? at, at, to, node, element, column });
        if (node.type.name === 'columns') {
          node.forEach((col, colOffset) => walk(col, at + 1 + colOffset + 1, at + 1 + colOffset));
        }
      }
      inkFrom = null;
    });
  };
  walk(editor.state.doc, 0, null);
  return out;
}

/** Ink over the text (a plain boolean: `isOverInkNode` narrows its node). */
const overInk = (node: PMNode): boolean => isOverInkNode(node);

const isRow = (spot: Spot) => spot.node.type.name === 'columns';

/** Among `spots` (one holder's, top to bottom), the one at height `y` – or the last. */
const atHeight = (spots: Spot[], y: number) =>
  spots.find((spot) => spot.element.getBoundingClientRect().bottom > y) ?? spots.at(-1);

/** The block (not a row) under a point: on the page, or in the column of a row under it. */
function blockAt(spots: Spot[], x: number, y: number): Spot | undefined {
  const top = atHeight(
    spots.filter((spot) => spot.column === null),
    y,
  );
  if (!top || !isRow(top)) return top;
  const column = columnAt(top, x, y);
  return column === null
    ? undefined
    : atHeight(
        spots.filter((spot) => spot.column === column),
        y,
      );
}

/** The column of a row nearest to `x` (where it begins) – one under the other (a phone), to `y`. */
function columnAt(row: Spot, x: number, y: number): number | null {
  let best: number | null = null;
  let distance = Infinity;
  let below = Infinity;
  row.node.forEach((_col, offset) => {
    const pos = row.at + 1 + offset;
    const element = rowColumnElement(row, offset);
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const d = x < rect.left ? rect.left - x : x > rect.right ? x - rect.right : 0;
    const dy = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0;
    if (d < distance || (d === distance && dy < below)) {
      distance = d;
      below = dy;
      best = pos;
    }
  });
  return best;
}

/** A row's column's element, by its offset in the row. */
function rowColumnElement(row: Spot, offset: number): HTMLElement | null {
  const { index } = row.node.childAfter(offset);
  return (row.element.children[index] as HTMLElement | undefined) ?? null;
}

/** The block's content as a column. */
const columnOf = (schema: Schema, content: PMNode | PMNode['content']) =>
  schema.nodes.column!.create(null, content);

/**
 * The block moved where it was dropped, in one step: put in first (so where it goes is not lost to
 * what is taken out), then taken out of where it was – its column too if it was alone there, the
 * row too if one column is left.
 */
function moveTr(editor: Editor, block: Spot, drop: Drop): Transaction | null {
  const { state } = editor;
  const { schema } = state;
  const tr = state.tr;
  const content = state.doc.slice(block.from, block.to).content;
  if (drop.kind === 'between') {
    tr.insert(drop.pos, content);
  } else if (drop.kind === 'column') {
    tr.insert(drop.pos, columnOf(schema, content));
  } else {
    const target = state.doc.nodeAt(drop.at);
    if (!target) return null;
    const mine = columnOf(schema, content);
    const theirs = columnOf(schema, target);
    tr.replaceWith(
      drop.at,
      drop.at + target.nodeSize,
      schema.nodes.columns!.create(null, drop.side === 'left' ? [mine, theirs] : [theirs, mine]),
    );
  }
  // Taken out where it was.
  const from = tr.mapping.map(block.from, 1);
  const to = tr.mapping.map(block.to, -1);
  const $from = tr.doc.resolve(from);
  const column = $from.parent;
  if (column.type.name === 'column' && column.content.size === to - from) {
    const row = $from.node(-1);
    const rowFrom = $from.before(-1);
    if (row.childCount <= 2) {
      // One column left: its blocks, one under the other, where the row was.
      const other = row.child($from.index(-1) === 0 ? 1 : 0);
      tr.replaceWith(rowFrom, rowFrom + row.nodeSize, other.content);
    } else tr.delete($from.before(), $from.after());
  } else tr.delete(from, to);
  // Picked where it went (found by its node: the same one, put in as it was).
  let picked: number | null = null;
  tr.doc.descendants((node, pos) => {
    if (picked !== null) return false;
    if (node === block.node) picked = pos;
    return true;
  });
  if (picked !== null) tr.setSelection(NodeSelection.create(tr.doc, picked));
  return tr.scrollIntoView();
}

export function BlockHandle({ editor, sheet }: { editor: Editor; sheet: HTMLElement | null }) {
  const [grip, setGrip] = useState<{
    block: Spot;
    top: number;
    left: number;
    scale: number;
  } | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const dragging = useRef(false);
  /** Breaks the drag off, while the grip is held. */
  const breakOff = useRef<(() => void) | null>(null);
  const touch = useMediaQuery('(pointer: coarse)');
  const phone = useMediaQuery(NARROW_QUERY);
  // Bumped as a drag ends: a finger's grip stands by its block again.
  const [ended, setEnded] = useState(0);

  // The sheet's own pixels of a point on the screen (the sheet is drawn scaled).
  const scaleNow = () => sheet!.getBoundingClientRect().width / sheet!.offsetWidth || 1;
  const local = (clientX: number, clientY: number) => {
    const box = sheet!.getBoundingClientRect();
    const scale = scaleNow();
    return { x: (clientX - box.left) / scale, y: (clientY - box.top) / scale };
  };
  const localRect = (rect: DOMRect) => {
    const a = local(rect.left, rect.top);
    const b = local(rect.right, rect.bottom);
    return { left: a.x, top: a.y, right: b.x, bottom: b.y, width: b.x - a.x, height: b.y - a.y };
  };

  /** Where a block's grip stands: by its first line, not by the block's middle. */
  const gripAt = (block: Spot) => {
    const first = block.node.isAtom
      ? null
      : Selection.findFrom(editor.state.doc.resolve(block.at + 1), 1, true);
    const rect = block.element.getBoundingClientRect();
    let middle = rect.top + Math.min(rect.height, 28) / 2;
    if (first && first.from < block.to) {
      const coords = editor.view.coordsAtPos(first.from);
      middle = (coords.top + coords.bottom) / 2;
    }
    const at = local(rect.left, middle);
    return { block, top: at.y, left: at.x, scale: scaleNow() };
  };

  // By touch it follows the caret – and the sheet, which gets wider as the phone is turned.
  useEffect(() => {
    if (!sheet || !touch) return;
    const follow = () => {
      if (dragging.current) return;
      const spots = spotsOf(editor);
      const { from } = editor.state.selection;
      const block = spots.findLast((spot) => !isRow(spot) && spot.at <= from && from < spot.to);
      // The only one has nowhere to go.
      setGrip(block && spots.length > 1 ? gripAt(block) : null);
    };
    const observer = new ResizeObserver(follow);
    observer.observe(sheet);
    // Zoomed with two fingers only the box around it changes its size.
    if (sheet.parentElement) observer.observe(sheet.parentElement);
    editor.on('transaction', follow);
    return () => {
      observer.disconnect();
      editor.off('transaction', follow);
    };
    // `gripAt` reads the sheet as it is now.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, sheet, touch, ended]);

  // The grip follows the mouse over the sheet; typing hides it until the mouse moves again.
  useEffect(() => {
    if (!sheet) return;
    const onMove = (event: PointerEvent) => {
      if (dragging.current || event.pointerType === 'touch') return;
      if (event.target instanceof Element && event.target.closest('.page-grip')) return;
      const spots = spotsOf(editor);
      const block = blockAt(spots, event.clientX, event.clientY);
      if (!block || isRow(block)) return setGrip(null);
      setGrip((now) =>
        now?.block.node === block.node && now.block.at === block.at ? now : gripAt(block),
      );
    };
    const onLeave = (event: PointerEvent) => {
      if (dragging.current || event.pointerType === 'touch') return;
      const to = event.relatedTarget;
      if (to instanceof Node && sheet.contains(to)) return;
      setGrip(null);
    };
    const onKey = () => {
      if (!dragging.current && !touch) setGrip(null);
    };
    sheet.addEventListener('pointermove', onMove);
    sheet.addEventListener('pointerleave', onLeave);
    editor.view.dom.addEventListener('keydown', onKey);
    return () => {
      sheet.removeEventListener('pointermove', onMove);
      sheet.removeEventListener('pointerleave', onLeave);
      editor.view.dom.removeEventListener('keydown', onKey);
    };
    // `gripAt` reads the sheet as it is now.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, sheet, touch]);

  // Gone with the tool one had in hand: nothing would tell of the pointer let go.
  useEffect(() => () => breakOff.current?.(), []);

  // The grip's block has gone (someone else deleted it, it was typed away): the grip goes too, and
  // with it a drag.
  useEffect(() => {
    if (!grip) return;
    const check = () => {
      if (grip.block.element.isConnected) return;
      breakOff.current?.();
      setGrip(null);
    };
    editor.on('update', check);
    return () => {
      editor.off('update', check);
    };
  }, [editor, grip]);

  /** Where the dragged block would go with the pointer at (`x`, `y`) on the screen. */
  const dropAt = (x: number, y: number, block: Spot): Drop | null => {
    const spots = spotsOf(editor);
    const inked = block.from !== block.at;
    const rowOf = (column: number) =>
      spots.find((spot) => isRow(spot) && spot.at < column && column < spot.to);
    const target = blockAt(spots, x, y);
    const own = spots.find((spot) => spot.node === block.node);

    // Beside a block: its left edge (a little into it – further in is still above/below), its right quarter.
    if (!phone && target && !inked && target.node !== block.node && !isRow(target)) {
      const rect = target.element.getBoundingClientRect();
      const side =
        x > rect.left + 8 && x < rect.left + Math.min(SIDE_IN, rect.width * 0.2)
          ? 'left'
          : x > rect.left + rect.width * 0.75
            ? 'right'
            : null;
      const row = target.column === null ? null : rowOf(target.column);
      const full = row ? row.node.childCount >= MAX_COLUMNS : false;
      // Alone in its column, beside its own column: where it is.
      const alone =
        own?.column != null &&
        own.column === target.column &&
        (editor.state.doc.nodeAt(own.column)?.childCount ?? 0) === 1;
      if (side && !full && !alone) {
        const area = row
          ? (rowColumnElement(row, target.column! - row.at - 1) ?? target.element)
          : target.element;
        const box = localRect(area.getBoundingClientRect());
        const line = {
          left: side === 'left' ? box.left - 4 : box.right + 2,
          top: box.top,
          height: box.height,
        };
        if (!row) return { kind: 'beside', at: target.at, side, line };
        const column = editor.state.doc.nodeAt(target.column!)!;
        const pos = side === 'left' ? target.column! : target.column! + column.nodeSize;
        return { kind: 'column', pos, line };
      }
    }

    // Between two blocks: on the page, or in the column under the pointer (not with ink).
    const top = atHeight(
      spots.filter((spot) => spot.column === null),
      y,
    );
    let holder: number | null = null;
    if (top && isRow(top) && !inked) {
      const rect = top.element.getBoundingClientRect();
      if (y > rect.top + 6 && y < rect.bottom - 6) holder = columnAt(top, x, y);
    }
    const inHolder = spots.filter((spot) => spot.column === holder);
    const before = inHolder.find((spot) => {
      const rect = spot.element.getBoundingClientRect();
      return rect.top + rect.height / 2 > y;
    });
    // Where it already stands: nowhere to go.
    if (own && own.column === holder) {
      const index = inHolder.indexOf(own);
      const next = inHolder[index + 1];
      if (before === own || before === next) return null;
    }
    const area =
      holder === null
        ? null
        : localRect(
            rowColumnElement(
              rowOf(holder)!,
              holder - rowOf(holder)!.at - 1,
            )!.getBoundingClientRect(),
          );
    const left = area?.left ?? PAGE_MARGIN;
    const width =
      area?.width ??
      sheet!.offsetWidth - PAGE_MARGIN - parseFloat(getComputedStyle(editor.view.dom).paddingRight);
    if (before) {
      const box = localRect(before.element.getBoundingClientRect());
      return { kind: 'between', pos: before.from, line: { left, width, top: box.top - 3 } };
    }
    const last = inHolder.at(-1);
    const end =
      holder === null
        ? editor.state.doc.content.size
        : holder + editor.state.doc.nodeAt(holder)!.nodeSize - 1;
    const bottom = last ? localRect(last.element.getBoundingClientRect()).bottom : 0;
    return { kind: 'between', pos: end, line: { left, width, top: bottom + 1 } };
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!grip || event.button !== 0) return;
    event.preventDefault();
    const block = grip.block;
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startY = event.clientY;
    const box = scrollerOf(sheet!);
    // By touch the focus brings the keyboard: only where it was there already.
    const focus = !touch || editor.view.hasFocus();
    let target: Drop | null = null;
    let lastX = startX;
    let lastY = startY;
    let scrolling = 0;
    const show = () => {
      target = dropAt(lastX, lastY, block);
      setDrop(target);
    };
    // Held near the scroll box's edge: it scrolls, the line follows.
    const scroll = () => {
      scrolling = 0;
      if (!dragging.current || !box) return;
      const { top, bottom } = box.getBoundingClientRect();
      // A phone's keyboard lies over its foot.
      const view = window.visualViewport;
      const foot = view ? Math.min(bottom, view.offsetTop + view.height) : bottom;
      const by =
        lastY < top + EDGE
          ? -Math.min(16, top + EDGE - lastY)
          : lastY > foot - EDGE
            ? Math.min(16, lastY - foot + EDGE)
            : 0;
      if (by === 0) return;
      box.scrollTop += by;
      show();
      scrolling = requestAnimationFrame(scroll);
    };
    const onMove = (move: PointerEvent) => {
      lastX = move.clientX;
      lastY = move.clientY;
      if (!dragging.current) {
        if (Math.hypot(lastX - startX, lastY - startY) < DRAG_SLOP) return;
        dragging.current = true;
        block.element.classList.add('page-dragged');
      }
      show();
      if (!scrolling) scrolling = requestAnimationFrame(scroll);
    };
    const end = (put: boolean) => {
      breakOff.current = null;
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, true);
      cancelAnimationFrame(scrolling);
      scrolling = 0;
      block.element.classList.remove('page-dragged');
      const was = dragging.current;
      dragging.current = false;
      setDrop(null);
      setGrip(null);
      setEnded((count) => count + 1);
      if (!put) return;
      // The block as it stands now (someone may have typed meanwhile): found by its node.
      const now = spotsOf(editor).find((spot) => spot.node === block.node);
      if (!now) return;
      if (!was) {
        editor.view.dispatch(
          editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, now.at)),
        );
      } else if (target) {
        const tr = moveTr(editor, now, target);
        if (tr) editor.view.dispatch(tr);
      }
      if (focus) editor.view.focus();
    };
    const onUp = () => end(true);
    const onCancel = () => end(false);
    breakOff.current = onCancel;
    const onKey = (key: KeyboardEvent) => {
      if (key.key !== 'Escape') return;
      key.preventDefault();
      key.stopPropagation();
      end(false);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
  };

  if (!sheet) return null;
  const place: CSSProperties | null =
    grip &&
    (phone
      ? {
          top: grip.top,
          right: 0,
          transform: `translateY(-50%) scale(${1 / grip.scale})`,
          transformOrigin: 'right',
        }
      : { top: grip.top - 12, left: grip.left - GRIP - GRIP_GAP });
  return (
    <>
      {place && (
        <Button
          size="icon-xs"
          aria-label={t('Block verschieben')}
          title={t('Ziehen zum Verschieben, klicken zum Auswählen')}
          style={place}
          onPointerDown={onPointerDown}
          variant="ghost"
          className="page-grip"
        >
          <DotsSixVerticalIcon />
        </Button>
      )}
      {drop && (
        <div
          className="page-drop-line"
          aria-hidden
          style={{
            left: drop.line.left,
            top: drop.line.top,
            width: drop.line.width ?? 2,
            height: drop.line.height ?? 2,
          }}
        />
      )}
    </>
  );
}
