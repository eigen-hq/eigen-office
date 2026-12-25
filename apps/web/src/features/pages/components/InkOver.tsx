import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';
import { boundsOf, inkShape, keptShape, parseInk, type InkStroke } from '../lib/ink';
import { columnOf, originOf, useInkPreviewOf } from '../lib/ink-edit';
import { penState, subscribePen } from '../lib/pen';
import { StrokePath } from './InkBlock';
import { useInkKey, usePageNode } from './useBlockPick';

/*
 * Ink over the page's text (```ink 0) – as OneNote's: drawn where it was written, on the words,
 * with no room of its own. Its fence stands in the file right before the block it lies on, and its
 * y 0 is that block's top: text typed above moves it along with its words. It takes no pointer –
 * the pen, the eraser and the lasso work on the whole page (`PenCatcher`).
 */

/** Room round the strokes (units) for their width: the picture is cut to what is drawn. */
const PAD = 40;

export function InkOver({ text }: { text: string }) {
  const { editor } = usePageNode();
  const inkKey = useInkKey();
  // Only what concerns this ink: a stroke elsewhere, the lasso moving other ink draw nothing here.
  const heldNow = () => penState().held.get(inkKey);
  const held = useSyncExternalStore(subscribePen, heldNow, heldNow);
  const wiped = useInkPreviewOf((now) => now.wiped.get(inkKey));
  const moved = useInkPreviewOf((now) => (held ? now.moved : null));
  const ink = useMemo(() => parseInk(text), [text]);
  const anchor = useRef<HTMLDivElement>(null);
  // How far below this place the block it lies on starts, and the column's width (page px).
  const [place, setPlace] = useState({ offset: 0, width: 0 });

  useLayoutEffect(() => {
    const element = anchor.current;
    const root = editor.view.dom as HTMLElement;
    // The node view's element, a child of the page's root (the wrapper's parent).
    const fence = element?.closest('.page-ink-over');
    if (!element || !root || !fence) return;
    const measure = () => {
      const { scale } = columnOf(root);
      const offset = (originOf(fence) - element.getBoundingClientRect().top) / scale;
      const width = element.offsetWidth;
      setPlace((was) =>
        Math.abs(was.offset - offset) < 0.25 && was.width === width ? was : { offset, width },
      );
    };
    measure();
    editor.on('update', measure);
    const off = () => editor.off('update', measure);
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => {
      off();
      observer.disconnect();
    };
  }, [editor]);

  const shown = ink.strokes.flatMap((entry, index) => wiped?.get(index) ?? [entry.stroke]);
  const bounds = boundsOf(shown as InkStroke[]);
  const k = place.width / 1000;
  if (!bounds || k === 0) return <div ref={anchor} className="page-ink-anchor" />;
  const widest = Math.max(...shown.map((stroke) => stroke.width), 0);
  const pad = PAD + widest;
  const [x0, y0, x1, y1] = [bounds[0] - pad, bounds[1] - pad, bounds[2] + pad, bounds[3] + pad];
  // Moved by the lasso: room for where it goes, too.
  const by = held && moved ? moved : null;
  const box = by
    ? [
        Math.min(x0, x0 + by[0]),
        Math.min(y0, y0 + by[1]),
        Math.max(x1, x1 + by[0]),
        Math.max(y1, y1 + by[1]),
      ]
    : [x0, y0, x1, y1];
  const [left, top, right, bottom] = box as [number, number, number, number];

  const strokes = ink.strokes.map((entry, index) => {
    const pieces = wiped?.get(index);
    if (pieces) {
      return pieces.map((piece, n) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: pieces of one stroke, in order, for a moment.
        <StrokePath key={`${index}-${n}`} shape={inkShape(piece)} stroke={piece} />
      ));
    }
    const isHeld = held?.has(entry.key) ?? false;
    const path = (
      <StrokePath
        // biome-ignore lint/suspicious/noArrayIndexKey: strokes are lines of the file, in order.
        key={index}
        className={cn('page-ink-stroke', isHeld && 'page-ink-held')}
        shape={keptShape(entry)}
        stroke={entry.stroke}
      />
    );
    return isHeld && by ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: as above.
      <g key={index} transform={`translate(${by[0]} ${by[1]})`}>
        {path}
      </g>
    ) : (
      path
    );
  });

  return (
    <div ref={anchor} className="page-ink-anchor" contentEditable={false}>
      <svg
        className="page-ink-surface"
        role="img"
        aria-label={ink.transcript?.text || 'Zeichnung'}
        // Its words, for who names a note by them (`PageScreen`).
        data-said={ink.transcript?.text || undefined}
        viewBox={`${left} ${top} ${right - left} ${bottom - top}`}
        style={{
          left: left * k,
          top: place.offset + top * k,
          width: (right - left) * k,
          height: (bottom - top) * k,
        }}
      >
        {strokes}
      </svg>
    </div>
  );
}
