import { useRef, useState, type ComponentProps, type PointerEvent, type ReactNode } from 'react';
import { Button as ButtonPrimitive } from 'react-aria-components';
import { motion } from 'motion/react';
import { useRowSwipe, useSwipeWord, type SwipeSide } from '@/components/motion';
import { itemControlProps } from '@/components/ui/grid-list';
import { cn } from '@/lib/utils';

/*
 * shadcn has no row that is swiped: what is in a list's row (`GridListItem`), moved aside by a finger,
 * and in the room it leaves what can be done with it – React Aria's buttons, icon and word, as Apple's
 * Mail. The first of a side stands at the row's edge: swiped past half the row, it alone is there and
 * letting go does it. The movement is `useRowSwipe` (`components/motion.tsx`). A screen reader and the
 * keys do the same by the row's menu.
 */

export interface SwipeAction {
  /** One short word. */
  label: string;
  icon: ReactNode;
  tone: keyof typeof toneClass;
  /**
   * The row leaves the list by it: it goes on out, instead of back to its place. `'first'`: done only
   * once it is out – where the list drops the row at once, it would be gone half-way.
   */
  leaves?: boolean | 'first';
  /** `at`: under its button, where a menu it opens hangs. */
  onSelect: (at: { x: number; y: number }) => void;
}

const toneClass = {
  green: 'bg-accent-green text-white',
  blue: 'bg-accent-blue text-white',
  yellow: 'bg-accent-yellow text-black',
  red: 'bg-accent-red text-white',
};

/** How wide each action stands open, in rem: its word under its icon, or beside it. */
const ACTION_REM = { two: 5, one: 7 };
/** From this height (px) a row's middle may be out of sight: a long message. */
const TALL_PX = 240;
/** So far (px) from a tall row's edges its words stay. */
const WORD_ROOM = 20;

export function SwipeRow({
  lead,
  trail,
  lines,
  enabled,
  className,
  children,
}: {
  /** Swiped to the right, from the row's left edge on. */
  lead: readonly SwipeAction[];
  /** Swiped to the left, from the row's right edge on. */
  trail: readonly SwipeAction[];
  /** How high the row is: in a row of one line an action's word stands beside its icon. */
  lines: keyof typeof ACTION_REM;
  /** Not while its menu is open. */
  enabled: boolean;
  /** How the row's content stands in it. */
  className?: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const of = { lead, trail };
  // How far from its middle a tall row's words stand: where the finger is.
  const [aside, setAside] = useState(0);
  const onPointerDownCapture = ({ target, clientY }: PointerEvent<HTMLElement>) => {
    if (!box.current || (target as Element).closest('[data-swipe-actions]')) return;
    const { top, height } = box.current.getBoundingClientRect();
    const most = height < TALL_PX ? 0 : height / 2 - WORD_ROOM;
    setAside(Math.max(-most, Math.min(most, clientY - top - height / 2)));
  };
  const select = (side: SwipeSide, action: SwipeAction, from: Element | null, speed = 0) => {
    const { left = 0, bottom = 0 } = from?.getBoundingClientRect() ?? {};
    const act = () => action.onSelect({ x: left, y: bottom });
    // Flicked, it flies on at that speed.
    if (action.leaves === 'first') return swipe.goOut(side, speed, act);
    if (action.leaves) swipe.goOut(side, speed);
    else swipe.close(speed);
    act();
  };
  const swipe = useRowSwipe(box, {
    enabled,
    room: (side) =>
      of[side].length *
      ACTION_REM[lines] *
      (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16),
    onFar: (side, speed) => {
      const first = of[side][0];
      if (first) select(side, first, box.current, speed);
    },
  });
  const { side } = swipe;
  return (
    <motion.div
      ref={box}
      data-slot="swipe-row"
      {...swipe.pan}
      onPointerDownCapture={onPointerDownCapture}
      className={cn('relative flex min-w-0 flex-1 self-stretch', side && 'overflow-x-clip')}
    >
      <motion.div
        style={{ x: swipe.x }}
        className={cn('flex min-w-0 flex-1 items-center', className)}
      >
        {children}
      </motion.div>
      {side && (
        <motion.div
          data-swipe-actions
          {...itemControlProps}
          style={{ width: swipe.width }}
          className={cn(
            // A message of one line is lower than a button: over its edges then.
            'absolute top-1/2 flex h-full min-h-8 -translate-y-1/2 overflow-clip',
            side === 'lead' ? 'left-0' : 'right-0 flex-row-reverse',
          )}
        >
          {of[side].map((action, index) => (
            <motion.div
              key={action.label}
              style={{ flexGrow: index === 0 ? 1 : swipe.others }}
              className={cn(
                'flex min-w-0 basis-0 overflow-clip',
                side === 'lead' ? 'pr-1' : 'pl-1',
              )}
            >
              <ButtonPrimitive
                onPress={(event) => select(side, action, event.target)}
                className={cn(
                  'flex min-w-0 flex-1 items-center justify-center overflow-clip rounded-md text-xs font-medium whitespace-nowrap ring-ring/50 outline-none ring-inset focus-visible:ring-[3px] [&_svg]:size-5 [&_svg]:shrink-0',
                  toneClass[action.tone],
                )}
              >
                <ActionWord
                  swipe={swipe}
                  index={index}
                  count={of[side].length}
                  aside={aside}
                  className={cn(
                    'flex items-center',
                    lines === 'two' ? 'flex-col gap-1' : 'gap-1.5',
                  )}
                >
                  {action.icon}
                  {action.label}
                </ActionWord>
              </ButtonPrimitive>
            </motion.div>
          ))}
        </motion.div>
      )}
    </motion.div>
  );
}

/**
 * A row pushed over to a side by a finger, as it is – no action uncovered beside it (a new group's
 * people, between „Team“ and „Ausgewählt“; the user, 2026-12-26). Done once it is out (`leaves`), or
 * at once and the row goes back to its place.
 */
export function PushRow({
  onRight,
  onLeft,
  leaves,
  className,
  children,
}: {
  /** Pushed to the right; without it the row does not go there. */
  onRight?: (() => void) | undefined;
  onLeft?: (() => void) | undefined;
  leaves: boolean;
  className?: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const of = { lead: onRight, trail: onLeft };
  const swipe = useRowSwipe(box, {
    enabled: true,
    push: true,
    room: (side) => (of[side] ? (box.current?.offsetWidth ?? 0) : 0),
    onFar: (side, speed) => {
      if (leaves) return swipe.goOut(side, speed, of[side]);
      swipe.close();
      of[side]?.();
    },
  });
  return (
    <motion.div
      ref={box}
      data-slot="push-row"
      {...swipe.pan}
      className={cn('flex min-w-0 flex-1 self-stretch', swipe.side && 'overflow-x-clip')}
    >
      <motion.div
        style={{ x: swipe.x }}
        className={cn('flex min-w-0 flex-1 items-center', className)}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}

/** Icon and word, there only as far as their action is wide enough for them. */
function ActionWord({
  swipe,
  index,
  count,
  aside,
  ...props
}: Omit<ComponentProps<typeof motion.span>, 'style'> & {
  swipe: Parameters<typeof useSwipeWord>[0];
  index: number;
  count: number;
  aside: number;
}) {
  return <motion.span style={{ ...useSwipeWord(swipe, { index, count }), y: aside }} {...props} />;
}
