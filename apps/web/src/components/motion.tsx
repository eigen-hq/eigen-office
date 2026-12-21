import { useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { animate, useReducedMotion } from 'motion/react';
import { GridListItem } from '@/components/ui/grid-list';
import { useMotionMs } from '@/lib/preferences/motion-ms';

/*
 * The app's own movements – one place for each kind, the same everywhere (the user, 2026-12-21:
 * „die ganzen Animationen müssten doch alle gleich funktionieren“). A place says only what moves
 * and when; how long (`/einstellungen` → Animationsdauer), its curve, its gap and the device's
 * „Bewegung reduzieren“ are settled here.
 *
 * - Aufklappen (fold): something grows from no height to its own and back, its gap to the one
 *   before growing and going with it – `Fold` around a block, `FoldMark` in a list's row or header.
 * - Gleiten (slide): a row goes to its new place in the list's order – `MovingGridListItem`,
 *   `useSlide` for what moves among such rows.
 * - Post's rows stand in a virtualizer (`MailInbox`): its layout places them, so they fold and
 *   slide through Motion's own props there – with this timing (`useMotionTiming`), the same look.
 * - Seite wechseln: Post's list slides sideways to another folder (`pageSlide`).
 * - The side bar's width glides by CSS, one step faster (`oneFaster`, `sideBarGlide`).
 */

/** As Post's rows have always moved: the one curve of the app's movements. */
export const MOTION_EASE = [0.32, 0.72, 0, 1] as const;

/** More rows than this coming or going at once (a list made anew): they just stand there. */
export const MOVING_AT_MOST = 20;

/** The movements' timing: as long as set, the one curve; `still` where the device asks for it. */
export function useMotionTiming() {
  const ms = useMotionMs();
  const still = useReducedMotion() ?? false;
  return {
    ms,
    still,
    transition: still ? { duration: 0 } : ({ duration: ms / 1000, ease: MOTION_EASE } as const),
    /** Seite wechseln (Post's list to another folder): half as long, easing out – 200 ms as it was. */
    pageSlide: still ? { duration: 0 } : ({ duration: ms / 2000, ease: 'easeOut' } as const),
  };
}

/** The gap the list or column keeps before a part (its flex `row-gap`), in px. */
const gapOf = (part: HTMLElement) =>
  parseFloat(getComputedStyle(part.parentElement ?? part).rowGap) || 0;

/** Its look closed: no height, nothing shown, the gap before it taken back. */
function setClosed(part: HTMLElement) {
  part.style.overflow = 'hidden';
  part.style.height = '0px';
  part.style.opacity = '0';
  part.style.marginTop = `${-gapOf(part)}px`;
}

/** Its look open: its own again. */
function setOpen(part: HTMLElement) {
  part.style.overflow = '';
  part.style.height = '';
  part.style.opacity = '';
  part.style.marginTop = '';
}

/**
 * Folds `part` open or closed as `open` changes – from where it stands to its end; at the first
 * show it stands as it is, or grows in (`appear`). `onClosed` once it has gone to no height.
 */
function useFold(
  partOf: () => HTMLElement | null,
  open: boolean,
  { appear = false, onClosed }: { appear?: boolean; onClosed?: () => void } = {},
) {
  const { ms, still } = useMotionTiming();
  const first = useRef(true);
  useLayoutEffect(() => {
    const part = partOf();
    if (!part) return;
    const firstShow = first.current;
    first.current = false;
    if (still || (firstShow && !(open && appear))) {
      if (open) setOpen(part);
      else {
        setClosed(part);
        if (!firstShow) onClosed?.();
      }
      return;
    }
    const timing = { duration: ms / 1000, ease: MOTION_EASE };
    const from = {
      height: part.getBoundingClientRect().height,
      opacity: Number(getComputedStyle(part).opacity),
      marginTop: parseFloat(getComputedStyle(part).marginTop) || 0,
    };
    // Grown in at the first show: from no height before the first frame is drawn.
    if (firstShow) {
      setClosed(part);
      from.height = 0;
      from.opacity = 0;
      from.marginTop = -gapOf(part);
    }
    part.style.overflow = 'hidden';
    let to = { height: 0, opacity: 0, marginTop: -gapOf(part) };
    if (open) {
      part.style.height = '';
      to = { height: part.scrollHeight, opacity: 1, marginTop: 0 };
      part.style.height = `${from.height}px`;
    }
    const run = animate(
      part,
      {
        height: [from.height, to.height],
        opacity: [from.opacity, to.opacity],
        marginTop: [from.marginTop, to.marginTop],
      },
      timing,
    );
    let finished = false;
    void run.then(() => {
      finished = true;
      if (open) setOpen(part);
      else onClosed?.();
    });
    return () => {
      // Cut short (turned again, or StrictMode's second run): the next run goes on from here.
      if (!finished) run.stop();
      if (firstShow && !finished) first.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on opening or closing only
  }, [open]);
}

/**
 * Aufklappen of a block among others in a column (a reply's draft, a group's rows): open, its
 * children; closed, no height and no gap. Its children stay while it closes, then go.
 */
export function Fold({
  open,
  className,
  children,
}: {
  open: boolean;
  className?: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  useFold(() => box.current, open, { onClosed: () => setShown(false) });
  return (
    <div ref={box} className={className}>
      {shown && children}
    </div>
  );
}

/**
 * Aufklappen of what it stands in, where that is not a part of its own: a list's row (`row`, the
 * one React Aria draws) or a header (`parent`). It folds that one as `open` changes; `appear` grows
 * it in as it comes.
 */
export function FoldMark({
  open = true,
  appear = false,
  of = 'row',
}: {
  open?: boolean;
  appear?: boolean;
  of?: 'row' | 'parent';
}) {
  const mark = useRef<HTMLSpanElement>(null);
  useFold(
    () =>
      of === 'row'
        ? (mark.current?.closest<HTMLElement>('[role="row"]') ?? null)
        : (mark.current?.parentElement ?? null),
    open,
    { appear },
  );
  return <span ref={mark} hidden />;
}

/** Gleiten of the row it stands in: from where it stood to its new place in the list's order. */
function SlideMark() {
  const { ms, still } = useMotionTiming();
  const mark = useRef<HTMLSpanElement>(null);
  const top = useRef<number | null>(null);
  useLayoutEffect(() => {
    const row = mark.current?.closest<HTMLElement>('[role="row"]');
    if (!row) return;
    const now = row.offsetTop;
    const was = top.current;
    top.current = now;
    if (still || was === null || was === now) return;
    animate(row, { y: [was - now, 0] }, { duration: ms / 1000, ease: MOTION_EASE });
  });
  return <span ref={mark} hidden />;
}

/**
 * shadcn's grid list row that moves (not in a virtualizer): grows in as it comes (`appear`),
 * shrinks away as it goes (`leave` – the list keeps it until then), and slides to a new place in
 * the list's order (`slide`; off where rows only fold, the flow moving them).
 *
 * Moved from inside the row, not as a motion row: React Aria draws the row apart from the part it
 * is given, so Motion's own row never reached it (the user, 2026-12-21).
 */
export function MovingGridListItem<T extends object>({
  appear = false,
  leave = false,
  slide = true,
  children,
  ...props
}: ComponentProps<typeof GridListItem<T>> & {
  appear?: boolean;
  leave?: boolean;
  slide?: boolean;
}) {
  const marks = (
    <>
      <FoldMark open={!leave} appear={appear} />
      {slide && <SlideMark />}
    </>
  );
  return (
    <GridListItem {...props}>
      {typeof children === 'function' ? (
        (state) => (
          <>
            {children(state)}
            {marks}
          </>
        )
      ) : (
        <>
          {children}
          {marks}
        </>
      )}
    </GridListItem>
  );
}

/** Motion's props for a part among sliding rows (a line between them): it slides as they do. */
export function useSlide() {
  const { transition, still } = useMotionTiming();
  return still ? {} : ({ layout: 'position', transition } as const);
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
  const now = { joined, came: new Set(came.length <= MOVING_AT_MOST ? came : []) };
  setWas(now);
  return now.came;
}
