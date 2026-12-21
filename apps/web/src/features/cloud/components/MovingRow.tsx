import { useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { animate, motion, useReducedMotion } from 'motion/react';
import { GridListItem } from '@/components/ui/grid-list';
import { useMotionMs } from '@/lib/preferences/motion-ms';

/** As Post's rows move (`MailInbox`): the same curve. */
const EASE = [0.32, 0.72, 0, 1] as const;

/** More rows than this coming at once (another workspace, a list made anew): they just stand. */
const COMING_AT_MOST = 20;

/**
 * A row of a list whose order changes by itself – a chat written in goes to the top (the user,
 * 2026-12-21): it slides to its new place, the others making room, and one that comes (`appear`)
 * grows into its place, as Post's mails do. Duration as set (`/einstellungen` → Animationsdauer);
 * where the device asks for stillness, it just stands there.
 *
 * Moved from inside the row (`RowMotion`), not as a motion row: React Aria draws the row apart
 * from the part it is given, so Motion's own row never reached it – one growing in stood at no
 * height (the user, 2026-12-21).
 */
export function MovingGridListItem<T extends object>({
  appear = false,
  leave = false,
  slide = true,
  children,
  ...props
}: ComponentProps<typeof GridListItem<T>> & {
  appear?: boolean;
  /** Going: it shrinks away – the list keeps it until then (an area closed, `CommunityLayout`). */
  leave?: boolean;
  /**
   * Slides to a new place in the list's order. Off where rows only grow and shrink (Bereiche):
   * there the flow moves it, and a slide after it jerked (the user, 2026-12-21).
   */
  slide?: boolean;
}) {
  const motion = <RowMotion appear={appear} leave={leave} slide={slide} />;
  return (
    <GridListItem {...props}>
      {typeof children === 'function' ? (
        (state) => (
          <>
            {children(state)}
            {motion}
          </>
        )
      ) : (
        <>
          {children}
          {motion}
        </>
      )}
    </GridListItem>
  );
}

/**
 * Moves the row it stands in: grows it in (`appear`), shrinks it away (`leave`), and slides it
 * from where it stood to where it stands now when the list's order changed.
 */
function RowMotion({ appear, leave, slide }: { appear: boolean; leave: boolean; slide: boolean }) {
  const ms = useMotionMs();
  const still = useReducedMotion();
  const mark = useRef<HTMLSpanElement>(null);
  const top = useRef<number | null>(null);
  const grow = useRef(appear);
  const rowOf = () => mark.current?.closest<HTMLElement>('[role="row"]') ?? null;
  const timing = { duration: ms / 1000, ease: EASE };
  // Come in: from no height to its own – once; never stuck halfway.
  useLayoutEffect(() => {
    const row = rowOf();
    if (!row || still || !grow.current) return;
    grow.current = false;
    const height = row.offsetHeight;
    const gap = gapOf(row);
    // At no height before the first frame is drawn – never a flash at its full height first. Its
    // gap to the row above grows with it: nothing jumps by it at the start (the user, 2026-12-21).
    row.style.overflow = 'hidden';
    row.style.height = '0px';
    row.style.opacity = '0';
    row.style.marginTop = `${-gap}px`;
    const run = animate(
      row,
      { height: [0, height], opacity: [0, 1], marginTop: [-gap, 0] },
      timing,
    );
    let finished = false;
    const done = () => {
      row.style.height = '';
      row.style.overflow = '';
      row.style.opacity = '';
      row.style.marginTop = '';
    };
    void run.then(() => {
      finished = true;
      done();
    });
    return () => {
      if (finished) return;
      // Cut short: at its end at once; StrictMode's second run grows it anew.
      run.complete();
      done();
      grow.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it comes
  }, []);
  // Going: down to no height, kept so until the list lets it go.
  useLayoutEffect(() => {
    const row = rowOf();
    if (!row || still || !leave) return;
    row.style.overflow = 'hidden';
    // Its gap shrinks with it: when the list lets it go, nothing jumps by it.
    const run = animate(row, { height: 0, opacity: 0, marginTop: -gapOf(row) }, timing);
    return () => run.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as it starts going
  }, [leave]);
  // Moved in the list: from where it stood, sliding to its new place.
  useLayoutEffect(() => {
    const row = rowOf();
    if (!row) return;
    const now = row.offsetTop;
    const was = top.current;
    top.current = now;
    if (!slide || still || was === null || was === now) return;
    animate(row, { y: [was - now, 0] }, timing);
  });
  return <span ref={mark} hidden />;
}

/** The gap the list keeps above a row (its flex `row-gap`), in px. */
const gapOf = (row: HTMLElement) =>
  parseFloat(getComputedStyle(row.parentElement ?? row).rowGap) || 0;

/**
 * What stands in a list beside its rows and is not one of them – a section's header with its line
 * (Bereiche, the user, 2026-12-21): open, one row high as any; closed, no height and no gap. It
 * grows and shrinks as the rows beside it (`MovingGridListItem`), never built anew.
 */
export function MovingFold({ open, children }: { open: boolean; children: ReactNode }) {
  const ms = useMotionMs();
  const still = useReducedMotion();
  const mark = useRef<HTMLSpanElement>(null);
  const was = useRef<boolean | null>(null);
  useLayoutEffect(() => {
    const part = mark.current?.parentElement;
    if (!part) return;
    const first = was.current === null;
    was.current = open;
    const closed = { height: 0, opacity: 0, marginTop: -gapOf(part) };
    const end = () => {
      part.style.overflow = open ? '' : 'hidden';
      part.style.height = open ? '' : '0px';
      part.style.opacity = open ? '' : '0';
      part.style.marginTop = open ? '' : `${closed.marginTop}px`;
    };
    if (first || still) return end();
    part.style.overflow = 'hidden';
    const height = open ? part.scrollHeight : 0;
    const run = animate(
      part,
      open ? { height: [0, height], opacity: [0, 1], marginTop: [closed.marginTop, 0] } : closed,
      { duration: ms / 1000, ease: EASE },
    );
    void run.then(end);
    return () => run.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on opening or closing only
  }, [open]);
  return (
    <>
      <span ref={mark} hidden />
      {children}
    </>
  );
}

/** A line between a list's rows that moves with them (`MovingGridListItem`). */
export const MovingLine = motion.div;

/** Its props for a line among moving rows: it slides as they do. */
export function useMovingLine() {
  const ms = useMotionMs();
  const still = useReducedMotion();
  return still
    ? {}
    : ({ layout: 'position', transition: { duration: ms / 1000, ease: EASE } } as const);
}

/**
 * Of these keys, those not there at the last render – none at the first, nor when many come at
 * once: the rows that grow in (`appear`).
 */
export function useCameIn(keys: readonly string[]): ReadonlySet<string> {
  // As Post keeps its last order (`MailInbox`): the keys of the last render, held as state.
  const joined = keys.join('\n');
  const [was, setWas] = useState<{ joined: string; came: ReadonlySet<string> }>(() => ({
    joined,
    came: new Set(),
  }));
  if (was.joined === joined) return was.came;
  const before = new Set(was.joined ? was.joined.split('\n') : []);
  const came = keys.filter((key) => !before.has(key));
  const now = { joined, came: new Set(came.length <= COMING_AT_MOST ? came : []) };
  setWas(now);
  return now.came;
}
