import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { cn } from '@/ui';
import { scrollerOf, usePageChanges } from '../lib/page-watch';

/*
 * A page's outline at its side (`PageScreen`): its headings – „#“, „##“, „###“ – in order, each
 * under the one above it indented, a click goes there, the one being read follows the scroll (on
 * the selected backing, as the settings' sections at their side). It stands in the room the sheet
 * leaves at its right (the sheet keeps its own width, `usePageScale`) and sticks while the page
 * scrolls. Only where that room is wide enough – else, and under two headings, no outline at all.
 * Laid over the page's room, not beside it: it takes nothing from the sheet's width.
 */

/** The headings listed, indented by their level under the shallowest there is. */
const HEADINGS = '.page-body > :is(h1, h2, h3)';
/** Narrower than this beside the sheet: no outline. */
const MIN_WIDTH = 180;
const MAX_WIDTH = 280;
/** Room kept from the sheet's right edge (its own 48 px margin already round the text); the outline
 *  stands at the room's right edge, END in. */
const GAP = 8;
const END = 16;
/** Indent per level under the shallowest. */
const INDENT = 12;

interface Head {
  element: HTMLElement;
  label: string;
  depth: number;
}

function headsOf(root: HTMLElement | null): Head[] {
  if (!root) return [];
  const found = [...root.querySelectorAll<HTMLElement>(HEADINGS)];
  if (found.length < 2) return [];
  const levels = found.map((element) => Number(element.tagName.slice(1)));
  const top = Math.min(...levels);
  return found.map((element, index) => ({
    element,
    label: (element.textContent ?? '').trim() || 'Ohne Titel',
    depth: levels[index]! - top,
  }));
}

/** The page's headings, the one the scroll is at, and the way to one. */
function usePageOutline(root: HTMLElement | null, changes: number) {
  const heads = useMemo(
    () => headsOf(root),
    // `changes`: read anew as the page changes under it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [root, changes],
  );
  const [picked, setPicked] = useState(0);
  // Gone to by a click: the scroll on the way there picks nothing, until it stands still.
  const going = useRef(false);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const holdUntilStill = (ms: number) => {
    going.current = true;
    clearTimeout(settle.current);
    settle.current = setTimeout(() => (going.current = false), ms);
  };

  useEffect(() => {
    const scroller = root && heads.length > 0 ? scrollerOf(root) : null;
    if (!scroller) return;
    const spy = () => {
      if (going.current) {
        holdUntilStill(150);
        return;
      }
      // The last heading at or above the top of what is shown – at the end, the last one.
      const top = scroller.getBoundingClientRect().top + 32;
      let at = 0;
      heads.forEach((head, index) => {
        if (head.element.getBoundingClientRect().top <= top) at = index;
      });
      const end = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4;
      if (scroller.scrollTop > 0 && end) at = heads.length - 1;
      setPicked(at);
    };
    const first = requestAnimationFrame(spy);
    scroller.addEventListener('scroll', spy, { passive: true });
    return () => {
      cancelAnimationFrame(first);
      scroller.removeEventListener('scroll', spy);
    };
  }, [root, heads]);
  useEffect(() => () => clearTimeout(settle.current), []);

  const go = (index: number) => {
    const head = heads[index];
    if (!head) return;
    setPicked(index);
    holdUntilStill(400);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    head.element.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
  };
  return { heads, picked: Math.min(picked, Math.max(heads.length - 1, 0)), go };
}

/**
 * Where the outline stands, from its box's right edge – `null` while the room right of the sheet is
 * too narrow. Measured as the room changes: the window, the side bar folding, a zoomed sheet.
 */
function useSideRoom(root: HTMLElement | null, column: HTMLElement | null) {
  const [place, setPlace] = useState<{ right: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const scroller = root ? scrollerOf(root) : null;
    const box = column?.parentElement;
    if (!root || !scroller || !box) return;
    let watched: Element | null = null;
    // At once and drawn in this frame (`flushSync` from the observers): a frame later the side bar
    // has moved on and the sheet not yet (`usePageScale` places it as the room changes) – the
    // outline would lie over the sheet for a frame.
    const measure = (now = true) => {
      const fit = root.querySelector<HTMLElement>('.page-fit');
      if (fit !== watched) {
        if (watched) observer.unobserve(watched);
        moved.disconnect();
        if (fit) {
          observer.observe(fit);
          // Moved without a new size: a centred sheet set in the room (`usePageScale`).
          moved.observe(fit, { attributes: true, attributeFilter: ['style'] });
        }
        watched = fit;
      }
      if (!fit) {
        setPlace(null);
        return;
      }
      const set = now
        ? (next: Parameters<typeof setPlace>[0]) => flushSync(() => setPlace(next))
        : setPlace;
      const outer = scroller.getBoundingClientRect();
      const right = outer.left + scroller.clientLeft + scroller.clientWidth;
      const sheetRight = fit.getBoundingClientRect().right;
      const width = Math.min(MAX_WIDTH, right - sheetRight - GAP - END);
      // From the box's right edge: unmoved while the side bar folds on the left.
      const at = Math.round(box.getBoundingClientRect().right - right + END);
      set((was) =>
        width < MIN_WIDTH
          ? null
          : was && was.right === at && was.width === Math.floor(width)
            ? was
            : { right: at, width: Math.floor(width) },
      );
    };
    const observer = new ResizeObserver(() => measure());
    const moved = new MutationObserver(() => measure());
    observer.observe(scroller);
    observer.observe(root);
    // The sheet itself comes in once the page is read (`PageEditor`) – noticed in the next frame:
    // this sees every block typed.
    let frame = 0;
    const arrived = new MutationObserver(() => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          measure();
        });
    });
    arrived.observe(root, { childList: true, subtree: true });
    measure(false);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      moved.disconnect();
      arrived.disconnect();
    };
  }, [root, column]);
  return place;
}

/** `root`: the page's text (`PageScreen`'s), `null` while there is none. */
export function PageOutline({ root }: { root: HTMLElement | null }) {
  const [column, setColumn] = useState<HTMLDivElement | null>(null);
  const place = useSideRoom(root, column);
  const changes = usePageChanges(root);
  const outline = usePageOutline(place ? root : null, changes);
  const shown = place && outline.heads.length > 0;
  return (
    <div
      ref={setColumn}
      aria-hidden={shown ? undefined : true}
      className="pointer-events-none absolute top-5 bottom-0"
      style={place ? { right: place.right, width: place.width } : { display: 'none' }}
    >
      {shown && (
        <nav
          aria-label="Gliederung"
          className="pointer-events-auto sticky top-0 max-h-[calc(100dvh-14rem)] overflow-y-auto overscroll-contain"
        >
          <ul className="flex flex-col">
            {outline.heads.map((head, index) => {
              const current = index === outline.picked;
              return (
                <li key={index}>
                  <button
                    type="button"
                    title={head.label}
                    aria-current={current ? 'location' : undefined}
                    onClick={() => outline.go(index)}
                    style={{ paddingLeft: 10 + head.depth * INDENT }}
                    className={cn(
                      'flex h-8 w-full items-center rounded-control pr-2.5 text-left text-body transition-colors',
                      current
                        ? 'bg-selected font-semibold text-fg'
                        : 'text-fg-subtle hover:bg-hover hover:text-fg',
                    )}
                  >
                    <span className="truncate">{head.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </div>
  );
}
