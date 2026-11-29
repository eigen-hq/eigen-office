import { useEffect, useMemo, useRef, useState } from 'react';
import { canMark, matchRanges } from '@/lib/chat-search';
import { ViewSearch } from '@/features/workspaces';

/*
 * The row under a page's title (`PageScreen`, a place's Startseite): on the right its own search,
 * „Seite durchsuchen“ – as the browser's find, in the page: every place a word stands marked
 * without touching the page (CSS Custom Highlight, so Lesen and Bearbeiten alike), the first
 * shown as one types, ↵ / ⇧↵ step on and back, „3 von 12“ in the field, Esc clears it, ⌘F
 * goes into it (`ViewSearch`).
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

/** The search's words, the hits under `root`, the one one is on, and the steps between them. */
function usePageFind(root: HTMLElement | null) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  // Typed anew: the first hit is shown once it is found.
  const pending = useRef(false);
  // Follows the page: someone's typing, a live block coming in, one's own in Bearbeiten.
  const [changes, setChanges] = useState(0);
  const searching = Boolean(root && query.trim());
  useEffect(() => {
    if (!root || !searching) return;
    const watch = new MutationObserver(() => setChanges((count) => count + 1));
    watch.observe(root, { subtree: true, childList: true, characterData: true });
    return () => watch.disconnect();
  }, [root, searching]);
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

/** `root`: the page's text – `null` while there is none (a Startseite not written yet). */
export function PageRow({ root }: { root: HTMLElement | null }) {
  const find = usePageFind(root);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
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
