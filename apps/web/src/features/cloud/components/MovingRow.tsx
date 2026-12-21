import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { GridListItem } from '@/components/ui/grid-list';
import { useMotionMs } from '@/lib/preferences/motion-ms';

/** shadcn's grid list row as a motion part. */
const MotionGridListItem = motion.create(GridListItem) as typeof GridListItem;

/** As Post's rows move (`MailInbox`): the same curve. */
const EASE = [0.32, 0.72, 0, 1] as const;

/** More rows than this coming at once (another workspace, a list made anew): they just stand. */
const COMING_AT_MOST = 20;

/**
 * A row of a list whose order changes by itself – a chat written in goes to the top (the user,
 * 2026-12-21): it slides to its new place, the others making room, and one that comes (`appear`)
 * grows into its place, as Post's mails do. Duration as set (`/einstellungen` → Animationsdauer);
 * where the device asks for stillness, it just stands there.
 */
export function MovingGridListItem<T extends object>({
  appear = false,
  leave = false,
  ...props
}: ComponentProps<typeof GridListItem<T>> & {
  appear?: boolean;
  /** Going: it shrinks away – the list keeps it until then (an area closed, `CommunityLayout`). */
  leave?: boolean;
}) {
  const ms = useMotionMs();
  const still = useReducedMotion();
  if (still) return <GridListItem {...props} />;
  return (
    <MotionGridListItem
      {...props}
      {...{
        layout: 'position',
        initial: appear ? { height: 0, opacity: 0 } : false,
        animate: leave ? { height: 0, opacity: 0 } : { height: 'auto', opacity: 1 },
        transition: { duration: ms / 1000, ease: EASE },
        style: { overflow: 'hidden' },
      }}
    />
  );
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
  const seen = useRef<ReadonlySet<string> | null>(null);
  const before = seen.current;
  const came = before ? keys.filter((key) => !before.has(key)) : [];
  useEffect(() => {
    seen.current = new Set(keys);
  });
  return new Set(came.length <= COMING_AT_MOST ? came : []);
}
