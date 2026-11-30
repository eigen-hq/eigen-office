import { useEffect, useMemo, useRef, useState } from 'react';
import { canMark, matchRanges } from '@/lib/chat-search';
import { ViewSearch } from '@/features/workspaces';
import { SegmentedControl } from '@/ui';

/*
 * The row under a page's title (`PageScreen`, a place's Startseite): on the right its own search,
 * „Seite durchsuchen“ – as the browser's find, in the page: every place a word stands marked
 * without touching the page (CSS Custom Highlight, the text typable all the same), the first
 * shown as one types, ↵ / ⇧↵ step on and back, „3 von 12“ in the field, Esc clears it, ⌘F
 * goes into it (`ViewSearch`). On the left the drawing tools (for who may change the page), then
 * its outline: the page's headings – its „#“ ones, or its „##“ ones while it has fewer than two of
 * those – one segment each, a click (or the arrows) goes there, the one picked follows the scroll.
 * Under two headings no outline.
 */

/** The marks' names in CSS (`::highlight(page-find)`, `styles/index.css`). */
const MARKED = 'page-find';
const CURRENT = 'page-find-current';

/** The nearest box around `node` that scrolls – CloudPage's, under the header. */
function scrollerOf(node: Element): Element | null {
  for (let at = node.parentElement; at; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at);
    if (overflowY === 'auto' || overflowY === 'scroll') return at;
  }
  return null;
}

/** A hit shown: left where it is while in sight, else brought to the middle. */
function show(range: Range) {
  const element = range.startContainer.parentElement;
  if (!element) return;
  const box = scrollerOf(element)?.getBoundingClientRect();
  const rect = range.getBoundingClientRect();
  if (box && rect.top >= box.top + 8 && rect.bottom <= box.bottom - 8) return;
  element.scrollIntoView({ block: 'center' });
}

/** Counts what changes under `root` – someone's typing, a live block coming in, one's own. */
function usePageChanges(root: HTMLElement | null) {
  const [changes, setChanges] = useState(0);
  useEffect(() => {
    if (!root) return;
    const watch = new MutationObserver(() => setChanges((count) => count + 1));
    watch.observe(root, { subtree: true, childList: true, characterData: true });
    return () => watch.disconnect();
  }, [root]);
  return changes;
}

/** The search's words, the hits under `root`, the one one is on, and the steps between them. */
function usePageFind(root: HTMLElement | null, changes: number) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  // Typed anew: the first hit is shown once it is found.
  const pending = useRef(false);
  const searching = Boolean(root && query.trim());
  const ranges = useMemo(
    () => (root && searching ? matchRanges(root, query) : []),
    // `changes`: read anew as the page changes under it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [root, searching, query, changes],
  );
  const type = (next: string) => {
    setQuery(next);
    setIndex(0);
    pending.current = true;
  };

  const at = ranges.length === 0 ? -1 : Math.min(index, ranges.length - 1);
  const current = at < 0 ? null : ranges[at]!;

  useEffect(() => {
    if (current && pending.current) {
      pending.current = false;
      show(current);
    }
    if (!canMark()) return;
    CSS.highlights.set(MARKED, new Highlight(...ranges.filter((range) => range !== current)));
    if (current) CSS.highlights.set(CURRENT, new Highlight(current));
    return () => {
      CSS.highlights.delete(MARKED);
      CSS.highlights.delete(CURRENT);
    };
  }, [ranges, current]);

  const step = (back: boolean) => {
    if (ranges.length === 0) return;
    const next = (at + (back ? -1 : 1) + ranges.length) % ranges.length;
    setIndex(next);
    show(ranges[next]!);
  };
  // As the review's find bar (`findCounter`): nothing while blank.
  const count = !query.trim()
    ? undefined
    : ranges.length === 0
      ? 'Keine Treffer'
      : `${at + 1} von ${ranges.length}`;
  return { query, type, step, count };
}

/** The outline's levels, the first with two headings or more taken. */
const LEVELS = ['.page-body > .page-h1', '.page-body > .page-h2'];
const MAX_LABEL = 32;

function headingsOf(root: HTMLElement | null): HTMLElement[] {
  if (!root) return [];
  for (const level of LEVELS) {
    const found = [...root.querySelectorAll<HTMLElement>(level)];
    if (found.length >= 2) return found;
  }
  return [];
}

/** The page's headings, the one the scroll is at, and the way to one. */
function usePageOutline(root: HTMLElement | null, changes: number) {
  const heads = useMemo(
    () =>
      headingsOf(root).map((element) => {
        const text = (element.textContent ?? '').trim() || 'Ohne Titel';
        return {
          element,
          label: text.length > MAX_LABEL ? `${text.slice(0, MAX_LABEL - 1).trimEnd()}…` : text,
        };
      }),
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

  const go = (value: string) => {
    const index = Number(value);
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
 * `root`: the page's text – `null` while there is none. `tools`: the place for the page's drawing
 * tools, first on the left (the editor puts them there) – none for who may only read, kept
 * while that is not known yet.
 */
export function PageRow({
  root,
  tools,
}: {
  root: HTMLElement | null;
  tools?: (element: HTMLElement | null) => void;
}) {
  const changes = usePageChanges(root);
  const find = usePageFind(root, changes);
  const outline = usePageOutline(root, changes);
  return (
    <div className="flex min-w-0 items-center gap-x-4 gap-y-2 max-sm:flex-wrap">
      {/* The pill's height, and on a phone its own line, from before it is there: nothing moves as the page is read. */}
      {tools && (
        <div ref={tools} className="flex min-h-10 max-w-full min-w-0 shrink-0 max-sm:basis-full" />
      )}
      {outline.heads.length > 0 && (
        <div className="min-w-0 flex-1">
          <SegmentedControl
            label="Gliederung"
            segments={outline.heads.map((head, index) => ({
              value: String(index),
              label: head.label,
            }))}
            value={String(outline.picked)}
            onChange={outline.go}
            className="w-fit"
          />
        </div>
      )}
      <ViewSearch
        label="Seite durchsuchen"
        value={find.query}
        onChange={find.type}
        count={find.count}
        onStep={find.step}
        className="ml-auto shrink-0"
      />
    </div>
  );
}
