import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { canMark, matchRanges } from '@/lib/chat-search';
import { ViewSearch } from '@/features/workspaces';
import { scrollerOf } from '@/lib/press';
import { usePageChanges } from '../lib/page-watch';
import { t } from '@/lib/i18n';

/*
 * The row under a page's title (`PageScreen`, a place's Startseite): on the right its own search,
 * „Seite durchsuchen“ – as the browser's find, in the page: every place a word stands marked
 * without touching the page (CSS Custom Highlight, the text typable all the same), the first
 * shown as one types, ↵ / ⇧↵ step on and back, „3 von 12“ in the field, Esc clears it, ⌘F
 * goes into it (`ViewSearch`). Under it the drawing tools (for who may change the page), from
 * the title's edge on. The page's outline is not in the row: it stands at the page's side where
 * there is room (`PageOutline`).
 */

/** The marks' names in CSS (`::highlight(page-find)`, `styles/index.css`). */
const MARKED = 'page-find';
const CURRENT = 'page-find-current';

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
      ? t('Keine Treffer')
      : t('{{value}} von {{ranges}}', { value: at + 1, ranges: ranges.length });
  return { query, type, step, count };
}

/**
 * `root`: the page's text – `null` while there is none. `tools`: the place for the page's drawing
 * tools, from the title's edge on (the editor puts them there) – none for who may only read,
 * kept while that is not known yet. `start`: on the left, the views the page stands among.
 */
export function PageRow({
  root,
  start,
  tools,
}: {
  root: HTMLElement | null;
  start?: ReactNode;
  tools?: (element: HTMLElement | null) => void;
}) {
  const changes = usePageChanges(root);
  const find = usePageFind(root, changes);
  return (
    <div className="flex min-w-0 items-center gap-x-2 gap-y-2 max-sm:flex-wrap">
      {/* At the row's top, not in the middle of the taller tools: level with the views' own row. */}
      {start && <div className="flex max-w-full min-w-0 self-start">{start}</div>}
      {/* In the path row over it (`usePathEnd`). */}
      <ViewSearch
        label={t('Seite durchsuchen')}
        value={find.query}
        onChange={find.type}
        count={find.count}
        onStep={find.step}
        className="ml-auto shrink-0"
      />
      {/* The pill's height, and on a phone its own line over the search, from before it is there:
          nothing moves as the page is read. */}
      {tools && (
        <div
          ref={tools}
          className="flex min-h-(--row-height) min-w-0 flex-1 pl-0.5 max-sm:order-first max-sm:basis-full"
        />
      )}
    </div>
  );
}
