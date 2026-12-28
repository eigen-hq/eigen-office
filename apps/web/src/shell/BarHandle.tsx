import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from 'react';
import { t } from '@/lib/i18n';

/** A row's height in the side bar with its gap – what an arrow key moves the handle by. */
const ROW = 38;

/**
 * An upright line between two parts of a page as a handle (as Figma's panels; between a chat and
 * its cards): dragged, the part after it takes the width, between `min` and `max` – with `before`,
 * the part before it (a list left of what it opens); a short grip in the middle of the window (the
 * user, 2026-12-17: „mitte mitte … window height“).
 * Double-clicked, `onReset` decides – back to the default, at the default the part whole. Arrow
 * keys move it a row, Enter is the double click.
 */
export function BarHandle({
  label,
  target,
  onSize,
  onReset,
  min = 0,
  max,
  before = false,
  even = false,
  line = false,
}: {
  label: string;
  /** The part whose width the handle sets: after it (`before`: before it). */
  target: RefObject<HTMLElement | null>;
  onSize: (size: number) => void;
  onReset: () => void;
  min?: number;
  /** The largest width. */
  max: () => number;
  /** The part before the handle takes the width, growing as it moves right. */
  before?: boolean;
  /** 16px, as much before the line as after – as between the side bar and the page (a mail). */
  even?: boolean;
  /**
   * The hairline between two columns is the handle itself, no grip and no room of its own –
   * Cloud's columns.
   */
  line?: boolean;
}) {
  const drag = useRef<{ at: number; size: number } | null>(null);
  const sizeOf = (element: HTMLElement) => element.getBoundingClientRect().width;
  const limit = (size: number) => Math.round(Math.max(min, Math.min(max(), size)));
  // What a screen reader says of it (a focusable separator's value): the part's size in px, and
  // how far it goes – measured as it changes (dragged, a window resized).
  const [shown, setShown] = useState<{ now: number; top: number } | null>(null);
  const measure = useRef(() => {});
  useEffect(() => {
    measure.current = () => {
      if (!target.current) return;
      const now = Math.round(sizeOf(target.current));
      const top = Math.round(Math.max(min, max()));
      setShown((was) => (was?.now === now && was.top === top ? was : { now, top }));
    };
  });
  useEffect(() => {
    const element = target.current;
    if (!element) return;
    const observer = new ResizeObserver(() => measure.current());
    observer.observe(element);
    // How far it goes hangs on the room around both (the side bar folded).
    if (element.parentElement) observer.observe(element.parentElement);
    return () => observer.disconnect();
  }, [target]);
  const gripRef = useRef<HTMLDivElement>(null);
  const gripTop = useGripAtMiddle(gripRef, !line);
  // The part after the handle grows as it moves left (`before`: right).
  const grown = (start: number, moved: number) => (before ? start + moved : start - moved);
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !target.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { at: event.clientX, size: sizeOf(target.current) };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    onSize(limit(grown(drag.current.size, event.clientX - drag.current.at)));
  };
  const onPointerUp = () => {
    drag.current = null;
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!target.current) return;
    const now = sizeOf(target.current);
    const step = { ArrowLeft: -ROW, ArrowRight: ROW }[event.key];
    if (step !== undefined) {
      event.preventDefault();
      onSize(limit(grown(now, step)));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      onReset();
    }
  };
  return (
    <div
      ref={gripRef}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={shown ? min : undefined}
      aria-valuemax={shown?.top}
      aria-valuenow={shown?.now}
      aria-valuetext={shown ? `${shown.now} px` : undefined}
      tabIndex={0}
      title={t('Ziehen zum Verschieben, Doppelklick für die Standardgröße')}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onReset}
      onKeyDown={onKeyDown}
      className={
        line
          ? // 8px to take, over the columns' edges: the line stays where the hairline was.
            'group relative z-10 -mx-1 w-2 shrink-0 cursor-col-resize touch-none outline-hidden select-none'
          : // Room on both sides, more before it (avatars at a chat's edge, a row's end): the eye
            // wants more on the side with things at the edge (`even`: 16px, as between side bar and page).
            // Over what follows: a page's scroll area reaches 24px back over it (CloudPage's `-ml-6`).
            // `even`: taken only up to a little past its grip – the grips beside a page's blocks
            // (`BlockHandle`) reach into its last px.
            `group relative z-10 shrink-0 cursor-col-resize touch-none outline-none select-none ${even ? 'w-4 [clip-path:inset(0_0.375rem_0_0)]' : 'ml-3 w-8'}`
      }
    >
      {line ? (
        // shadcn's resizable handle: its hairline, its focus ring.
        <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-border group-focus-visible:ring-1 group-focus-visible:ring-ring" />
      ) : (
        // A grip in the window's middle, the whole height takes the drag – shadcn's
        // resizable handle's grip (`withHandle`), its focus ring.
        <div
          style={{ top: gripTop ?? '50%' }}
          className="absolute left-1/2 flex h-10 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-lg bg-border group-focus-visible:ring-1 group-focus-visible:ring-ring"
        />
      )}
    </div>
  );
}

/** Room the grip keeps from the handle's ends: half its height and a little. */
const GRIP_ROOM = 24;

/**
 * Where an upright handle's grip stands: level with the window's middle, wherever the handle
 * starts – kept within the handle, measured again as it or the window changes size.
 */
function useGripAtMiddle(ref: RefObject<HTMLDivElement | null>, on: boolean) {
  const [top, setTop] = useState<number | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!on || !element) return;
    const fit = () => {
      const box = element.getBoundingClientRect();
      const middle = Math.round(window.innerHeight / 2 - box.top);
      setTop(Math.max(GRIP_ROOM, Math.min(box.height - GRIP_ROOM, middle)));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    window.addEventListener('resize', fit);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [ref, on]);
  return top;
}
