import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { PINNED_IN_SIGHT } from '../../lib/mail-rows';

/**
 * The pinned mails over the others (the user, 2026-12-31): all of them at the list's start; scrolled, the
 * others go up under them till three are left in sight. Those stay, the rest is scrolled to in there. On
 * a ground and in a line of their own; a lit row lies over both.
 *
 * It sticks as high as three rows; what is more hangs out of it, over room as high (`rest`) that goes up
 * with the list. So its lower edge is always where the others begin. Neither React Aria nor shadcn has
 * such a part, and CSS alone cannot make what scrolls in itself lower as the list goes.
 */
export function PinnedMails({
  row,
  gap,
  children,
}: {
  /** A row and the room under it (px). */
  row: number;
  gap: number;
  children: ReactNode;
}) {
  const stuck = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const cut = useRef<HTMLDivElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  const rest = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const parts = [stuck, box, cut, rows, rest].map((each) => each.current);
    const [top, over, inner, list, below] = parts;
    const scroller = top?.closest('[data-mail-scroll]');
    if (!top || !over || !inner || !list || !below || !scroller) return;
    const place = () => {
      const all = list.offsetHeight;
      const least = Math.min(all, PINNED_IN_SIGHT * row);
      top.style.height = `${least}px`;
      below.style.height = `${all - least}px`;
      // Without the room under the last one: the ground ends with its row.
      inner.style.height = `${Math.max(0, all - gap)}px`;
      const shown = below.getBoundingClientRect().bottom - top.getBoundingClientRect().top;
      over.style.height = `${Math.min(all, Math.max(least, shown))}px`;
    };
    place();
    // One more or less grows in or shrinks away: with it in every frame.
    const observer = new ResizeObserver(place);
    observer.observe(list);
    scroller.addEventListener('scroll', place, { passive: true });
    return () => {
      observer.disconnect();
      scroller.removeEventListener('scroll', place);
    };
  }, [row, gap]);
  return (
    <>
      {/* On a phone under the page's head, once that is up (`data-head-host`). */}
      <div ref={stuck} className="sticky -top-(--head-way) z-1 shrink-0">
        <div
          ref={box}
          style={{ paddingBottom: gap }}
          className="absolute inset-x-0 top-0 bg-background"
        >
          <div className="no-scrollbar h-full overflow-y-auto rounded-md bg-muted/50 inset-ring inset-ring-border">
            <div ref={cut} className="overflow-hidden">
              <div ref={rows}>{children}</div>
            </div>
          </div>
        </div>
      </div>
      <div ref={rest} className="shrink-0" />
    </>
  );
}
