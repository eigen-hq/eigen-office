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
  children,
  ...props
}: ComponentProps<typeof GridListItem<T>> & {
  appear?: boolean;
  /** Going: it shrinks away – the list keeps it until then (an area closed, `CommunityLayout`). */
  leave?: boolean;
}) {
  const motion = <RowMotion appear={appear} leave={leave} />;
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
function RowMotion({ appear, leave }: { appear: boolean; leave: boolean }) {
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
    // At no height before the first frame is drawn – never a flash at its full height first.
    row.style.overflow = 'hidden';
    row.style.height = '0px';
    row.style.opacity = '0';
    const run = animate(row, { height: [0, height], opacity: [0, 1] }, timing);
    let finished = false;
    const done = () => {
      row.style.height = '';
      row.style.overflow = '';
      row.style.opacity = '';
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
    const run = animate(row, { height: 0, opacity: 0 }, timing);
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
    if (still || was === null || was === now) return;
    animate(row, { y: [was - now, 0] }, timing);
  });
  return <span ref={mark} hidden />;
}

/**
 * What stands in a list's row that is not one of its rows (a header's line): grows in (`appear`)
 * and shrinks away (`leave`) as the rows beside it (`MovingGridListItem`).
 */
export function MovingFold({
  appear = false,
  leave = false,
  className,
  children,
}: {
  appear?: boolean;
  leave?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const ms = useMotionMs();
  const still = useReducedMotion();
  if (still) return <div className={className}>{children}</div>;
  return (
    <motion.div
      initial={appear ? { height: 0, opacity: 0 } : false}
      animate={leave ? { height: 0, opacity: 0 } : { height: 'auto', opacity: 1 }}
      transition={{ duration: ms / 1000, ease: EASE }}
      style={{ overflow: 'hidden' }}
      className={className}
    >
      {children}
    </motion.div>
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
