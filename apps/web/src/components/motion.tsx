import {
  Component,
  createContext,
  createRef,
  use,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  AnimatePresence,
  animate,
  cancelFrame,
  frame as motionFrame,
  motion,
  useMotionValue,
  useIsPresent,
  usePresence,
  useReducedMotion,
  useSpring,
  useTransform,
  type PanInfo,
} from 'motion/react';
import { SharedElement } from 'react-aria-components';
import { GridListItem, SELECT_ID } from '@/components/ui/grid-list';
import { cn } from '@/lib/utils';
import type { AccentColor } from '@slider/shared';
import { PaperPlaneRightIcon } from '@phosphor-icons/react';
import { accentColor } from '@/lib/accent';
import { rowHeightClass } from '@/lib/page-row';
import { motionMs, oneFaster, useMotionMs } from '@/lib/preferences/motion-ms';
import { NARROW_QUERY } from '@/lib/narrow-query';
import { atRest, cancelPress, LONG_PRESS_SLOP, seenOf } from '@/lib/press';
import { useMediaQuery } from '@/hooks/use-media-query';

/*
 * The app's own movements – one place for each kind, the same everywhere (the user, 2026-12-21:
 * „die ganzen Animationen müssten doch alle gleich funktionieren“). A place says only what moves
 * and when; how long („Einstellungen“ → Animationsdauer), its curve, its gap and the device's
 * „Bewegung reduzieren“ are settled here.
 *
 * - Aufklappen (fold): something grows from no height to its own and back, its gap to the one
 *   before growing and going with it – `Fold` around a block, `FoldMark` in a list's row or header.
 * - Wort aufklappen: a word beside its icon grows from no width to its own and back (`WordFold`).
 * - Gruppe aufklappen: buttons of a bar that belong to what is picked in it, the same way (`GroupFold`).
 * - Icon wechseln: a button that turns into another one changes its icon in place (`IconSwitch`).
 * - Punkt aufgehen: the dot on an icon's corner grows to its number and back (`DotGrow`).
 * - Ordner aufklappen: a folder's flap goes down and the files in it rise, and back (`FolderPart`).
 * - Neigen: a file's picture turns towards the pointer over it, and back (`PointerTilt`).
 * - Aus dem Ordner: opened, the files that peeked out of a folder's tile go from there to their own
 *   tiles in it (`takeOut`, `useTakenOut`); back out of it they go into its tile again
 *   (`useLeftFiles`, `usePutBack`).
 * - Auflösen: moved elsewhere or deleted, a file gets smaller, blurs and is gone, then the others in its
 *   list move up (`dissolve`). Peeking out of the folder it now lies in, it comes there the other way
 *   round (`usePeekCame`).
 * - Gleiten (slide): a row goes to its new place in the list's order – `MovingGridListItem`,
 *   `useSlide` for what moves among such rows.
 * - Post's rows stand in a virtualizer (`MailInbox`): its layout places them, so they fold through
 *   Motion's own props there (`useRowFoldProps`) and slide by the places it tells (`useRowsSlide`) –
 *   with this timing, the same look.
 * - Umbrechen: rows turning from one line to two or back – each goes to its new place and height,
 *   the parts in it (`data-part`) to theirs, what only one of the two has fades (`useReflow`).
 * - Tab wechseln: what stands under a row of tabs goes out to one side as the next tab's comes in
 *   from the other – one part for all of them (`TabSlide`; a page's: `CloudPage`'s `tab`).
 * - Seiten schieben: a phone's whole page comes in over the last one and goes off again, as in its
 *   own apps – which way is `app/page-moves.ts`, the movement itself index.css (the browser moves
 *   pictures of the pages, a view transition); as long as set, with this file's curve.
 * - Anruf vergrößern: a call's pictures and buttons go from the head of its conversation to their places
 *   on its own page and back, on every device – also `app/page-moves.ts` and index.css (`movingPart`).
 * - Wischen: a part comes in from one side and goes out to the other (`useWipe`) – in a list
 *   only what is in its rows (`WipeInFrames`, `useFrameWipe`).
 * - Liste wechseln: a page's list for another place's – column by column, each in its own frame; the
 *   first one, or one after an empty place, just stands there, and before an empty place it folds
 *   up (`ListSwitch`, `WipeRow`).
 * - Seitenleiste: its width glides, one step faster than the rest (`useGlide`, `GLIDE_CLASS`); a
 *   column beside the page gliding to no width and back the same way (`useGlideOpen`); a button of
 *   the bar that has another place folded goes there with it (`GlideInBar`).
 * - Grund gleiten: the black ground of the side bar's open place goes to the one opened next, as a
 *   tab's (`GroundSlide`, `groundColorClass`, timed by `useGroundSlide`).
 * - Leiste falten: a phone's bar folds to a circle as one scrolls down, the search over it coming
 *   down beside it, and back (`BarFoldMove`; what goes where is `components/ui/bottom-nav.tsx`).
 * - Hereingleiten: a `SidePanel` comes in from its edge and goes back out there
 *   (`usePanelSlide`); it stands in a `PanelPresence`, which keeps it while it goes
 *   (`usePanelStay`).
 * - Hervorgleiten: a column over the page comes out from behind the side bar and goes back there
 *   (`useSlideFromBar`).
 * - Hinauswischen: that panel follows a swipe sideways, out and back in, a phone's sheet the finger
 *   down (`usePanelSwipe`).
 * - Zeile wischen: a list's row follows a finger sideways and uncovers what can be done with it
 *   (`useRowSwipe`; how that looks is `components/ui/swipe-row.tsx`).
 * - Halten: what a finger holds goes down under it until its menu opens (`holdDown`).
 * - Abheben: then it comes up out of the page, which blurs behind it while the menu is there (`liftOut`).
 * - Mit der Tastatur: a phone's page goes to its place over the keyboard as one movement, as that
 *   comes up, and back (`glideWithKeyboard`, `WITH_KEYBOARD`).
 * - Kopf (`glideHead`): on a phone it goes up with the list, by the scrolling itself (`useHeadRide`);
 *   on another tab, whose list stands elsewhere, it glides there.
 * - Platz machen: a list at its end gets room to scroll on, for the menu under its last rows, and glides
 *   back as that closes (`makeRoom`).
 * - Blättern: pages side by side – the calendar's – glide on to the next from where a swipe let go,
 *   at the speed it had, or a whole page for a button or a key (`useStripGlide`).
 * - Weg zeigen: a sign goes twice the way a finger can take, as that becomes possible (`WayHint`).
 * - Ausweichen: a page's head moves its buttons beside a side panel as that slides in (`useStepAside`).
 * - Überblenden: one look fading into another – a banner's light and dark picture (`useFade`), one
 *   page's banner for the next one's (`FadeSwitch`).
 * - Laden: shadcn's `Spinner`, only for downloads and the AI.
 *
 * The motion catalog (`styles/motion-catalog.test.ts`) allows motion in this file only.
 */

/**
 * The one curve of the app's movements: Tailwind's own (its `transition-*`), so half the way takes a
 * third of the time set. The one before (0.32, 0.72, 0, 1) was half there after a sixth and stood
 * nearly still for the rest – a long time set looked as short as a small one (the user, 2026-12-23).
 */
const MOTION_EASE = [0.4, 0, 0.2, 1] as const;
/** The same for CSS and the browser's own animations. */
const MOTION_EASE_CSS = `cubic-bezier(${MOTION_EASE.join(', ')})`;

/** More rows than this coming or going at once (a list made anew): they just stand there. */
export const MOVING_AT_MOST = 20;

/**
 * When rows folded away (`leave`) may be taken out of their list: a little after their time, for they
 * set off only once drawn – on a slow device they still stood, and all under them jumped up. Folded
 * they take no room, so the wait is not seen.
 */
export const foldedAfter = (ms: number) => ms + 200;

/** The movements' timing: as long as set, the one curve; `still` where the device asks for it. */
export function useMotionTiming() {
  const ms = useMotionMs();
  const still = useReducedMotion() ?? false;
  return {
    ms,
    still,
    transition: still ? { duration: 0 } : ({ duration: ms / 1000, ease: MOTION_EASE } as const),
  };
}

/** The gap the list or column keeps before a part (its flex `row-gap`), in px. */
const gapOf = (part: HTMLElement) =>
  parseFloat(getComputedStyle(part.parentElement ?? part).rowGap) || 0;

/**
 * Cut off while it folds: `clip`, not `hidden` – that one still scrolls by script, so the field
 * focused in a reply opening pushed its words up at once and they slid down again as it grew,
 * where every other Fold's stand still (the user, 2026-12-23).
 */
const CUT = 'clip';

/** Its look closed: no height, nothing shown, the gap before it taken back. */
function setClosed(part: HTMLElement) {
  part.style.overflow = CUT;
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
  {
    appear = false,
    rises = false,
    onClosed,
  }: { appear?: boolean; rises?: boolean; onClosed?: () => void } = {},
) {
  const { still, transition } = useMotionTiming();
  const tabs = use(InTab);
  const first = useRef(true);
  const last = useRef(open);
  useLayoutEffect(() => {
    const part = partOf();
    if (!part) return;
    // Turned while it still grew in: that is a closing like any other, not its first show again. Taken
    // for one, it never said `onClosed` – „Fertig“ pressed at once left the side bar's places dead.
    const turned = last.current !== open;
    last.current = open;
    const firstShow = first.current && !turned;
    first.current = false;
    // Already where it goes (StrictMode's second run of the first show): nothing to fold. It
    // measured the rows before React Aria drew them and grew from no height – Aufgaben unfolded at
    // every visit, in development only (2026-12-21).
    if (!firstShow && part.style.height === (open ? '' : '0px')) {
      // Turned before the first frame gave it a height: closed already.
      if (turned && !open) onClosed?.();
      return;
    }
    // With another tab's page it comes in from the side, nothing in it unfolds (`TabSlide`).
    if (still || (firstShow && (!(open && appear) || tabComes(tabs)))) {
      if (open) setOpen(part);
      else {
        setClosed(part);
        if (!firstShow) onClosed?.();
      }
      return;
    }
    const box = part.getBoundingClientRect();
    const from = {
      // Closing: from as far as the window shows it, as it opens (below) – a long list would shrink
      // unseen under the window first.
      height: open ? box.height : Math.min(box.height, Math.max(0, window.innerHeight - box.top)),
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
    part.style.overflow = CUT;
    const to = { height: 0, opacity: open ? 1 : 0, marginTop: open ? 0 : -gapOf(part) };
    // Opening: towards its height as it is at each frame, not as measured at the start – what is
    // in it may still come (a reply's format bar and buttons a render later) and it jumped by that
    // at the end (the user, 2026-12-21). With a height set and cut off, `scrollHeight` is what it
    // holds.
    const run = animate(0, 1, {
      ...transition,
      onUpdate: (done) => {
        // Opening: as far as the window shows it – a long list (Post) unfolds at the pace of a
        // short one, the rest below the window comes with the end.
        // One that rises is always at the window's foot: what is under its top is only as high as it is.
        const height = !open
          ? to.height
          : rises
            ? part.scrollHeight
            : Math.min(
                part.scrollHeight,
                Math.max(0, window.innerHeight - part.getBoundingClientRect().top),
              );
        part.style.height = `${from.height + (height - from.height) * done}px`;
        part.style.opacity = rises ? '' : String(from.opacity + (to.opacity - from.opacity) * done);
        part.style.marginTop = `${from.marginTop + (to.marginTop - from.marginTop) * done}px`;
      },
    });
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
 * children; closed, no height and no gap. Its children stay while it closes, then go. `appear`:
 * open at its first show, it unfolds from the top – for what one just asked for, never a page's list
 * as the page opens: that stands at once (the user, 2026-12-26). `onClosed`: once it has gone to no
 * height. `rises`: it stands at the page's foot and comes up from the window's edge, what is over it
 * going up with it – as a phone's camera does, so without a fade. `waits`: open, but what is in it is
 * not drawn yet – it is there already, folded, and unfolds as that ends, never empty.
 */
export function Fold({
  open,
  waits = false,
  appear = false,
  rises = false,
  onClosed,
  className,
  children,
}: {
  open: boolean;
  waits?: boolean;
  appear?: boolean;
  rises?: boolean;
  onClosed?: () => void;
  className?: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const unfolds = open && !waits;
  const [shown, setShown] = useState(open);
  const [unfolded, setUnfolded] = useState(unfolds);
  if (open && !shown) setShown(true);
  if (unfolds && !unfolded) setUnfolded(true);
  // Closed while it still waited: nothing to fold.
  if (!open && shown && !unfolded) setShown(false);
  useFold(() => box.current, unfolds, {
    appear,
    rises,
    onClosed: () => {
      setShown(false);
      setUnfolded(false);
      onClosed?.();
    },
  });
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
        : boxOf(mark.current?.parentElement ?? null),
    open,
    { appear },
  );
  return <span ref={mark} hidden />;
}

/**
 * Wort aufklappen: the word beside an icon, from no width to its own and back, its gap to the icon
 * (shadcn's `gap-1.5`) and its look with it – the picked one of a row that names only that one
 * (`SegmentedControl`, the user, 2026-12-24). It stays in the page while closed: it names the button.
 */
export function WordFold({ open, children }: { open: boolean; children: ReactNode }) {
  const { ms, still } = useMotionTiming();
  return (
    <span
      className={cn(
        'grid overflow-x-clip transition-[grid-template-columns,margin,opacity]',
        open ? 'grid-cols-[1fr]' : '-ml-1.5 grid-cols-[0fr] opacity-0',
      )}
      style={{
        transitionDuration: `${still ? 0 : ms}ms`,
        transitionTimingFunction: MOTION_EASE_CSS,
      }}
    >
      <span className="min-w-0">{children}</span>
    </span>
  );
}

/**
 * Gruppe aufklappen: buttons in a bar that belong to what is picked there (a page's tools: colour,
 * size; the user, 2026-12-25), from no width to their own and back as `WordFold`, the bar's gap
 * (`gap-1`) going with them – what stays beside them moves over. Closed, they are gone; on their way
 * out nothing in them can be pressed.
 */
export function GroupFold({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {open && <FoldingGroup key="group">{children}</FoldingGroup>}
    </AnimatePresence>
  );
}

function FoldingGroup({ children }: { children: ReactNode }) {
  const { transition } = useMotionTiming();
  const isPresent = useIsPresent();
  const closed = { width: 0, marginLeft: '-0.25rem', opacity: 0, overflowX: 'clip' } as const;
  return (
    <motion.div
      inert={!isPresent}
      // As high as its row: a line in it is.
      className="shrink-0 self-stretch"
      initial={closed}
      // Cut only as it moves: a focus ring reaches past its edge.
      animate={{
        width: 'auto',
        marginLeft: '0rem',
        opacity: 1,
        transitionEnd: { overflowX: 'visible' },
      }}
      exit={closed}
      transition={transition}
    >
      <div className="flex h-full w-max items-center gap-1">{children}</div>
    </motion.div>
  );
}

/**
 * Icon wechseln: a button that turns into another one in its place (the mic beside a message's field into
 * „Senden“; the user, 2026-12-25) – the icon there gets smaller, blurs and is gone as the next one
 * comes the other way round, both in the same spot. `at`: which icon; at the first show it just stands.
 */
export function IconSwitch({ at, children }: { at: string; children: ReactNode }) {
  const { transition } = useMotionTiming();
  const gone = { opacity: 0, scale: 0.4, filter: 'blur(4px)' };
  return (
    <span className="grid place-items-center">
      <AnimatePresence initial={false}>
        <motion.span
          key={at}
          className="col-start-1 row-start-1 flex"
          initial={gone}
          animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
          exit={gone}
          transition={transition}
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/**
 * Punkt aufgehen: the dot on an icon's corner grows to the number in it and back (`IconDot`, the user,
 * 2026-12-24) – under the pointer or with the keyboard on its row (a `group/menu-button`), or `open`
 * for good. Dot and number are in `--dot` all the time, hovered or picked (the user, 2026-12-24).
 * The number is as large as `CountBadge` (20px, shadcn's badge). Without a number it stays a dot. It
 * comes from nothing and goes back to it (`shown`); there at the first show, it just stands.
 */
export function DotGrow({
  shown,
  open,
  className,
  style,
  children,
  ...props
}: ComponentProps<'span'> & { shown: boolean; open: boolean }) {
  const { ms, still } = useMotionTiming();
  const timing = {
    transitionDuration: `${still ? 0 : ms}ms`,
    transitionTimingFunction: MOTION_EASE_CSS,
  };
  const grows = children !== undefined && !open;
  return (
    <span
      {...props}
      className={cn(
        'grid items-center overflow-hidden rounded-full transition-[grid-template-columns,min-width,height,top,scale] bg-(--dot)',
        !shown && 'scale-0',
        open ? '-top-1 h-5 min-w-5 grid-cols-[1fr]' : 'top-0.5 h-2 min-w-2 grid-cols-[0fr]',
        grows &&
          'group-hover/menu-button:-top-1 group-focus-visible/menu-button:-top-1 group-hover/menu-button:h-5 group-hover/menu-button:min-w-5 group-hover/menu-button:grid-cols-[1fr] group-focus-visible/menu-button:h-5 group-focus-visible/menu-button:min-w-5 group-focus-visible/menu-button:grid-cols-[1fr]',
        className,
      )}
      style={{ ...timing, ...style }}
    >
      {children !== undefined && (
        <span
          className={cn(
            'flex min-w-0 justify-center overflow-hidden transition-opacity',
            grows &&
              'opacity-0 group-hover/menu-button:opacity-100 group-focus-visible/menu-button:opacity-100',
          )}
          style={timing}
        >
          <span className="px-1">{children}</span>
        </span>
      )}
    </span>
  );
}

/**
 * Ordner aufklappen: a part of a folder's tile – its flap by its outline (`cut`), a file peeking out
 * by its place (`move`), each shut and open – under the pointer on the tile (a `group`), and `open`
 * for good, picked or with something dragged over it (the user, 2026-12-25). An outline, never a tilt
 * in 3D: Chrome draws frosted glass wrong in one, and the flap stood out over the tile's edge.
 */
export function FolderPart({
  open,
  cut,
  move,
  className,
  style,
  ...props
}: ComponentProps<'span'> & {
  open: boolean;
  cut?: { shut: string; open: string };
  move?: { shut: string; open: string };
}) {
  const { ms, still } = useMotionTiming();
  return (
    <span
      {...props}
      className={cn(
        'transition-[clip-path,transform]',
        open
          ? '[clip-path:var(--cut-open)] [transform:var(--move-open)]'
          : '[clip-path:var(--cut-shut)] [transform:var(--move-shut)] group-hover:[clip-path:var(--cut-open)] group-hover:[transform:var(--move-open)]',
        className,
      )}
      style={
        {
          '--cut-shut': cut?.shut ?? 'none',
          '--cut-open': cut?.open ?? 'none',
          '--move-shut': move?.shut ?? 'none',
          '--move-open': move?.open ?? 'none',
          transitionDuration: `${still ? 0 : ms}ms`,
          transitionTimingFunction: MOTION_EASE_CSS,
          ...style,
        } as CSSProperties
      }
    />
  );
}

/** How far a picture turns with the pointer at its edge, in degrees, and how far away one looks from, in px. */
const TILT = { most: 7, from: 800 };

/**
 * Neigen (the user, 2026-12-25): what is in it turns under the pointer, the side it is over coming
 * nearer – flat with the pointer in the middle and once it is gone. The frame it is felt on stands
 * still, so the edge does not run away from the pointer. Not for a finger: that has no hover.
 */
export function PointerTilt({ children }: { children: ReactNode }) {
  const { ms, still } = useMotionTiming();
  const spring = { visualDuration: ms / 1000, bounce: 0 };
  const rotateX = useSpring(0, spring);
  const rotateY = useSpring(0, spring);
  // Flat it has no transform at all: with one, a file coming out of its folder (`useTakenOut`) would
  // go behind the tiles after it.
  const transform = useTransform([rotateX, rotateY], ([x = 0, y = 0]: number[]) =>
    x === 0 && y === 0 ? 'none' : `perspective(${TILT.from}px) rotateX(${x}deg) rotateY(${y}deg)`,
  );
  const flat = () => {
    rotateX.set(0);
    rotateY.set(0);
  };
  const follow = (event: ReactPointerEvent<HTMLElement>) => {
    if (still || event.pointerType === 'touch') return;
    const box = event.currentTarget.getBoundingClientRect();
    // From the middle to an edge: 0 to 1, to the left and up -1.
    const x = ((event.clientX - box.left) / box.width) * 2 - 1;
    const y = ((event.clientY - box.top) / box.height) * 2 - 1;
    rotateX.set(y * TILT.most);
    rotateY.set(-x * TILT.most);
  };
  return (
    // Dragged, the pointer is the browser's: no more moves, it lies flat again.
    <div onPointerMove={follow} onPointerLeave={flat} onPointerCancel={flat}>
      <motion.div style={{ transform }}>{children}</motion.div>
    </div>
  );
}

/** How a file peeking out of a folder lay in the window: the middle of its upper edge, its width, its turn. */
interface Lay {
  x: number;
  y: number;
  width: number;
  angle: number;
  /** The newest lies in front, on the way too. */
  level: number;
}
/** What peeked out of the folder just opened. Beside the components: its page is gone as the next one comes. */
let takenOut: { at: number; files: Map<string, Lay> } | null = null;
/** Later than this (its list took long to load) the files just stand there. */
const TAKEN_OUT_MS = 1000;
/** So much of a file the flap hid, at the bottom: uncovered on the way. */
const BEHIND_FLAP = '45%';

/**
 * Aus dem Ordner (the user, 2026-12-25): said as a folder or an area opens, before its page comes –
 * where the files peeking out of its tile lie (`data-peeks-of`, `data-peek`). Not shown as a tile:
 * nothing. Not on a phone: there the whole page moves („Seiten schieben“).
 */
export function takeOut(folder: string) {
  takenOut = null;
  if (window.matchMedia(NARROW_QUERY).matches) return;
  const tile = document.querySelector(`[data-peeks-of="${CSS.escape(folder)}"]`);
  const files = new Map<string, Lay>();
  for (const sheet of tile?.querySelectorAll<HTMLElement>('[data-peek]') ?? []) {
    const box = sheet.getBoundingClientRect();
    const { a, b } = new DOMMatrix(getComputedStyle(sheet).transform);
    const angle = Math.atan2(b, a);
    const up = sheet.offsetHeight / 2;
    files.set(sheet.dataset.peek ?? '', {
      x: box.left + box.width / 2 + Math.sin(angle) * up,
      y: box.top + box.height / 2 - Math.cos(angle) * up,
      width: sheet.offsetWidth,
      angle,
      level: files.size + 1,
    });
  }
  if (files.size > 0) takenOut = { at: performance.now(), files };
}

/**
 * The picture of a file's tile (its `ref`): it comes from where it peeked out of the folder just
 * opened (`takeOut`), everything else in there just stands. The tile itself moves, no copy of it: it
 * ends in its place whatever loads meanwhile.
 */
export function useTakenOut(file: string) {
  const { ms, still } = useMotionTiming();
  return useCallback(
    (picture: HTMLElement | null) => {
      const from = takenOut;
      if (!picture || still || !from?.files.has(file)) return;
      if (performance.now() - from.at > TAKEN_OUT_MS) return;
      let run: Animation | undefined;
      // Before it is drawn, but once the page's head has its height.
      const frame = requestAnimationFrame(() => {
        const lay = from.files.get(file);
        from.files.delete(file);
        const to = picture.getBoundingClientRect();
        if (!lay || to.width === 0 || to.bottom < 0 || to.top > window.innerHeight) return;
        const way = `translate(${lay.x - to.left - to.width / 2}px, ${lay.y - to.top}px)`;
        const both = { transformOrigin: '50% 0', zIndex: lay.level };
        run = picture.animate(
          [
            {
              ...both,
              transform: `${way} rotate(${lay.angle}rad) scale(${lay.width / to.width})`,
              clipPath: `inset(0 0 ${BEHIND_FLAP} 0 round var(--radius-lg))`,
            },
            {
              ...both,
              transform: 'translate(0, 0) rotate(0rad) scale(1)',
              clipPath: 'inset(0 0 0% 0 round var(--radius-lg))',
            },
          ],
          { duration: ms, easing: MOTION_EASE_CSS },
        );
      });
      return () => {
        cancelAnimationFrame(frame);
        run?.cancel();
      };
    },
    [file, ms, still],
  );
}

/** Where the files' pictures stood in the list just left, by file. Beside the components, as `takenOut`. */
const leftFiles = new Map<string, { box: DOMRect; at: number }>();

/**
 * Zurück in den Ordner (the user, 2026-12-25): a list of files, on its page going – where the pictures
 * of its tiles stand (`data-file-picture`), for the tile of the folder they lie in (`usePutBack`).
 */
export function useLeftFiles() {
  // As a layout effect ends its page still stands.
  useLayoutEffect(
    () => () => {
      const at = performance.now();
      for (const [file, left] of leftFiles) if (at - left.at > TAKEN_OUT_MS) leftFiles.delete(file);
      if (window.matchMedia(NARROW_QUERY).matches) return;
      for (const picture of document.querySelectorAll<HTMLElement>('[data-file-picture]')) {
        const box = picture.getBoundingClientRect();
        if (box.width === 0 || box.bottom < 0 || box.top > window.innerHeight) continue;
        // Added to what is there: in development React ends and starts an effect once more, on the
        // page that comes.
        leftFiles.set(picture.dataset.filePicture ?? '', { box, at });
      }
    },
    [],
  );
}

/**
 * What a folder's tile shows (its `ref`): the files peeking out of it come from where they stood in
 * that folder, just left (`useLeftFiles`), over the other tiles and in behind its flap.
 */
export function usePutBack() {
  const { ms, still } = useMotionTiming();
  return useCallback(
    (folder: HTMLElement | null) => {
      if (!folder || still || leftFiles.size === 0) return;
      const runs: Animation[] = [];
      const timing = { duration: ms, easing: MOTION_EASE_CSS };
      // Before it is drawn, but once the page's head has its height.
      const frame = requestAnimationFrame(() => {
        const at = folder.getBoundingClientRect();
        if (at.bottom < 0 || at.top > window.innerHeight) return;
        for (const sheet of folder.querySelectorAll<HTMLElement>('[data-peek]')) {
          const file = sheet.dataset.peek ?? '';
          const left = leftFiles.get(file);
          leftFiles.delete(file);
          if (!left || performance.now() - left.at > TAKEN_OUT_MS) continue;
          const { box } = left;
          const now = sheet.getBoundingClientRect();
          const { e, f } = new DOMMatrix(getComputedStyle(sheet).transform);
          // The middle of its upper edge as laid out, before it is turned.
          const x = now.left + now.width / 2 - e;
          const y = now.top + now.height / 2 - f - sheet.offsetHeight / 2;
          const scale = box.width / sheet.offsetWidth;
          const cut = Math.max(0, 1 - box.height / (sheet.offsetHeight * scale)) * 100;
          runs.push(
            sheet.animate(
              [
                {
                  transformOrigin: '50% 0',
                  transform: `translate(${box.left + box.width / 2 - x}px, ${box.top - y}px) scale(${scale})`,
                  clipPath: `inset(0 0 ${cut}% 0 round var(--radius-lg))`,
                },
                // Where it goes is its own look, open or shut; past its edges: its shadow.
                { clipPath: 'inset(-2rem -2rem -2rem -2rem round 2rem)' },
              ],
              timing,
            ),
          );
        }
        // The folder over the tiles beside it as long as they are on their way.
        const tile = folder.parentElement;
        if (runs.length > 0 && tile)
          runs.push(tile.animate([{ zIndex: 1 }, { zIndex: 1 }], timing));
      });
      return () => {
        cancelAnimationFrame(frame);
        for (const run of runs) run.cancel();
      };
    },
    [ms, still],
  );
}

/** How far a file has shrunk and blurred as it is gone; a wide row shrinks to its name, not to its middle. */
const DISSOLVED = { opacity: 0, filter: 'blur(8px)', scale: '0.7' };
const DISSOLVES_TO = 'min(50%, 4rem) 50%';
/** A dialog that has not gone by then: it goes on all the same. */
const DIALOG_GONE_MS = 1000;
/** So long the list has to let go of them. */
const LET_GO_MS = 300;
/** The others' way up, by name: a next one deleted meanwhile sends them on from where they are. */
const MOVES_UP = 'moves-up';

/** A list's items by their key, where they stand. */
const standingItems = (lists: Iterable<Element>) => {
  const items = new Map<string, { element: HTMLElement; box: DOMRect }>();
  for (const list of lists)
    for (const element of list.querySelectorAll<HTMLElement>('[role="row"][data-key]'))
      items.set(element.dataset.key ?? '', { element, box: element.getBoundingClientRect() });
  return items;
};

/**
 * Auflösen (the user, 2026-12-25): files moved elsewhere or deleted, one stays where one is. One after
 * the other, so each is seen: the dialog it was said in goes, the folder stands a moment as it was, the files
 * get smaller, blur and are gone, and only then their list lets go of them (`letGo`) and the others
 * move up to their new places. `ids`: those that do leave the list shown – none of them there: `letGo`
 * at once. Timers, not frames: with the window out of sight it is done all the same.
 */
export function dissolve(ids: readonly string[], letGo: () => void) {
  const find = () =>
    ids.flatMap(
      (id) => document.querySelector<HTMLElement>(`[${SELECT_ID}="${CSS.escape(id)}"]`) ?? [],
    );
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || find().length === 0) {
    letGo();
    return;
  }
  const ms = motionMs();
  const easing = MOTION_EASE_CSS;
  const asked = performance.now();
  const seen = ({ top, bottom }: DOMRect) => bottom > 0 && top < window.innerHeight;

  const moveUp = (going: HTMLElement[], runs: Animation[]) => {
    const lists = new Set(
      going.flatMap((item) => item.closest<HTMLElement>('[role="grid"]') ?? []),
    );
    const stood = standingItems(lists);
    const emptied = stood.size === going.length;
    if (emptied) for (const list of lists) list.dataset.dissolved = '';
    letGo();
    const said = performance.now();
    const step = () => {
      // Its list folding up behind the last one (`ListSwitch`) still has it for a moment.
      const listed = going.some((item) => item.isConnected && !item.closest('[inert]'));
      if (listed && performance.now() - said < LET_GO_MS) {
        requestAnimationFrame(step);
        return;
      }
      // Still there after all: seen again.
      if (listed) {
        for (const run of runs) run.cancel();
        for (const list of lists) delete list.dataset.dissolved;
      }
      for (const { element } of standingItems(lists).values())
        for (const run of element.getAnimations()) if (run.id === MOVES_UP) run.cancel();
      for (const [key, { element, box }] of standingItems(lists)) {
        const was = stood.get(key)?.box;
        if (!was || (!seen(was) && !seen(box))) continue;
        const [x, y] = [was.left - box.left, was.top - box.top];
        if (x || y)
          element.animate(
            { transform: [`translate(${x}px, ${y}px)`, 'none'] },
            { id: MOVES_UP, duration: ms, easing },
          );
      }
    };
    requestAnimationFrame(step);
  };

  const go = () => {
    const going = find();
    // Those out of sight just go: hundreds of them blurring cost the ones one sees their frames.
    const shown = going.filter((item) => seen(item.getBoundingClientRect()));
    const runs = shown.map((item) =>
      item.animate(
        [
          { opacity: 1, filter: 'blur(0)', scale: '1', transformOrigin: DISSOLVES_TO },
          // Its blur is seen before it has faded.
          { opacity: 0.75, offset: 0.6 },
          { ...DISSOLVED, transformOrigin: DISSOLVES_TO },
        ],
        { duration: ms, easing, fill: 'forwards' },
      ),
    );
    setTimeout(() => moveUp(going, runs), ms);
  };

  const wait = () => {
    const covered = document.querySelector(
      '[data-slot="dialog-overlay"], [data-slot="alert-dialog-overlay"]',
    );
    if (covered && performance.now() - asked < DIALOG_GONE_MS) setTimeout(wait, 16);
    else setTimeout(go, performance.now() - asked < 16 ? 0 : ms / 2);
  };
  wait();
}

/**
 * Auftauchen, the way back of `dissolve` (the user, 2026-12-25): a file put into a folder that peeks out
 * of its tile now – it comes blurred and small and grows up out of the folder; those behind it go to
 * their new places, and the one there is no more room for is gone the same way. `files`: what peeks out, by id; the ref is for the folder's back, beside them. Those
 * there as the tile comes just stand there. What is drawn once more for a flap to blur
 * (`data-peek-behind`) goes the same ways.
 */
export function usePeekCame(files: readonly string[]) {
  const { ms, still } = useMotionTiming();
  const back = useRef<HTMLSpanElement>(null);
  interface Stood {
    sheet: HTMLElement;
    /** What it lies in, for one gone from there. */
    box: HTMLElement | null;
    x: number;
    y: number;
  }
  const stood = useRef<Map<string, Stood> | null>(null);
  const joined = files.join();
  useLayoutEffect(() => {
    const was = stood.current;
    const now = new Map<string, Stood>();
    const timing = { duration: ms, easing: MOTION_EASE_CSS };
    for (const sheet of back.current?.parentElement?.querySelectorAll<HTMLElement>(
      '[data-peek], [data-peek-behind]',
    ) ?? []) {
      const { peek, peekBehind } = sheet.dataset;
      const file = peek ?? `behind ${peekBehind}`;
      const at = { sheet, box: sheet.parentElement, x: sheet.offsetLeft, y: sheet.offsetTop };
      now.set(file, at);
      if (!was || still) continue;
      const before = was.get(file);
      // Beside `transform`: that one is the open folder's (`FolderPart`).
      if (!before)
        sheet.animate(
          [
            { ...DISSOLVED, transformOrigin: '50% 100%' },
            { opacity: 1, filter: 'blur(0)', scale: '1', transformOrigin: '50% 100%' },
          ],
          timing,
        );
      else if (before.x !== at.x || before.y !== at.y)
        sheet.animate({ translate: [`${before.x - at.x}px ${before.y - at.y}px`, '0 0'] }, timing);
    }
    for (const [file, { sheet, box }] of was ?? []) {
      if (still || now.has(file)) continue;
      // React has let go of it: behind the others once more, until it is gone.
      if (sheet.dataset.peek === undefined) box?.prepend(sheet);
      else back.current?.after(sheet);
      delete sheet.dataset.peek;
      delete sheet.dataset.peekBehind;
      const gone = () => sheet.remove();
      sheet
        .animate(
          [{ transformOrigin: '50% 100%' }, { ...DISSOLVED, transformOrigin: '50% 100%' }],
          timing,
        )
        .finished.then(gone, gone);
    }
    stood.current = now;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only as other files peek out
  }, [joined]);
  return back;
}

/**
 * The element with a box of its own, from `element` up: past a wrapper drawn as `display: contents`
 * (React Aria's inside a list's header) – on that one height and margin do nothing, the line above
 * an area stood always (the user, 2026-12-21).
 */
function boxOf(element: HTMLElement | null): HTMLElement | null {
  let at = element;
  while (at && getComputedStyle(at).display === 'contents') at = at.parentElement;
  return at;
}

/** A row to its place from so far (px) beside it; still sliding, on from where it is drawn. */
function slideFrom(
  row: HTMLElement,
  by: number,
  transition: ReturnType<typeof useMotionTiming>['transition'],
) {
  const { transform } = getComputedStyle(row);
  const drawn = transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42;
  return animate(row, { y: [by + drawn, 0] }, transition);
}

/** Gleiten of the row it stands in: from where it stood to its new place in the list's order. */
function SlideMark() {
  return <SlidingMark {...useMotionTiming()} />;
}

/**
 * A class for `getSnapshotBeforeUpdate`: where the row stands is read just before React moves it.
 * Kept from its last render, it was wrong as soon as a row over it had grown in since: it jumped up
 * by that and slid back at the next letter typed.
 */
class SlidingMark extends Component<ReturnType<typeof useMotionTiming>> {
  private readonly mark = createRef<HTMLSpanElement>();
  private get row() {
    return this.mark.current?.closest<HTMLElement>('[role="row"]') ?? null;
  }

  override getSnapshotBeforeUpdate() {
    return this.row?.offsetTop ?? null;
  }

  override componentDidUpdate(_before: unknown, _state: unknown, was: number | null) {
    const { row } = this;
    const { still, transition } = this.props;
    if (still || !row || was === null || was === row.offsetTop) return;
    slideFrom(row, was - row.offsetTop, transition);
  }

  override render() {
    return <span ref={this.mark} hidden />;
  }
}

/**
 * On a row of a long list: out of sight it is neither laid out, styled nor painted – a list of 200
 * rows cost every movement on its page most of its frames. Its height must be set. Not where a finger
 * holds and swipes it, nor with the keyboard on a button in it: its ring may reach past the row's edge.
 */
export const restingRowClass = 'pointer-fine:not-has-data-focus-visible:[content-visibility:auto]';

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
}: Omit<ComponentProps<typeof GridListItem<T>>, 'children'> & {
  appear?: boolean;
  leave?: boolean;
  slide?: boolean;
  children: ReactNode;
}) {
  return (
    <GridListItem {...props}>
      {children}
      <FoldMark open={!leave} appear={appear} />
      {slide && <SlideMark />}
    </GridListItem>
  );
}

/** Motion's props for a part among sliding rows (a line between them): it slides as they do. */
export function useSlide() {
  const { transition, still } = useMotionTiming();
  return still ? {} : ({ layout: 'position', transition } as const);
}

const NONE_CAME: ReadonlySet<string> = new Set();

/**
 * Of these keys, those not there at the last render – none at the first, nor when many come at
 * once: the rows that grow in (`appear`).
 */
export function useCameIn(keys: readonly string[]): ReadonlySet<string> {
  // As Post keeps its last order (`MailInbox`): the keys of the last render, held as state.
  const joined = keys.join('\n');
  const [was, setWas] = useState<{ joined: string; came: ReadonlySet<string> }>(() => ({
    joined,
    came: NONE_CAME,
  }));
  // Grown in, they are not new any more: a list built anew later (back on its tab) stands, its
  // rows did not come – they unfolded from the top at every switch (the user, 2026-12-21).
  useEffect(() => {
    if (was.came.size === 0) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- once, after the rows that came were drawn growing
    setWas((now) => (now === was ? { joined: now.joined, came: NONE_CAME } : now));
  }, [was]);
  if (was.joined === joined) return was.came;
  const before = new Set(was.joined ? was.joined.split('\n') : []);
  // From none (the list's first load): the list stands at once, no row grows in.
  const came = before.size === 0 ? [] : keys.filter((key) => !before.has(key));
  const now = { joined, came: new Set(came.length <= MOVING_AT_MOST ? came : []) };
  setWas(now);
  return now.came;
}

/**
 * Motion's props for a row Motion draws itself – Post's, in a virtualizer whose layout places them
 * (`MailInbox`): it grows in (`appear`) and shrinks away (`leave`) as `FoldMark`'s rows do. None
 * where the device asks for stillness: the row just stands.
 */
export function useRowFoldProps() {
  const { still, transition } = useMotionTiming();
  if (still) return null;
  return ({ appear, leave }: { appear: boolean; leave: boolean }) => ({
    initial: appear ? { height: 0, opacity: 0 } : (false as const),
    animate: leave ? { height: 0, opacity: 0 } : { height: 'auto', opacity: 1 },
    transition,
    style: { overflow: 'hidden' } as CSSProperties,
  });
}

/**
 * Gleiten for rows a virtualizer places (Post's): each `row` from so far (`by`, px) beside its new
 * place – as `MovingGridListItem`'s do. `onEnd` once all stand.
 */
export function useRowsSlide() {
  const { still, transition } = useMotionTiming();
  return (rows: readonly { row: HTMLElement; by: number }[], onEnd: () => void) => {
    const runs = still ? [] : rows.map(({ row, by }) => slideFrom(row, by, transition));
    void Promise.all(runs).then(onEnd);
  };
}

/** A list's row that turns (`useReflow`): `box` has its place, `row` its height and its parts. */
interface ReflowRow {
  key: string;
  box: HTMLElement;
  row: HTMLElement;
}

/** Where a part or a row stood before it turned. */
interface Stood {
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
  element: HTMLElement;
}

/** Its content's left and its middle: what a part keeps, whatever room it has around it. */
const standing = (element: HTMLElement, from: DOMRect): Stood => {
  const at = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  return {
    x: at.left + (parseFloat(style.paddingLeft) || 0) - from.left,
    y: at.top + at.height / 2 - from.top,
    width: at.width,
    height: at.height,
    opacity: parseFloat(style.opacity),
    element,
  };
};

const partsOf = (box: HTMLElement) =>
  new Map(
    [...box.querySelectorAll<HTMLElement>('[data-part]')].map(
      (part) => [part.dataset.part ?? '', part] as const,
    ),
  );

/** Where all parts of a box stand, from its corner. */
const standingIn = (box: HTMLElement) => {
  const from = box.getBoundingClientRect();
  return {
    from,
    parts: new Map([...partsOf(box)].map(([name, part]) => [name, standing(part, from)])),
  };
};

/**
 * Umbrechen: rows laid out anew all at once – Post's from one line to two and back. The place says
 * what changes (`change`); from where everything stood to where it stands then, rows, their heights
 * and their parts go in one time and curve. Ours, not Motion's `layout`: that would move the rows
 * at every render, also where the Virtualizer only makes room for one more. Turned back on the
 * way, all go on from where they are.
 */
export function useReflow() {
  const { still, transition } = useMotionTiming();
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  return ({
    rows,
    heads,
    change,
    onEnd,
  }: {
    rows: () => ReflowRow[];
    /** What stands over the rows and has parts too. */
    heads: () => HTMLElement[];
    /** Lays them out anew; done when all stand at their new places. */
    change: () => Promise<void>;
    onEnd: () => void;
  }) => {
    const before = new Map(rows().map(({ key, row }) => [key, standingIn(row)]));
    const headsBefore = heads().map(standingIn);
    stop.current?.();
    const done: (() => void)[] = [onEnd];
    let halted = false;
    stop.current = () => {
      if (halted) return;
      halted = true;
      for (const each of done) each();
    };
    const end = stop.current;
    void change().then(() => {
      if (halted) return;
      if (still) return end();
      /** What is drawn at `at` of the way (0 as before, 1 there). */
      const drawn: ((at: number) => void)[] = [];
      const turnParts = (box: HTMLElement, was: ReturnType<typeof standingIn>) => {
        const now = standingIn(box);
        for (const [name, part] of now.parts) {
          const { style } = part.element;
          const stood = was.parts.get(name);
          if (!stood) {
            // Only here now: comes once the others have made room.
            drawn.push((at) => (style.opacity = String(part.opacity * Math.max(0, 2 * at - 1))));
            done.push(() => (style.opacity = ''));
            continue;
          }
          // Taking all the room there is: only as it gets there, else its words run over the others'.
          if (part.width > stood.width && getComputedStyle(part.element).flexGrow !== '0') {
            const more = part.width - stood.width;
            drawn.push((at) => (style.maxWidth = `${stood.width + more * at}px`));
            done.push(() => (style.maxWidth = ''));
          }
          const x = stood.x - part.x;
          const y = stood.y - part.y;
          if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5) continue;
          drawn.push((at) => (style.transform = `translate(${x * (1 - at)}px, ${y * (1 - at)}px)`));
          done.push(() => (style.transform = ''));
        }
        for (const [name, stood] of was.parts) {
          if (now.parts.has(name) || stood.width === 0) continue;
          // Only there before: it fades where it stood, out of the others' way.
          const gone = stood.element.cloneNode(true) as HTMLElement;
          gone.removeAttribute('data-part');
          gone.setAttribute('aria-hidden', 'true');
          Object.assign(gone.style, {
            position: 'absolute',
            left: `${stood.x}px`,
            top: `${stood.y - stood.height / 2}px`,
            width: `${stood.width}px`,
            height: `${stood.height}px`,
            margin: '0',
            pointerEvents: 'none',
          });
          box.append(gone);
          drawn.push(
            (at) => (gone.style.opacity = String(stood.opacity * Math.max(0, 1 - 3 * at))),
          );
          done.push(() => gone.remove());
        }
      };
      heads().forEach((head, index) => {
        const was = headsBefore[index];
        if (was) turnParts(head, was);
      });
      const now = rows()
        .map((each) => ({
          ...each,
          at: each.row.getBoundingClientRect(),
          was: before.get(each.key),
        }))
        .sort((a, b) => a.at.top - b.at.top);
      // One that was not in the page: it comes from where it would have stood, as far from the
      // others as they were from each other.
      const known = now.flatMap(({ at, was }) => (was ? [{ now: at.top, was: was.from.top }] : []));
      const [first, last] = [known[0], known.at(-1)];
      const step =
        first && last && last.now !== first.now
          ? (last.was - first.was) / (last.now - first.now)
          : 1;
      const seen = (top: number, bottom: number) => bottom > 0 && top < window.innerHeight;
      const turning = now.flatMap(({ box, row, at, was }) => {
        const top = was?.from.top ?? (first ? first.was + (at.top - first.now) * step : at.top);
        const height = was?.from.height ?? at.height;
        // Out of sight before and after: it just stands.
        if (!seen(at.top, at.bottom) && !seen(top, top + height)) return [];
        return [{ box, row, was, y: top - at.top, from: height, to: at.height }];
      });
      // As high as before first, then where their parts stand: those in its middle move with it.
      for (const { row, from, to } of turning) {
        const { style } = row;
        // Growing in or shrinking away already (`useRowFoldProps`): that goes on.
        if (from === to || (style.height && style.height !== 'auto')) continue;
        // Not `height`: Motion writes a row's own again as it is drawn.
        const setHeight = (px: string) => {
          style.minHeight = px;
          style.maxHeight = px;
        };
        setHeight(`${from}px`);
        drawn.push((at) => setHeight(`${from + (to - from) * at}px`));
        done.push(() => setHeight(''));
      }
      for (const { row, was } of turning) if (was) turnParts(row, was);
      for (const { box, y } of turning) {
        drawn.push((at) => (box.style.transform = `translateY(${y * (1 - at)}px)`));
        done.push(() => (box.style.transform = ''));
      }
      const draw = (at: number) => {
        // Motion draws once more as it is stopped: by then all is put back.
        if (halted) return;
        for (const each of drawn) each(at);
      };
      draw(0);
      const run = animate(0, 1, { ...transition, onUpdate: draw, onComplete: end });
      done.push(() => run.stop());
    });
  };
}

/**
 * Wischen: a part comes in from the right (`in`) or goes out to the left (`out`, and stays gone),
 * as long as the side bar glides; `rest` – no wipe (it has not turned yet).
 */
type WipeState = 'in' | 'out' | 'rest';

function useWipe() {
  const { ms } = useGlide();
  const style = { '--tw-animation-duration': `${ms}ms` } as CSSProperties;
  return (state: WipeState) => ({
    style,
    className:
      state === 'in'
        ? 'animate-in slide-in-from-right'
        : state === 'out'
          ? 'pointer-events-none animate-out fill-mode-forwards slide-out-to-left'
          : '',
  });
}

/** How the rows in it wipe: each in its own frame (`useFrameWipe`), all at once. */
const WipeInFrames = createContext<WipeState>('rest');

/**
 * Wischen in a row that stands still (the user, 2026-12-22: „der Rahmen bleibt, nur die Icons
 * rotieren“): the row is the frame and cuts, `content` goes on what fills it.
 */
export function useFrameWipe() {
  const state = use(WipeInFrames);
  const { className, style } = useWipe()(state);
  return {
    wiping: state !== 'rest',
    content: {
      style,
      className,
      'data-wipe': state,
    },
  };
}

/** So many rows of a list wipe at once – more than a window shows; what is below just changes. */
export const WIPING_AT_MOST = 60;

/** Around what is in a list's row (inside the row: React Aria draws it apart), the `index`-th. */
export function WipeRow({ index, children }: { index: number; children: ReactNode }) {
  const state = use(WipeInFrames);
  if (index < WIPING_AT_MOST) return children;
  return state === 'out' ? null : <WipeInFrames value="rest">{children}</WipeInFrames>;
}

/** How the last list goes: not yet (the next one loads), under the next one, or none follows. */
type ListGoes = 'wait' | 'wipe' | 'fold';
/** Told past `AnimatePresence`: a list on its way out keeps the props it had. */
const ListGoing = createContext<ListGoes>('wipe');

/**
 * One list of a `ListSwitch`: wiping in, at rest, and as it goes wiping out under the next one or,
 * with none to follow, folding back up to the top (then gone).
 */
function ListSide({ comes, children }: { comes: ListComes; children: ReactNode }) {
  const [present, remove] = usePresence();
  const goes = use(ListGoing);
  const side = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<WipeState | 'fold'>(comes === 'wipe' ? 'in' : 'rest');
  const leaving = state === 'out' || state === 'fold';
  // Turned back to while it still went: it comes in again. Once it goes, it goes that way.
  if (present && leaving) setState(state === 'out' ? 'in' : 'rest');
  else if (!present && !leaving && goes !== 'wait') setState(goes === 'wipe' ? 'out' : 'fold');
  // Nothing in it to wipe (a line saying there are no hits): gone before the next one is drawn.
  useLayoutEffect(() => {
    const box = side.current;
    if (box)
      box.style.visibility = state !== 'out' || box.querySelector('[data-wipe]') ? '' : 'hidden';
  }, [state]);
  useEffect(() => {
    // Its last files have dissolved: there is nothing left to be seen folding.
    if (state === 'fold' && side.current?.querySelector('[data-dissolved]')) remove?.();
    if (state === 'rest' || state === 'fold') return;
    let turned = false;
    // A frame later: React Aria has drawn the rows by then. Nothing in it wipes: done at once.
    const frame = requestAnimationFrame(() => {
      const parts = side.current?.querySelectorAll('[data-wipe]') ?? [];
      const runs = [...parts].flatMap((part) => part.getAnimations?.() ?? []);
      void Promise.allSettled(runs.map((run) => run.finished)).then(() => {
        if (turned) return;
        if (state === 'out') remove?.();
        else setState('rest');
      });
    });
    return () => {
      turned = true;
      cancelAnimationFrame(frame);
    };
  }, [state, remove]);
  return (
    <div ref={side} inert={!present} className={cn(!present && 'absolute inset-x-0 top-0')}>
      <WipeInFrames value={state === 'fold' ? 'rest' : state}>
        <Fold open={state !== 'fold'} onClosed={() => remove?.()}>
          {children}
        </Fold>
      </WipeInFrames>
    </div>
  );
}

type ListComes = 'wipe' | 'stand';

/**
 * Liste wechseln: a page's list as the page opens – every folder of „Dateien“ is one –, or after a
 * place with nothing in it, just stands there: unfolding from the top at each folder opened was in
 * the way (the user, 2026-12-24); one place's list for another's wipes column by column – the rows stand, each part
 * in them (`useFrameWipe`) goes out and comes in inside its own frame (the user, 2026-12-22: „nicht
 * die ganze Zeile, sondern jede Spalte für sich“). Before a place with nothing in it the list folds
 * up to the top (the user, 2026-12-22); while the next one loads it stands until
 * that is known – no longer than a movement takes, then it wipes out for what loads. `at` alone says
 * it is another list: sorted, filtered, searched, it changes at once.
 */
export function ListSwitch({
  at,
  loading = false,
  head,
  instead,
  className,
  children,
}: {
  /** Which list shows; `null`: none – it loads (`loading`), or the place is empty. */
  at: string | null;
  loading?: boolean;
  /** Over the rows, standing while one list goes and the next comes. */
  head?: ReactNode;
  /** What stands there without a list, once the last one is out. */
  instead?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const tab = use(InTab)[0]?.at.join() ?? '';
  const [was, setWas] = useState<{
    at: string | null;
    /** The list a next one wipes in for: kept while that loads, not past an empty place. */
    last: string | null;
    comes: ListComes;
    leaving: boolean;
    /** The tab it stands in. */
    tab: string;
  }>({
    at,
    last: at,
    comes: 'stand',
    leaving: false,
    tab,
  });
  const last = at ?? (loading && was.tab === tab ? was.last : null);
  // Another tab was picked: its list comes with the page, from the side (`TabSlide`).
  if (was.tab !== tab) setWas({ at, last: at, comes: 'stand', leaving: false, tab });
  else if (was.at !== at || was.last !== last)
    setWas({
      at,
      last,
      comes: was.last !== null ? 'wipe' : 'stand',
      leaving: at === null && (was.leaving || was.at !== null),
      tab,
    });
  const { ms } = useMotionTiming();
  const waiting = at === null && loading && was.leaving;
  const [waited, setWaited] = useState(false);
  if (!waiting && waited) setWaited(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setWaited(true), ms);
    return () => clearTimeout(timer);
  }, [waiting, ms]);
  const goes: ListGoes = at !== null || waited ? 'wipe' : loading ? 'wait' : 'fold';
  return (
    <>
      {(at !== null || was.leaving) && (
        <div className={className}>
          {head}
          <div className="relative">
            <ListGoing value={goes}>
              <AnimatePresence
                key={tab}
                onExitComplete={() => setWas((now) => ({ ...now, leaving: false }))}
              >
                {at !== null && (
                  <ListSide key={at} comes={was.comes}>
                    {children}
                  </ListSide>
                )}
              </AnimatePresence>
            </ListGoing>
          </div>
        </div>
      )}
      {at === null && !was.leaving && instead}
    </>
  );
}

/** Seitenleiste: what glides in width (the bar), linear, as `useGlide` times it. */
export const GLIDE_CLASS = 'transition-[width] ease-linear';

/** The side bar's gliding time: one choice faster than the movements set (`oneFaster`). */
export function useGlide() {
  const { ms, still } = useMotionTiming();
  const glide = still ? 0 : oneFaster(ms);
  return { ms: glide, style: { transitionDuration: `${glide}ms` } as CSSProperties };
}

/** Grund gleiten: its time, set once around the rows (the side bar) for all in them. */
export function useGroundSlide() {
  const { ms, still } = useMotionTiming();
  return { style: { '--ground-ms': `${still ? 0 : ms}ms` } as CSSProperties };
}

/**
 * Grund gleiten: a row's icon turns light and dark with the ground, in its time, the name and count
 * where it goes to. Not those of the other rows: under the pointer theirs change at once, as their ground.
 */
export const groundColorClass = (isActive: boolean) =>
  cn(
    '[&_svg]:transition-[color] [&_svg]:duration-(--ground-ms)',
    isActive
      ? 'transition-[color] duration-(--ground-ms) [&_[data-slot=sidebar-menu-badge]]:transition-[color] [&_[data-slot=sidebar-menu-badge]]:duration-(--ground-ms)'
      : 'transition-none',
  );

/**
 * Grund gleiten: the ground of the row one is on (`shown`), in each row of the side bar – React Aria's
 * shared element, as the tabs' and the phone's bar's: it comes from the row it was in last (the user,
 * 2026-12-24). The rows stand in one `SharedElementTransition` and one `isolate`: the row it is
 * in has no stacking of its own and cuts nothing, so it passes under the other rows on its way.
 * It ends where the gliding bar does (`100cqw`), its own corners there.
 */
export function GroundSlide({ shown }: { shown: boolean }) {
  return (
    <SharedElement
      name="ground"
      isVisible={shown}
      className="pointer-events-none absolute inset-y-0 right-[max(0px,calc(100%-100cqw))] left-0 -z-10 rounded-md bg-primary transition-[translate] duration-(--ground-ms)"
    />
  );
}

/** Leiste falten: what fades in a phone's bar (`BottomNav`), and its search's way to the keyboard. */
export function useBarFold() {
  const { ms, still } = useMotionTiming();
  return { style: { '--bottom-nav-ms': `${still ? 0 : ms}ms` } as CSSProperties };
}

/** Leiste falten: what in the search's circle takes its place in the dock, or fades, as the bar folds. */
export const BAR_FOLD_CLASS = 'transition-[translate,opacity,color] duration-(--bottom-nav-ms)';

/** The parts of a phone's bar that `BarFoldMove` moves, by their marks in `BottomNav`. */
const barParts = (root: HTMLElement) => {
  const slot = (name: string) =>
    root.querySelector<HTMLElement>(`[data-slot='bottom-nav-${name}']`);
  const field = slot('field');
  // On its way out a picture of it: with the bar open the dock itself is not drawn.
  const dock = slot('leaving') ?? slot('actions');
  return {
    bar: slot('bar')!,
    field: field?.childElementCount ? field : null,
    icon: field?.querySelector('svg') ?? null,
    iconWord: field?.querySelector('[data-bar-word]') ?? null,
    // Not drawn beside a search that is open.
    dock: dock?.childElementCount && dock.offsetWidth ? dock : null,
    unfold: slot('unfold'),
    places: [...root.querySelectorAll<HTMLElement>("[data-slot='bottom-nav-place']")].map((box) => {
      const link = box.querySelector<HTMLElement>(":scope > [data-slot='bottom-nav-item']")!;
      return {
        box,
        icon: link.children[0]!,
        word: link.children[1]!,
        mark: box.querySelector<HTMLElement>(':scope > div'),
      };
    }),
  };
};

/** The bar's places in their row, which scrolls sideways. */
const placesRow = (root: HTMLElement) =>
  root.querySelector<HTMLElement>("[data-slot='bottom-nav-places']");

/** The open place into sight, by as little as it takes: one that is seen moves nothing. */
const showPlace = (root: HTMLElement, behavior: ScrollBehavior = 'instant') => {
  const row = placesRow(root);
  const here = row?.querySelector<HTMLElement>(':scope > [data-here]');
  if (!row || !here) return;
  const [around, box] = [row.getBoundingClientRect(), here.getBoundingClientRect()];
  const by = Math.min(0, box.left - around.left) || Math.max(0, box.right - around.right);
  if (Math.abs(by) > 1) row.scrollTo?.({ left: row.scrollLeft + by, behavior });
};

/** Where they stand, drawn as they are at the moment. */
const barStands = (root: HTMLElement) => {
  const { bar, field, icon, iconWord, dock, places } = barParts(root);
  const all = { bar: bar.getBoundingClientRect(), field: field?.getBoundingClientRect() ?? null };
  const middleOf = (part: Element) => {
    const { left, top, width, height } = part.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2, width };
  };
  return {
    ...all,
    /** The search's icon, and its word in a dock whose buttons have theirs. */
    icon: icon && middleOf(icon),
    iconWord: iconWord && middleOf(iconWord),
    /** The left end of what stands at the right: the search, or the dock it is in with the actions. */
    edge: (dock?.getBoundingClientRect() ?? all.field ?? all.bar).left,
    /** Whether there is a dock. */
    dock: dock ? 1 : 0,
    actions: [...(dock?.children ?? [])].map((button) => ({
      ...middleOf(button),
      seen: Number(getComputedStyle(button).opacity),
    })),
    places: places.map(({ box, icon, word, mark }) => {
      const { left, top, width } = icon.getBoundingClientRect();
      return {
        x: left + width / 2,
        y: top,
        seen: Number(getComputedStyle(box).opacity),
        word: Number(getComputedStyle(word).opacity),
        mark: mark?.getBoundingClientRect().width ?? 0,
      };
    }),
  };
};
type BarStands = ReturnType<typeof barStands>;

/**
 * Leiste falten: the bar going down to its circle, and back. Only `transform` and `opacity` move, so
 * the browser draws it apart from the page: as widths it was laid out and painted anew in each of its
 * frames (measured in Chromium 2026-12-25), and stood still while the page had something to do.
 *
 * At rest nothing of it is there. On the way (`data-moving` on the bar) the bar is laid out open
 * (`='open'`), its places going from where they stood to where they will; the grounds of the bar and of
 * the search are drawn by stand-ins (`BottomNav`): a pill as wide as ever whose one end moves, cut
 * where the other one stands still. Turned round on the way it goes on from there. Not `seen`, under
 * the keyboard, it just folds.
 *
 * What one does on the page goes along (the user, 2026-12-25: it had just appeared): the search gets
 * as narrow as the dock it is in with the actions, which come out of its icon; without a search the bar
 * parts in two, the circle and the dock, the actions moving together in it.
 *
 * The places scroll sideways, but not folded: there the row has no more than the circle. So it is put
 * back where it stood, on the way up with the open place in sight – before anything is measured.
 *
 * A class for `getSnapshotBeforeUpdate`, as `GlidingInBar`.
 */
export function BarFoldMove({ folded, seen }: { folded: boolean; seen: boolean }) {
  const { ms, still } = useMotionTiming();
  return <FoldingBar folded={folded} ms={still || !seen ? 0 : ms} />;
}

class FoldingBar extends Component<{ folded: boolean; ms: number }> {
  private readonly part = createRef<HTMLSpanElement>();
  private runs: Animation[] = [];
  /** The grounds' way, while it moves: they are stand-ins, their boxes are not where they are drawn. */
  private way: { from: BarStands; to: BarStands } | null = null;
  private leaving: HTMLElement[] = [];
  /** The open place, as its row was last scrolled for it. */
  private here: Element | null = null;
  /** Where the row stood as the bar was last open. */
  private scrolled = 0;

  private get root() {
    return this.part.current?.closest<HTMLElement>("[data-slot='bottom-nav']") ?? null;
  }

  private readonly settle = () => {
    const root = this.root;
    const moved = root?.dataset.moving !== undefined;
    delete root?.dataset.moving;
    delete root?.dataset.parting;
    for (const run of this.runs) run.cancel();
    this.runs = [];
    this.way = null;
    for (const picture of this.leaving) picture.remove();
    this.leaving = [];
    // The dock has its shadow already: the circle's does not go once more (`bottom-nav-dock`).
    if (root && moved)
      for (const run of barParts(root).field?.getAnimations?.() ?? [])
        if ('animationName' in run) run.finish();
  };

  /**
   * What is gone as soon as React has folded or opened the bar – the search's words, the dock's
   * buttons –, as it stands before: a picture, for its way out.
   */
  private picture(root: HTMLElement): HTMLElement | null {
    const { field, dock } = barParts(root);
    const part = this.props.folded ? field?.querySelector('input') : dock;
    if (!part) return null;
    const copy = part.cloneNode(true) as HTMLElement;
    copy.dataset.slot = this.props.folded ? 'bottom-nav-words' : 'bottom-nav-leaving';
    for (const name of ['id', 'name', 'role', 'aria-label']) copy.removeAttribute(name);
    copy.ariaHidden = 'true';
    copy.inert = true;
    if (part instanceof HTMLInputElement) {
      (copy as HTMLInputElement).value = part.value;
      Object.assign(copy.style, {
        position: 'absolute',
        inset: 'auto',
        left: `${part.offsetLeft}px`,
        width: `${part.offsetWidth}px`,
      });
    }
    return copy;
  }

  override getSnapshotBeforeUpdate(before: {
    folded: boolean;
  }): { from: BarStands; leaving: HTMLElement | null } | null {
    const root = this.root;
    if (!root || before.folded === this.props.folded) return null;
    if (this.props.folded) this.scrolled = placesRow(root)?.scrollLeft ?? 0;
    return { from: this.stands(root), leaving: this.picture(root) };
  }

  private putBack(root: HTMLElement) {
    const row = placesRow(root);
    if (row) row.scrollLeft = this.scrolled;
  }

  /** Whether another place is open than the last time asked. */
  private placeChanged(root: HTMLElement) {
    const here = placesRow(root)?.querySelector(':scope > [data-here]') ?? null;
    const changed = here !== this.here;
    this.here = here;
    return changed;
  }

  override componentDidMount() {
    const root = this.root;
    if (root && this.placeChanged(root)) showPlace(root);
  }

  private stands(root: HTMLElement): BarStands {
    const now = barStands(root);
    const at = this.runs[0]?.effect?.getComputedTiming().progress;
    if (!this.way || at == null) return now;
    const { from, to } = this.way;
    const between = (a: DOMRect, b: DOMRect) =>
      new DOMRect(
        a.x + (b.x - a.x) * at,
        a.y + (b.y - a.y) * at,
        a.width + (b.width - a.width) * at,
        a.height + (b.height - a.height) * at,
      );
    return {
      ...now,
      bar: between(from.bar, to.bar),
      field: from.field && to.field && between(from.field, to.field),
      edge: from.edge + (to.edge - from.edge) * at,
      dock: from.dock + (to.dock - from.dock) * at,
    };
  }

  override componentDidUpdate(
    _before: unknown,
    _state: unknown,
    was: ReturnType<FoldingBar['getSnapshotBeforeUpdate']>,
  ) {
    const root = this.root;
    if (!root) return;
    const changed = this.placeChanged(root);
    if (this.props.ms === 0) {
      this.settle();
      if (was && !this.props.folded) this.putBack(root);
      if (changed || was) showPlace(root);
      return;
    }
    if (!was) {
      if (changed) showPlace(root, 'smooth');
      return;
    }
    const running = this.runs[0]?.playState === 'running' ? this.runs[0].currentTime : null;
    this.settle();
    if (!('animate' in root)) return;
    // Without the field's own transition, which is the keyboard's: where all of it will stand.
    root.dataset.moving = '';
    this.go(root, was, Number(running ?? this.props.ms));
  }

  private go(
    root: HTMLElement,
    { from, leaving }: { from: BarStands; leaving: HTMLElement | null },
    duration: number,
  ) {
    const { folded } = this.props;
    if (!folded) {
      this.putBack(root);
      showPlace(root);
    }
    const to = barStands(root);
    const words = barParts(root).field?.querySelector('input');
    const wordsGo = words && folded && getComputedStyle(words).opacity === '0';
    if (leaving && (wordsGo || !folded)) {
      const beside = folded ? words : root.querySelector("[data-slot='bottom-nav-actions']");
      beside?.after(leaving);
      this.leaving = [leaving];
    }
    root.dataset.moving = 'open';
    if (folded) this.putBack(root);
    const laid = barStands(root);
    this.way = { from, to };
    const move = (part: Element | null | undefined, frames: PropertyIndexedKeyframes) => {
      if (!part) return;
      this.runs.push(
        part.animate(frames, {
          duration,
          easing: MOTION_EASE_CSS,
          fill: 'both',
        }),
      );
    };
    const both = (frame: (stands: BarStands) => string) => [frame(from), frame(to)];
    // What goes is gone before what comes is seen: they stand in the same place on the way.
    const parting = (was: number, will: number) =>
      was > will
        ? { opacity: [was, will, will], offset: [0, 0.45, 1] }
        : { opacity: [was, was, will], offset: [0, 0.45, 1] };
    const { field, icon, iconWord, dock, unfold, places } = barParts(root);
    const ground = (name: string) => root.querySelector(`[data-ground='${name}']`);
    move(ground('bar-end'), {
      transform: both(({ bar }) => `translateX(${bar.right - laid.bar.right}px)`),
    });
    // The circle's own icon, in the middle of the bar all the way.
    move(unfold, {
      transform: both(({ bar }) => `translateX(${(bar.width - to.bar.width) / 2}px)`),
    });
    places.forEach(({ box, icon, word, mark }, index) => {
      const [was, will, is] = [from.places[index], to.places[index], laid.places[index]];
      if (!was || !will || !is) return;
      // Not the link itself: it is pressed where it will stand from the first moment on – on the way with
      // its icon a quick tap met nothing, or another place (the user, 2026-12-25).
      const moved = [was, will].map(({ x, y }) => `translate(${x - is.x}px, ${y - is.y}px)`);
      move(box, parting(was.seen, will.seen));
      move(icon, { transform: moved });
      move(word, { transform: moved });
      // Gone before the places lie on each other, and back only once they do not.
      const [half, offset] = folded ? [will.word, 0.5] : [was.word, 0.4];
      move(word, { opacity: [was.word, half, will.word], offset: [0, offset, 1] });
      if (mark && is.mark)
        move(mark, {
          transform: [was, will].map(
            (at) => `translateX(${at.x - is.x}px) scaleX(${at.mark / is.mark})`,
          ),
        });
    });
    const [was, will] = [from.field, to.field];
    if (field && was && will) {
      const middle = (box: DOMRect) => box.top + box.height / 2;
      move(field, {
        transform: [`translateY(${middle(was) - middle(will)}px)`, 'translateY(0px)'],
      });
      move(field.firstElementChild, {
        transform: [`translateX(${was.left - will.left}px)`, 'translateX(0px)'],
      });
      // Both ends as high as the bar, made smaller to the field's height.
      const end = (box: DOMRect, x: number) =>
        `translate(${x}px, ${box.bottom - laid.bar.bottom}px) scale(${box.height / laid.bar.height})`;
      move(ground('field-start'), {
        transform: [end(was, from.edge - laid.bar.left), end(will, to.edge - laid.bar.left)],
      });
      move(ground('field-end'), { transform: [end(was, 0), end(will, 0)] });
      // Its icon and that one's word from their size and place in the one box to those in the other.
      const inBox = (name: 'icon' | 'iconWord') => {
        const [at, there] = [from[name], to[name]];
        if (!at || !there?.width) return {};
        const x = at.x - was.left - (there.x - will.left);
        const y = at.y - middle(was) - (there.y - middle(will));
        return {
          transform: [`translate(${x}px, ${y}px) scale(${at.width / there.width})`, 'none'],
        };
      };
      move(icon, inBox('icon'));
      const worded = laid.actions.length > 1;
      move(iconWord, {
        ...inBox('iconWord'),
        ...(worded && parting(from.dock, to.dock)),
      });
      if (wordsGo) move(leaving, parting(1, 0));
      else if (words && !folded) move(words, parting(0, 1));
    } else if (dock) {
      // It lies under the bar, as wide, till the two part: its shadow would be there twice.
      root.dataset.parting = '';
      move(ground('dock-start'), {
        transform: both(({ edge }) => `translateX(${edge - laid.bar.left}px)`),
      });
      for (const name of ['dock-start', 'dock-end'])
        move(
          ground(name),
          folded
            ? { opacity: [from.dock, 1, 1], offset: [0, 0.3, 1] }
            : { opacity: [from.dock, from.dock, 0], offset: [0, 0.7, 1] },
        );
    }
    if (dock) {
      const open = folded ? from : to;
      const box = dock.getBoundingClientRect();
      [...dock.children].forEach((button, index) => {
        const is = laid.actions[index];
        if (!is) return;
        // Where it is with the bar open: at the search's icon, or spread as the bar is wide.
        const before = laid.actions.filter(({ x }) => x < is.x).length;
        const start = open.icon
          ? { x: open.icon.x, y: is.y + open.icon.y - (box.top + box.height / 2) }
          : { x: open.bar.left + ((before + 0.5) / laid.actions.length) * open.bar.width, y: is.y };
        const was = from.actions[index] ?? { ...start, seen: 0 };
        const will = folded ? is : start;
        move(button, {
          transform: [was, will].map(({ x, y }) => `translate(${x - is.x}px, ${y - is.y}px)`),
        });
        move(button, parting(was.seen, folded ? 1 : 0));
      });
    }
    this.runs[0]!.onfinish = this.settle;
  }

  override componentWillUnmount() {
    this.settle();
  }

  override render() {
    return <span ref={this.part} hidden />;
  }
}

/**
 * Seitenleiste: what has another place in the bar folded than open (the foot's icons, beside each
 * other or in a column) goes there as the bar glides, in its time and linear as it – so one at the
 * bar's right end stays just inside its edge all the way (the user, 2026-12-23). It must be the
 * same element in both places. Only a change of `folded` moves it.
 */
export function GlideInBar({ folded, children }: { folded: boolean; children: ReactNode }) {
  const { ms } = useGlide();
  return (
    <GlidingInBar folded={folded} ms={ms}>
      {children}
    </GlidingInBar>
  );
}

/**
 * A class for `getSnapshotBeforeUpdate`: where it stands is read just before React moves it. The
 * browser's own animation, not Motion's `layout`: that one started three frames after the bar's
 * CSS transition, and a picture at the bar's end was cut off for half the way (measured 2026-12-23).
 */
class GlidingInBar extends Component<{ folded: boolean; ms: number; children: ReactNode }> {
  private readonly part = createRef<HTMLSpanElement>();
  private run: Animation | null = null;
  /** The part of its whole way it is on: turned round on the way, less than all of it. */
  private share = 1;

  override getSnapshotBeforeUpdate(before: { folded: boolean }) {
    if (before.folded === this.props.folded) return null;
    return this.part.current?.getBoundingClientRect() ?? null;
  }

  override componentDidUpdate(_before: unknown, _state: unknown, was: DOMRect | null) {
    const part = this.part.current;
    if (!was || !part) return;
    // Turned round on the way: back in the time the bar's transition takes (CSS's „reversing
    // shortening factor“).
    const { ms } = this.props;
    const done =
      this.run?.playState === 'running'
        ? Number(this.run.currentTime) / Number(this.run.effect?.getTiming().duration)
        : 1;
    this.share = done < 1 ? done * this.share + 1 - this.share : 1;
    this.run?.cancel();
    this.run = null;
    if (ms === 0) return;
    const now = part.getBoundingClientRect();
    this.run = part.animate(
      { transform: [`translate(${was.left - now.left}px, ${was.top - now.top}px)`, 'none'] },
      { duration: ms * this.share, easing: 'linear' },
    );
  }

  override render() {
    return (
      <span ref={this.part} className="flex shrink-0 empty:hidden">
        {this.props.children}
      </span>
    );
  }
}

/**
 * Seitenleiste, for a column beside the page shown or not („Bereiche“'s, as an area takes the
 * whole page): its width glides to none and back, as the bar's; what is in it stays laid out and is
 * covered or uncovered at its edge. `there`: to be drawn – shown, or still on its way out. At rest
 * it follows its `width` at once (pulled by a handle).
 */
export function useGlideOpen(open: boolean, width: number) {
  const { ms, style } = useGlide();
  const [was, setWas] = useState(open);
  const [gliding, setGliding] = useState(false);
  if (was !== open) {
    setWas(open);
    setGliding(ms > 0);
  }
  useEffect(() => {
    if (!gliding) return;
    const done = window.setTimeout(() => setGliding(false), ms);
    return () => window.clearTimeout(done);
  }, [gliding, open, ms]);
  return {
    there: open || gliding,
    className: cn(
      'w-(--glide-width) shrink-0',
      gliding && cn(GLIDE_CLASS, 'overflow-x-clip starting:w-0'),
    ),
    // Its time only as it glides: at rest any new width (a handle pulls it) went there in that time.
    style: { ...(gliding && style), '--glide-width': `${open ? width : 0}px` } as CSSProperties,
  };
}

/**
 * Where a panel comes from: from out of the window, past its edge – `sheet`, from below on a
 * phone, from the right from `md`.
 */
const PANEL_FROM = {
  bottom: '[--panel-x:0rem] [--panel-y:100%]',
  sheet: '[--panel-x:0rem] [--panel-y:100%] md:[--panel-x:100%] md:[--panel-y:0rem]',
};

/**
 * A panel's time and curve, and those of what gives way to it: they move as one – at once while a
 * swipe holds them (`--panel-ms`, `usePanelSwipe`), a panel's shadow (the second) in its own time.
 */
function usePanelTiming(shadow = false): CSSProperties {
  const { ms, still } = useMotionTiming();
  const time = `${still ? 0 : ms}ms`;
  return {
    transitionDuration: `var(--panel-ms, ${time})${shadow ? `, ${time}` : ''}`,
    transitionTimingFunction: MOTION_EASE_CSS,
  };
}

/**
 * Hereingleiten: a panel coming in from its edge and going back out there, all of it, without a
 * fade: at the right it goes exactly as far as the head's buttons beside it (`mr-panel`), so it
 * pushes them along (the user, 2026-12-22: 40px and a fade beside buttons going 524px looked like
 * two movements). Out there it has no shadow, which would reach back into the window. What moves is
 * how far out it is (`--panel-out`, index.css), not `translate` itself: that one the browser draws
 * a frame ahead of the buttons' margin, and the room between them changed. It comes by itself
 * (`starting:`) and goes as long as it has `data-exiting`.
 */
export function usePanelSlide(from: keyof typeof PANEL_FROM) {
  return {
    className: cn(
      'translate-x-[calc(var(--panel-out)*var(--panel-x))] translate-y-[calc(var(--panel-out)*var(--panel-y))] transition-[--panel-out,box-shadow] starting:[--panel-out:1] starting:[box-shadow:none] data-exiting:[--panel-out:1] data-exiting:[box-shadow:none] data-out:[box-shadow:none]',
      PANEL_FROM[from],
    ),
    style: usePanelTiming(true),
  };
}

/**
 * Hervorgleiten: a popover that lies under the side bar and reaches out past it comes out at the
 * bar's edge and goes back there – not from the window's edge – in a side panel's time and curve.
 * `--bar-width` of it stays under the bar all the way; what is in it (`inside`, past the bar) is cut
 * at the bar's edge. Only its last fifth at the bar fades: the curve slows down there, and a last
 * strip stood at the bar and was gone at once; fading all the way it was seen for a quarter of its
 * time only (the user, 2026-12-22: „halb so schnell“). On React Aria's own states
 * (`data-entering`, `data-exiting`): it keeps the popover until this movement of its element is done.
 * shadcn's zoom and fade, with a time of their own, are off.
 */
export function useSlideFromBar() {
  return {
    className:
      'translate-x-[calc(var(--panel-out)*(var(--bar-width)-100%))] opacity-[calc((1-var(--panel-out))*5)] transition-[--panel-out] data-entering:[--panel-out:1] data-exiting:[--panel-out:1]',
    inside: '[--panel-out:inherit] [clip-path:inset(0_0_0_calc(var(--panel-out)*100%))]',
    style: { ...usePanelTiming(), animation: 'none' },
  };
}

/** How many panels are asked for and still loading: the one open stays till they are there. */
let coming = 0;
const comingChanged = new Set<() => void>();
const onComing = (changed: () => void) => {
  comingChanged.add(changed);
  return () => void comingChanged.delete(changed);
};
const addComing = (by: 1 | -1) => {
  coming += by;
  comingChanged.forEach((changed) => changed());
};

/**
 * Around a `SidePanel` shown or not: gone, it stays as it was until it has slid out. `loading`:
 * asked for, not there yet – another panel open waits for it instead of leaving. `onGone`: it has
 * slid out, the page stands.
 */
export function PanelPresence({
  loading = false,
  onGone,
  children,
}: {
  loading?: boolean;
  onGone?: () => void;
  children?: ReactNode;
}) {
  useLayoutEffect(() => {
    if (!loading) return;
    addComing(1);
    return () => addComing(-1);
  }, [loading]);
  return <AnimatePresence onExitComplete={onGone}>{children}</AnimatePresence>;
}

/** The other panels at its edge. */
const panelsBeside = (panel: HTMLElement) =>
  [...document.querySelectorAll(`[data-side-panel][data-side="${panel.dataset.side}"]`)].filter(
    (each) => each !== panel,
  );

/**
 * A panel in its `PanelPresence`: whether it is there – not, it is on its way out and taken from
 * the page at its end. One panel opened for another at the same edge takes its place at once: the
 * card stands, only what it shows is another.
 */
export function usePanelStay(ref: RefObject<HTMLElement | null>): boolean {
  const [present, remove] = usePresence();
  const awaited = useSyncExternalStore(onComing, () => coming > 0);
  const there = present || awaited;
  useLayoutEffect(() => {
    const panel = ref.current;
    // One already on its way out leaves the place empty: the new one slides in.
    const stands = (each: Element) =>
      !(Number(getComputedStyle(each).getPropertyValue('--panel-out')) > 0);
    if (panel && there && panelsBeside(panel).some(stands))
      panel.getAnimations?.().forEach((run) => run.finish());
  }, [there, ref]);
  // Not in a layout effect: `AnimatePresence` notes only in its own, after this one, who is leaving.
  useEffect(() => {
    const panel = ref.current;
    if (!panel || there) return;
    const runs = panel.getAnimations?.() ?? [];
    if (!runs.length || panelsBeside(panel).some((each) => !each.hasAttribute('data-exiting'))) {
      remove?.();
      return;
    }
    // Opened again on its way out: it turns back from where it is.
    let back = false;
    void Promise.allSettled(runs.map((run) => run.finished)).then(() => {
      if (!back) remove?.();
    });
    return () => {
      back = true;
    };
  }, [there, remove, ref]);
  return there;
}

/** On each part that gives way to a panel (`useStepAside`): a swiped one tells them how far it is. */
const GIVES_WAY = 'gives-way';

/** Apple's spring without a bounce (critically damped), as quick as `pace`. */
const noBounce = (pace: number) =>
  ({ type: 'spring', stiffness: pace ** 2, damping: 2 * pace, mass: 1 }) as const;

/** The wheel quiet this long: a trackpad's swipe, and its running on after it, is over. */
export const SWIPE_QUIET_MS = 160;
/** From this speed (px/ms) letting go is a kick: where it would run on to says where it goes. */
const KICK = 0.12;
/** How far a kick runs on, in px for each px/ms: as iOS lets a list run out (0.998 a millisecond). */
const RUN_ON = 0.998 / (1 - 0.998);
/** A swipe's speed is that of its last steps, in ms. */
export const SPEED_MS = 60;

/** The wheel's way sideways in px (Shift and a mouse's wheel too). */
export const wheelX = (event: WheelEvent) =>
  (event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX) *
  (event.deltaMode === 1 ? 20 : 1);

/**
 * Whether something in the panel takes the swipe itself: it still scrolls that way (`down`: a sheet's,
 * up and down), or is dragged.
 */
function takesSwipe(
  target: EventTarget | null,
  panel: HTMLElement,
  by: number,
  down = false,
): boolean {
  for (
    let at = target instanceof Element ? target : null;
    at && at !== panel;
    at = at.parentElement
  ) {
    const { overflowX, overflowY, touchAction } = getComputedStyle(at);
    if (touchAction === 'none') return true;
    if (down) {
      if (at.scrollTop > 0 && (overflowY === 'auto' || overflowY === 'scroll')) return true;
      continue;
    }
    // Pages moved by script, not scrolled (`PageStrip`): where there is one that way.
    if (at instanceof HTMLElement && at.dataset.pages?.includes(by < 0 ? 'before' : 'after'))
      return true;
    const room = at.scrollWidth - at.clientWidth;
    if (room <= 1 || (overflowX !== 'auto' && overflowX !== 'scroll')) continue;
    if (by < 0 ? at.scrollLeft > 0 : at.scrollLeft < room - 1) return true;
  }
  return false;
}

/** Whether something in the panel under the finger scrolls up and down: at its end it springs itself. */
function scrollsIn(target: Element, panel: HTMLElement): boolean {
  for (let at: Element | null = target; at && at !== panel; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at);
    if ((overflowY === 'auto' || overflowY === 'scroll') && at.scrollHeight - at.clientHeight > 1)
      return true;
  }
  return false;
}

/** The panel closed by a swipe: what the trackpad still runs on moves nothing under it. */
function swallowSwipe(way: number) {
  let quiet = 0;
  const end = () => {
    window.clearTimeout(quiet);
    window.removeEventListener('wheel', onWheel, true);
  };
  const onWheel = (event: WheelEvent) => {
    const dx = wheelX(event);
    if (Math.sign(dx) !== way || Math.abs(dx) < Math.abs(event.deltaY)) return end();
    event.preventDefault();
    event.stopPropagation();
    window.clearTimeout(quiet);
    quiet = window.setTimeout(end, SWIPE_QUIET_MS);
  };
  window.addEventListener('wheel', onWheel, { capture: true, passive: false });
  quiet = window.setTimeout(end, SWIPE_QUIET_MS);
}

/**
 * Hinauswischen: a panel at the side follows a swipe sideways – two fingers on a trackpad, a finger –
 * to and fro, and what gives way to it goes along (`--panel-away`, index.css). Let go on the way, it
 * moves as Apple's sheets do (the user, 2026-12-22): a kick, however small, goes where it would run on
 * to, and a spring without a bounce takes the panel there at the very speed it had – never a stop
 * and a start anew; it can be caught again any time. The wheel does not say when the fingers lift:
 * a trackpad running on is told by how its speed fades (`runsOn`). All the way out it is closed, but once that swipe is over – a trackpad runs
 * on for up to a second – it can still be swiped in again for one choice faster than the movements set
 * (`oneFaster`, as the side bar glides): only then `onClose` (the user, 2026-12-22). Till then every
 * swipe sideways is the panel's, wherever the pointer is; up and down the page scrolls. A press
 * elsewhere closes it at once.
 *
 * The phone's sheet, which comes from below, follows the finger down the same way (the user,
 * 2026-12-23: „apple like“): from its handle, or from anywhere in it once what is under the finger is
 * scrolled to its top – begun further down, the swipe scrolls to its end. Out, it is closed at once.
 *
 * No library has it: Motion's drag knows no wheel and moves by `transform` (`usePanelSlide`).
 */
export function usePanelSwipe(
  ref: RefObject<HTMLElement | null>,
  {
    side,
    there,
    onClose,
    onPull,
  }: {
    side: keyof typeof PANEL_FROM;
    there: boolean;
    onClose: () => void;
    /** At each step of a swipe and of its spring: how far out it is, 0 to 1. */
    onPull?: (out: number) => void;
  },
) {
  const { ms, still } = useMotionTiming();
  const times = useEffectEvent(() => ({ slide: still ? 0 : ms, grace: oneFaster(ms) }));
  const closed = useEffectEvent(onClose);
  const pulled = useEffectEvent((out: number) => onPull?.(out));
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel || !there) return;
    /** What gives way to it. Told one by one: told by the page, all of it was styled at every step. */
    const aside = () => document.querySelectorAll<HTMLElement>(`.${GIVES_WAY}`);
    /** They follow the swipe at once, no transition on the way. */
    const atOnce = () => {
      for (const part of [panel, ...aside()]) part.style.setProperty('--panel-ms', '0ms');
    };
    /** A sheet from below: it goes out down. */
    const down = () => side === 'bottom' || !window.matchMedia('(width >= 48rem)').matches;
    /** How far it goes to be out. */
    const span = () => (down() ? panel.offsetHeight : panel.offsetWidth);
    let phase: 'rest' | 'follow' | 'settle' | 'out' = 'rest';
    let out = 0;
    let way = 0;
    let timer = 0;
    let quiet = 0;
    let axis: 'x' | 'y' | null = null;
    let wheeled = false;
    /** `held`: up on a sheet where nothing scrolls – it moves nothing, the page behind neither. */
    let finger: { x: number; y: number; axis: 'x' | 'y' | null; held?: boolean } | null = null;
    /** The swipe's steps this way: when, and how far (px towards out). */
    let steps: { at: number; by: number }[] = [];
    /** Its top speed, and when it last had (about) that. */
    let top = { speed: 0, at: 0 };
    /** Sprung off, the trackpad still running on after it: its way, last and least step. */
    let tail: { way: number; last: number; least: number } | null = null;
    let spring: { stop: () => void } | null = null;
    let dropFinger: (() => void) | null = null;

    const put = (to: number) => {
      out = to;
      panel.style.setProperty('--panel-out', `${to}`);
      panel.toggleAttribute('data-out', to === 1);
      pulled(to);
      if (side !== 'sheet' || down()) return;
      for (const part of aside()) part.style.setProperty('--panel-away', `${to}`);
    };
    const reset = () => {
      window.clearTimeout(timer);
      spring?.stop();
      spring = null;
      steps = [];
      tail = null;
      phase = 'rest';
      out = 0;
      panel.style.removeProperty('--panel-out');
      panel.removeAttribute('data-out');
      for (const part of [panel, ...aside()]) {
        part.style.removeProperty('--panel-away');
        part.style.removeProperty('--panel-ms');
      }
      window.removeEventListener('wheel', onWheel, true);
      window.removeEventListener('pointerdown', onPress, true);
    };
    /** On its way: the swipe is the panel's, wherever the pointer is by now. */
    const take = () => {
      window.addEventListener('wheel', onWheel, { capture: true, passive: false });
      window.addEventListener('pointerdown', onPress, true);
    };
    const close = (pressed = false) => {
      window.clearTimeout(timer);
      if (wheeled) swallowSwipe(-1);
      // A field in it keeps what was typed (its blur saves).
      const at = document.activeElement;
      if (at instanceof HTMLElement && panel.contains(at)) at.blur();
      // Still there after all: it comes back in – soon where the press opened another thing in it.
      timer = window.setTimeout(() => settle(0), pressed ? 150 : 1000);
      closed();
    };
    /** All the way out: closed once the time to bring it back is over, `after` the swipe's end. */
    const leave = (after = 0) => {
      phase = 'out';
      window.clearTimeout(timer);
      if (down()) return close();
      timer = window.setTimeout(() => close(), after + times().grace);
    };
    /** The swipe's speed (px/ms, towards out) as it was let go. */
    const speed = () => {
      const last = steps.at(-1);
      if (!last) return 0;
      const recent = steps.filter((step) => last.at - step.at <= SPEED_MS);
      const took = last.at - recent[0]!.at;
      if (!took) return last.by / 16;
      return recent.slice(1).reduce((sum, step) => sum + step.by, 0) / took;
    };
    /** Springs out or in, `from` the speed it has. */
    const settle = (to: 0 | 1, from = 0) => {
      phase = 'settle';
      window.clearTimeout(timer);
      spring?.stop();
      atOnce();
      const arrive = () => {
        spring?.stop();
        spring = null;
        put(to);
        if (to) leave(wheeled ? SWIPE_QUIET_MS : 0);
        // In, the trackpad still running on: the panel's, till it is quiet (`letGo`).
        else if (wheeled) phase = 'follow';
        else reset();
      };
      const { slide } = times();
      if (!slide || out === to) return arrive();
      // Apple's spring: critically damped, its response half as long again as the movements set
      // (450 ms at the default, as a sheet's) – shorter, a small kick was torn away.
      const pace = (2 * Math.PI) / ((slide * 1.5) / 1000);
      const kick = (from * 1000) / span();
      const run = animate(out, to, {
        ...noBounce(pace),
        // In, no faster than it can still come to rest at the edge: past it a gap would show.
        velocity: to ? kick : Math.max(kick, -pace * out),
        restDelta: 0.0005,
        restSpeed: 0.005,
        onUpdate: (at) => {
          if (phase !== 'settle') return;
          if (to ? at > 0.999 : at < 0.0005) arrive();
          else put(Math.max(0, Math.min(1, at)));
        },
        onComplete: () => {
          if (phase === 'settle') arrive();
        },
      });
      spring = run;
      // It moves on in the very next frame, not one later.
      run.time = 1 / 60;
    };
    /** Let go at a speed: to where it would run on to; without one, on its way once it is some way there. */
    const letGo = (from = 0) => {
      if (phase !== 'follow') return;
      const kicked = Math.abs(from) >= KICK;
      const runsTo = out + (from * RUN_ON) / span();
      settle((kicked ? runsTo > 0.5 : out > (way > 0 ? 0.3 : 0.85)) ? 1 : 0, from);
    };
    /**
     * The fingers are off the trackpad: after a kick – short, or fast – its speed fades, little by
     * little. Fingers braking stop at once, or after a longer way. By the smoothed speed, not step by
     * step: browsers put uneven numbers of a trackpad's steps together.
     */
    const runsOn = () => {
      const now = Math.abs(speed());
      const last = steps.at(-1)!.at;
      const kicked = top.at - steps[0]!.at <= 250 || top.speed >= 0.8;
      const fading = last - top.at >= 80 && now <= 0.75 * top.speed && now >= 0.35 * top.speed;
      return steps.length > 5 && now >= KICK && kicked && fading;
    };
    /** Follows the swipe, `by` px towards out. */
    const move = (by: number, at: number) => {
      if (!by) return;
      // Taken hold of as it still slides in: from where it is. (Springing, `out` is where it is.)
      if (phase === 'rest')
        out = Number(getComputedStyle(panel).getPropertyValue('--panel-out')) || 0;
      if (Math.sign(by) !== way) steps = [];
      way = Math.sign(by);
      if (!steps.length) top = { speed: 0, at };
      steps.push({ at, by });
      const now = Math.abs(speed());
      if (now >= 0.9 * top.speed) top = { speed: Math.max(now, top.speed), at };
      const next = Math.max(0, Math.min(1, out + by / span()));
      if (phase === 'out' && next === 1) {
        // Still the swipe that took it out, running on: the time to bring it back is not on yet.
        if (!finger) leave(SWIPE_QUIET_MS);
        return;
      }
      if (phase === 'rest') {
        if (!next) return;
        take();
      }
      window.clearTimeout(timer);
      spring?.stop();
      spring = null;
      phase = 'follow';
      atOnce();
      put(next);
      if (next < 1) return;
      phase = 'out';
      if (!finger) leave(SWIPE_QUIET_MS);
    };

    function onWheel(event: WheelEvent) {
      if (event.ctrlKey || event.defaultPrevented) return;
      const dx = wheelX(event);
      // Out: each step on its own – a swipe back may begin a little slanted, the page scrolls on.
      if (axis === null || phase === 'out') {
        axis = Math.abs(dx) > Math.abs(event.shiftKey ? 0 : event.deltaY) ? 'x' : 'y';
        if (phase === 'rest' && (down() || takesSwipe(event.target, panel!, dx))) axis = 'y';
      }
      window.clearTimeout(quiet);
      quiet = window.setTimeout(() => {
        axis = null;
        wheeled = false;
        tail = null;
        steps = [];
        letGo();
      }, SWIPE_QUIET_MS);
      if (axis === 'y') return;
      // Not the browser's way back in its history, nor the page's or the calendar's under it.
      event.preventDefault();
      event.stopPropagation();
      wheeled = true;
      const by = -dx;
      const size = Math.abs(by);
      if (tail && by) {
        // A new swipe: the other way, or rising again. Else what still runs on moves nothing more.
        const again =
          Math.sign(by) !== tail.way || (size > Math.max(3 * tail.least, 6) && size > tail.last);
        tail = again ? null : { way: tail.way, last: size, least: Math.min(tail.least, size) };
        if (tail) {
          if (phase === 'out') leave(SWIPE_QUIET_MS);
          return;
        }
        steps = [];
      }
      move(by, event.timeStamp);
      if (phase !== 'follow' || !runsOn()) return;
      tail = { way, last: size, least: size };
      letGo(speed());
    }
    /** Over the panel at rest; on its way the window's takes it. */
    const onPanelWheel = (event: WheelEvent) => {
      if (phase === 'rest') onWheel(event);
    };
    function onPress(event: PointerEvent) {
      if (event.pointerType === 'mouse' && phase === 'out') close(true);
    }
    const onTouchStart = (event: TouchEvent) => {
      const swiping = finger !== null;
      dropFinger?.();
      const target = event.target;
      const touch = event.touches[0];
      if (event.touches.length !== 1 || !touch || !(target instanceof Element)) {
        // A second finger: the first one's swipe ends here, as if it was lifted.
        if (swiping && phase === 'out') leave();
        else if (swiping) letGo();
        return;
      }
      // On its way sideways the swipe is the panel's wherever the finger is, a sheet's only on it.
      if ((phase === 'rest' || down()) && !panel.contains(target)) return;
      const along = down() ? 'y' : 'x';
      finger = { x: touch.clientX, y: touch.clientY, axis: null };
      // Out, and a finger down again: it may be the one bringing it back.
      if (phase === 'out') window.clearTimeout(timer);
      // Springing, it stops under the finger.
      if (phase === 'settle') {
        spring?.stop();
        phase = 'follow';
      }
      steps = [];
      const onMove = (moved: TouchEvent) => {
        const now = moved.touches[0];
        if (!finger || !now) return;
        const dx = now.clientX - finger.x;
        const dy = now.clientY - finger.y;
        if (!finger.axis) {
          if (Math.hypot(dx, dy) < 3) return;
          const [by, across] = along === 'y' ? [dy, dx] : [dx, dy];
          const mine =
            phase !== 'rest' ||
            // Up, a sheet's list scrolls.
            ((along === 'x' || by > 0) && !takesSwipe(target, panel, -by, along === 'y'));
          finger.axis = Math.abs(by) > Math.abs(across) && mine ? along : along === 'y' ? 'x' : 'y';
          finger.held =
            along === 'y' &&
            finger.axis !== along &&
            Math.abs(dy) > Math.abs(dx) &&
            !scrollsIn(target, panel);
          // The button it began on goes along under the finger: let go there it is no press.
          if (finger.axis === along)
            target.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }));
        }
        if ((finger.axis === along || finger.held) && moved.cancelable) moved.preventDefault();
        if (finger.axis !== along) return;
        finger = { ...finger, x: now.clientX, y: now.clientY };
        move(along === 'y' ? dy : dx, moved.timeStamp);
      };
      const onEnd = (ended: TouchEvent) => {
        // Held still before it lifts: no kick.
        const kick = ended.timeStamp - (steps.at(-1)?.at ?? 0) < 80 ? speed() : 0;
        const swiped = finger?.axis === along;
        dropFinger?.();
        if (phase !== 'out') letGo(kick);
        else if (swiped) leave();
        else close(true);
      };
      const on = target as HTMLElement;
      on.addEventListener('touchmove', onMove, { passive: false });
      on.addEventListener('touchend', onEnd);
      on.addEventListener('touchcancel', onEnd);
      dropFinger = () => {
        finger = null;
        dropFinger = null;
        on.removeEventListener('touchmove', onMove);
        on.removeEventListener('touchend', onEnd);
        on.removeEventListener('touchcancel', onEnd);
      };
    };
    // There before the touch: Safari asks only then whether the finger is the panel's. By the listener
    // added in `onTouchStart` alone it was often too late – the whole page was pulled along.
    const claim = () => {};
    panel.addEventListener('wheel', onPanelWheel, { passive: false });
    panel.addEventListener('touchmove', claim, { passive: false });
    window.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
    return () => {
      window.clearTimeout(quiet);
      dropFinger?.();
      // Closed by the caret or Esc meanwhile: it goes on out from where it is.
      reset();
      panel.removeEventListener('wheel', onPanelWheel);
      panel.removeEventListener('touchmove', claim);
      window.removeEventListener('touchstart', onTouchStart, true);
    };
  }, [ref, side, there]);
}

/**
 * Blättern: `el`'s pages, side by side, glide sideways to `left` (px) – on from the `speed` (px/ms) a
 * swipe had when it turned the page, no stop between (Apple's spring without a bounce, as a swiped
 * panel's). `onArrive` as it is there; the return stops it where it is. With „Bewegung reduzieren“
 * it is there at once.
 */
export function useStripGlide() {
  const { ms, still } = useMotionTiming();
  return (el: HTMLElement, left: number, speed: number, onArrive: () => void): (() => void) => {
    const from = el.scrollLeft;
    const way = left - from;
    if (still || Math.abs(way) < 1) {
      el.scrollLeft = left;
      onArrive();
      return () => {};
    }
    // There (to the pixel, a page's width away) in about the time the movements set.
    const pace = 9 / (ms / 1000);
    // No faster than it can still come to rest there, and never away from it.
    const most = pace * Math.abs(way);
    const kick = Math.sign(way) * Math.max(0, Math.min(most, speed * 1000 * Math.sign(way)));
    let going = true;
    const arrive = () => {
      if (!going) return;
      going = false;
      run.stop();
      el.scrollLeft = left;
      onArrive();
    };
    const run = animate(from, left, {
      ...noBounce(pace),
      velocity: kick,
      restDelta: 1,
      restSpeed: 20,
      onUpdate: (at) => {
        if (!going) return;
        if (Math.abs(left - at) < 1) arrive();
        else el.scrollLeft = at;
      },
      onComplete: arrive,
    });
    // It moves on in the very next frame, not one later.
    run.time = 1 / 60;
    return () => {
      going = false;
      run.stop();
    };
  };
}

/** Begun this near the screen's left edge (px) a swipe is the phone's own, back to the page before. */
const SYSTEM_EDGE = 20;
/** From this speed (px/s) letting a row go decides by its way, not by how far it is. */
const ROW_KICK = 300;

/** What a row's swipe uncovers: `lead` at its left (swiped right), `trail` at its right. */
export type SwipeSide = 'lead' | 'trail';
const SIGN = { lead: 1, trail: -1 } as const;

/**
 * Zeile wischen: a row in `box` follows a finger sideways, as Apple's Mail (the user, 2026-12-24).
 * Let go a little way out it stays open, its actions there to press (`room`: how wide they are, 0:
 * nothing on that side, it does not move); past half the row the first of them is meant (`others`
 * goes to 0, the first takes all the room) and letting go does it (`onFar`). Touching anything else
 * closes it. By touch only: Motion's pan gesture, its direction told apart from a scroll by
 * `touch-action: pan-y` and the first px. Not Motion's `drag`: that measures every row for its layout.
 * `push`: the row alone is pushed over to a side, no actions beside it: it never stands open, let go
 * a third of the way or flicked it is meant.
 */
export function useRowSwipe(
  box: RefObject<HTMLElement | null>,
  {
    enabled,
    push = false,
    room,
    onFar,
  }: {
    enabled: boolean;
    push?: boolean;
    room: (side: SwipeSide) => number;
    onFar: (side: SwipeSide, speed: number) => void;
  },
) {
  const { ms, still, transition } = useMotionTiming();
  const x = useMotionValue(0);
  const width = useTransform(x, (at) => Math.abs(at));
  const others = useMotionValue(1);
  const wide = useMotionValue(0);
  const [side, setSide] = useState<SwipeSide | null>(null);
  const [open, setOpen] = useState(false);
  const finger = useRef<{
    target: EventTarget | null;
    side: SwipeSide | null;
    from: number;
    far: boolean;
    dead: boolean;
  } | null>(null);
  const spring = useRef<{ stop: () => void } | null>(null);
  const timer = useRef(0);
  /** What is done once the row is out – taken hold of again before that, it is not. */
  const outThen = useRef<(() => void) | null>(null);
  const isOut = () => {
    const then = outThen.current;
    outThen.current = null;
    then?.();
  };

  /** To its place, on from the speed it has – no faster than it can still come to rest there. */
  const settle = (to: number, speed = 0) => {
    window.clearTimeout(timer.current);
    spring.current?.stop();
    const arrive = () => {
      x.set(to);
      if (to === 0) setSide(null);
      else isOut();
    };
    const way = to - x.get();
    if (still || !way) return arrive();
    // Apple's spring without a bounce, as a swiped panel's (`usePanelSwipe`).
    const pace = (2 * Math.PI) / ((ms * 1.5) / 1000);
    const kick = Math.max(0, Math.min(pace * Math.abs(way), speed * Math.sign(way)));
    spring.current = animate(x, to, {
      ...noBounce(pace),
      velocity: Math.sign(way) * kick,
      restDelta: 0.5,
      restSpeed: 10,
      onComplete: arrive,
    });
  };
  const close = (speed = 0) => {
    setOpen(false);
    settle(0, speed);
  };
  /** Out of the list with what was done (or is, once out: `then`); still there after a while, back again. */
  const goOut = (to: SwipeSide, speed = 0, then: (() => void) | null = null) => {
    setOpen(false);
    outThen.current = then;
    settle(SIGN[to] * (box.current?.offsetWidth ?? 0), speed);
    // Longer than the spring takes to rest.
    timer.current = window.setTimeout(() => settle(0), 1000 + 2 * ms);
  };
  // Gone before it was out (another tab): done all the same.
  const ended = useEffectEvent(() => {
    window.clearTimeout(timer.current);
    spring.current?.stop();
    isOut();
  });
  useEffect(() => () => ended(), []);

  // Open: a touch anywhere but on its actions closes it, and in its list does nothing else.
  const touched = useEffectEvent((event: PointerEvent) => {
    const { target, pointerId } = event;
    const row = box.current;
    if (!row || !(target instanceof Element)) return;
    const own = row.contains(target);
    if (own && target.closest('[data-swipe-actions]')) return;
    if (!row.closest('[role=grid], [role=log]')?.contains(target)) return close();
    // Another row: at once. Its own words: swiped on it goes from where it is, let go it closes.
    if (own) finger.current = null;
    else close();
    const lift = new AbortController();
    const lifted = (end: PointerEvent) => {
      if (end.pointerId !== pointerId) return;
      lift.abort();
      // Before React Aria hears of it, which would open the mail under the finger.
      if (end.type === 'pointerup') cancelPress(target);
      if (own && !finger.current?.side) close();
    };
    const options = { capture: true, signal: lift.signal };
    window.addEventListener('pointerup', lifted, options);
    window.addEventListener('pointercancel', lifted, options);
  });
  useEffect(() => {
    if (!open) return;
    window.addEventListener('pointerdown', touched, true);
    return () => window.removeEventListener('pointerdown', touched, true);
  }, [open]);

  const setFar = (at: { far: boolean }, far: boolean) => {
    if (at.far === far) return;
    at.far = far;
    animate(others, far ? 0 : 1, transition);
  };
  const onPanSessionStart = (event: PointerEvent, info: PanInfo) => {
    finger.current = {
      target: event.target,
      side: null,
      from: 0,
      far: false,
      dead: event.pointerType === 'mouse' || info.point.x < SYSTEM_EDGE,
    };
  };
  /** Something in the row is moved by it itself: a voice message's line, a wide table. */
  const taken = ({ target }: { target: EventTarget | null }, by: number) =>
    !!box.current && takesSwipe(target, box.current, by);
  const onPan = (_: PointerEvent, { offset }: PanInfo) => {
    const at = finger.current;
    if (!at || at.dead) return;
    if (!at.side) {
      if (Math.hypot(offset.x, offset.y) < LONG_PRESS_SLOP) return;
      const to = side && Math.abs(x.get()) >= 1 ? side : offset.x > 0 ? 'lead' : 'trail';
      const sideways = Math.abs(offset.x) >= Math.abs(offset.y);
      if (!enabled || !sideways || !room(to) || taken(at, -offset.x)) {
        at.dead = true;
        return;
      }
      if (at.target) cancelPress(at.target);
      window.clearTimeout(timer.current);
      spring.current?.stop();
      outThen.current = null;
      // Not `set`: the last swipe's way there would run on.
      others.jump(1);
      wide.set(room(to));
      at.side = to;
      at.from = x.get() - offset.x;
      setSide(to);
    }
    const full = box.current?.offsetWidth ?? 0;
    const way = Math.max(0, Math.min(full, SIGN[at.side] * (at.from + offset.x)));
    x.set(SIGN[at.side] * way);
    // Never where its actions just stand open.
    setFar(at, way > Math.max(full / 2, room(at.side) * 1.2));
  };
  const onPanEnd = (event: PointerEvent, { velocity }: PanInfo) => {
    const at = finger.current;
    finger.current = null;
    if (!at?.side) return;
    const speed = SIGN[at.side] * velocity.x;
    if (push) {
      const third = (box.current?.offsetWidth ?? 0) / 3;
      const goes = Math.abs(speed) > ROW_KICK ? speed > 0 : Math.abs(x.get()) > third;
      if (!goes || event.type === 'pointercancel') return close(velocity.x);
      return onFar(at.side, velocity.x);
    }
    if (at.far && event.type !== 'pointercancel') return onFar(at.side, velocity.x);
    setFar(at, false);
    const opens = Math.abs(speed) > ROW_KICK ? speed > 0 : Math.abs(x.get()) > room(at.side) / 2;
    if (!opens) return close(velocity.x);
    setOpen(true);
    settle(SIGN[at.side] * room(at.side), velocity.x);
  };
  return {
    side,
    x,
    width,
    others,
    wide,
    close,
    goOut,
    pan: {
      onPanSessionStart,
      onPan,
      onPanEnd,
      style: { touchAction: 'pan-y' } as CSSProperties,
    },
  };
}

/** A finger down for less (ms) shows nothing yet: it may be a scroll (Android's `TAP_TIMEOUT`). */
const HOLD_SHOWN_AFTER = 100;
/** How long (ms) its ground takes to come. */
const HOLD_GROUND_MS = 150;
/** What a held part has for a shadow without its ground, until that is gone. */
const ownShadow = new WeakMap<Element, string>();
/** How far (px) its longer side draws in, and the least of its size that is left. */
const HOLD_DEPTH = 14;
const HOLD_LEAST = 0.94;

/**
 * Halten: a finger on something that brings a menu when held (`useRowMenu`) is felt – a ground comes
 * under it and it goes down slowly, all the way by the time the menu opens (`ms`); then it springs
 * back up and keeps the ground while the menu is there (`spring`), or comes out of the page on the
 * menu's ground if that hangs under it (`lift`, which says where it stands). Let go or scrolled away, all of it goes at once
 * (`letGo`). After Material's pressed state and Compose's `clickable`: nothing at first, so a
 * list scrolled does not flicker, then the thing's own ink over it – seen on a black row too.
 * On `scale` and the shadow, not `transform`: that one is the lists' own movements'.
 *
 * Its ground is the part's – or the one inside marked `data-hold-ground` (a message's bubble, not the
 * box with name and time around it); `false` there: none, words without a bubble only go down. What
 * comes out of the page is that part too – or the one marked `data-lift-room` (the message with its
 * face, name and time; the user, 2026-12-25), on a card so many px larger (`atRest`).
 */
export function holdDown(part: HTMLElement, ms: number) {
  const inside = part.querySelector<HTMLElement>('[data-hold-ground]');
  const under = inside?.dataset.holdGround === 'false' ? null : (inside ?? part);
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Pressed again while its ground still goes: its own shadow, not that with the ground.
  const boxShadow = under && (ownShadow.get(under) ?? getComputedStyle(under).boxShadow);
  if (under && boxShadow) ownShadow.set(under, boxShadow);
  const own = boxShadow && boxShadow !== 'none' ? `, ${boxShadow}` : '';
  const ground = (ink: string) => `inset 0 0 0 100vmax ${ink}${own}`;
  const easing = MOTION_EASE_CSS;
  const come = (on: HTMLElement | null, frames: PropertyIndexedKeyframes, duration: number) =>
    on?.animate(frames, { delay: HOLD_SHOWN_AFTER, duration, easing, fill: 'forwards' });
  const lit = come(
    under,
    {
      boxShadow: [
        ground('transparent'),
        ground('color-mix(in oklab, currentColor 10%, transparent)'),
      ],
    },
    HOLD_GROUND_MS,
  );
  const size = Math.max(part.offsetWidth, part.offsetHeight, 1);
  const down = come(
    still ? null : part,
    { scale: ['1', String(Math.max(HOLD_LEAST, 1 - HOLD_DEPTH / size))] },
    ms - HOLD_SHOWN_AFTER,
  );
  /** The way it came back again, a step faster than the rest moves; gone where nothing was seen yet. */
  const back = (movement: Animation | undefined) => {
    if (!movement || movement.playbackRate < 0) return;
    const way = Number(movement.currentTime ?? 0) - HOLD_SHOWN_AFTER;
    const gone = () => {
      movement.cancel();
      if (under && movement === lit) ownShadow.delete(under);
    };
    if (way <= 0) return gone();
    movement.playbackRate = -Math.max(way / oneFaster(motionMs()), 1);
    movement.play();
    movement.onfinish = gone;
  };
  let drop: (() => void) | undefined;
  return {
    spring: () => back(down),
    /** Out of the page, and its box there – as it stands at rest, not gone down. */
    lift: () => {
      back(down);
      back(lit);
      const thing = part.querySelector<HTMLElement>('[data-lift-room]') ?? inside ?? part;
      drop = liftOut(thing, part, still);
      return { held: thing, ...atRest(thing) };
    },
    letGo: () => {
      back(down);
      back(lit);
      drop?.();
    },
  };
}

/** The corners of a thing that has none of its own (px, shadcn's `rounded-lg`). */
const LIFT_CORNER = 10;

/**
 * A picture of `thing` that looks as it does in the page though it lies elsewhere: a copy in empty
 * copies of all that is around it – what it has from them (its font, their variables, `group-…`) goes on
 * reaching it. They take no room, but for the ones it asks how wide they are (`@container`).
 */
function twinOf(thing: HTMLElement) {
  const copy = stillCopy(thing);
  const set = (part: HTMLElement, look: Record<string, string>) => {
    for (const [name, value] of Object.entries(look))
      part.style.setProperty(name, value, 'important');
  };
  set(copy, {
    position: 'absolute',
    margin: '0',
    transform: 'none',
    // To the fraction of a px: else its words would break elsewhere.
    width: getComputedStyle(thing).width,
    height: getComputedStyle(thing).height,
  });
  let twin = copy;
  for (let box = thing.parentElement; box && box !== document.body; box = box.parentElement) {
    const around = box.cloneNode(false) as HTMLElement;
    around.removeAttribute('id');
    const look = getComputedStyle(box);
    const asked = !!look.containerType && look.containerType !== 'normal';
    const inner = box.clientWidth - parseFloat(look.paddingLeft) - parseFloat(look.paddingRight);
    set(
      around,
      asked
        ? {
            display: 'block',
            position: 'static',
            'box-sizing': 'content-box',
            width: `${inner}px`,
            'min-width': '0',
            'max-width': 'none',
            height: 'auto',
            'min-height': '0',
            margin: '0',
            padding: '0',
            border: '0',
            background: 'none',
            'box-shadow': 'none',
            overflow: 'visible',
            transform: 'none',
            opacity: '1',
          }
        : { display: 'contents' },
    );
    around.append(twin);
    twin = around;
  }
  return { twin, copy };
}

/**
 * Abheben: the page blurs and darkens as behind shadcn's dialog, but for `thing`, which stands out of
 * it with a menu's shadow, as on an iPhone (the user, 2026-12-25). What stands there is a picture of it
 * (`twinOf`) over the veil, the thing itself not seen meanwhile: the browser scrolls a list by itself, a
 * frame ahead of all that follows by script, so a hole in the veil and a shadow shook around the row in
 * it. The picture, its shadow and its menu all follow in the same frame and stand still to each other. It takes no press (the thing under it does) and lies under the menu,
 * which comes into the page after it. Returns what ends it.
 */
function liftOut(thing: HTMLElement, part: HTMLElement, still: boolean) {
  const veil = document.createElement('div');
  veil.className =
    'pointer-events-none fixed inset-0 z-50 bg-black/10 supports-backdrop-filter:backdrop-blur-xs';
  const shade = document.createElement('div');
  shade.className = 'pointer-events-none fixed z-50 shadow-lg ring-1 ring-foreground/10';
  const frame = document.createElement('div');
  frame.className =
    'pointer-events-none fixed z-50 overflow-hidden **:animate-none! **:transition-none!';
  frame.inert = true;
  const look = getComputedStyle(thing);
  const { twin, copy } = twinOf(thing);
  frame.append(twin);
  const parts = [veil, shade, frame];
  for (const each of parts) {
    each.ariaHidden = 'true';
    each.dataset.slot = 'lift';
  }
  const own = [
    look.borderTopLeftRadius,
    look.borderTopRightRadius,
    look.borderBottomRightRadius,
    look.borderBottomLeftRadius,
  ].map((corner) => parseFloat(corner) || 0);
  const corners = own.some((corner) => corner > 0) ? own : own.map(() => LIFT_CORNER);
  let last = '';
  const seen = seenOf(thing);
  // After Motion has written the frame's places: before it, the picture was one frame behind.
  const follow = () => {
    const { left, top, width, height } = seen();
    const { x, y, ...full } = atRest(thing);
    const now = [left, top, width, height, x, y].join();
    if (now === last) return;
    last = now;
    const box = {
      left: `${left}px`,
      top: `${top}px`,
      width: `${width}px`,
      height: `${height}px`,
      borderRadius: corners
        .map((corner) => `${Math.min(corner, width / 2, height / 2)}px`)
        .join(' '),
      // Out of its list, or taken out of the page: nothing to show.
      visibility: width && height ? '' : 'hidden',
    };
    Object.assign(shade.style, box);
    Object.assign(frame.style, box);
    // Half under its page's head: only what is seen of it.
    const beside = (full.width - thing.offsetWidth) / 2;
    const over = (full.height - thing.offsetHeight) / 2;
    copy.style.setProperty('left', `${x - left + beside}px`, 'important');
    copy.style.setProperty('top', `${y - top + over}px`, 'important');
  };
  follow();
  motionFrame.postRender(follow, true);
  document.body.append(...parts);
  // A row gets the menu's own ground, picked too (the user, 2026-12-25: white, no grey) – but a
  // message's bubble keeps its colour, and what is open its black one with light words. A card larger
  // than the thing (`data-lift-room`) is the ground itself: it comes and goes with its shadow.
  const card = 'liftRoom' in thing.dataset;
  if (card) shade.style.backgroundColor = 'var(--popover)';
  shade.style.color = 'var(--primary-foreground)';
  const keeps = 'holdGround' in thing.dataset || look.color === getComputedStyle(shade).color;
  if (!keeps && !card) {
    copy.style.setProperty('background-color', 'var(--popover)', 'important');
    // What it draws behind its words (`-z-10`: the side bar's picked place) stays over that ground.
    copy.style.isolation = 'isolate';
  }
  const { opacity } = thing.style;
  const { aside } = atRest(thing);
  const timing = { easing: MOTION_EASE_CSS, fill: 'both' } as const;
  if (!still) {
    const soon = { ...timing, duration: oneFaster(motionMs()) };
    for (const each of [veil, shade]) each.animate({ opacity: [0, 1] }, soon);
    // Up from where the finger has pressed it down to, and its ink goes.
    const { scale } = getComputedStyle(part);
    if (scale && scale !== 'none')
      for (const each of [shade, frame]) each.animate({ scale: [scale, '1'] }, soon);
    if (aside) frame.animate({ translate: [`${-aside}px`, '0px'] }, soon);
    // The ink lies on the thing itself, or on the ground in it (a message's bubble).
    const inked = thing.querySelector('[data-hold-ground]') ?? thing;
    const inkedCopy = inked === thing ? copy : copy.querySelector('[data-hold-ground]');
    inkedCopy?.animate(
      { boxShadow: [getComputedStyle(inked).boxShadow, getComputedStyle(inkedCopy).boxShadow] },
      soon,
    );
  }
  thing.style.opacity = '0';
  return () => {
    // From a card it goes back to its place first: seen there already, it would stand double.
    if (!card || still) thing.style.opacity = opacity;
    const gone = () => {
      thing.style.opacity = opacity;
      cancelFrame(follow);
      for (const each of parts) each.remove();
    };
    if (still) return gone();
    if (aside)
      frame.animate(
        { translate: ['0px', `${-aside}px`] },
        { ...timing, duration: oneFaster(motionMs()) },
      );
    // The menu's ground goes with its shadow: in the dark theme it is not the page's.
    if (!keeps && !card) {
      const ground = getComputedStyle(copy).backgroundColor;
      copy.style.removeProperty('background-color');
      copy.animate(
        { backgroundColor: [ground, getComputedStyle(thing).backgroundColor] },
        { ...timing, duration: oneFaster(motionMs()) },
      );
    }
    for (const each of [veil, shade]) {
      const from = getComputedStyle(each).opacity;
      const going = each.animate(
        { opacity: [Number(from), 0] },
        { ...timing, duration: oneFaster(motionMs()) },
      );
      going.onfinish = gone;
    }
  };
}

/**
 * Platz machen: `list` scrolls `px` further than its end – else its last rows could not go up for the
 * menu under them (`useHeldMenu`, the user, 2026-12-25). Nothing in it moves or changes its size: the
 * room hangs out of a box without height. Returns what gives it back, gliding to the end if the list
 * stands past it. `roomOf` says how much a list has just now.
 */
export function makeRoom(list: HTMLElement, px: number) {
  const box = document.createElement('div');
  box.ariaHidden = 'true';
  box.className = 'pointer-events-none h-0 w-px shrink-0';
  const { display, rowGap } = getComputedStyle(list);
  // Nor the gap between two rows, before it.
  if (/flex|grid/.test(display)) box.style.marginTop = `${-(parseFloat(rowGap) || 0)}px`;
  const room = document.createElement('div');
  // From the end of what is in it, over the list's own padding.
  room.style.height = `${px + (parseFloat(getComputedStyle(list).paddingBottom) || 0)}px`;
  box.append(room);
  list.append(box);
  list.dataset.room = String(px);
  const gone = () => {
    box.remove();
    delete list.dataset.room;
  };
  return () => {
    const past = pastEnd(list);
    if (past <= 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return gone();
    animate(list.scrollTop, list.scrollTop - past, {
      duration: oneFaster(motionMs()) / 1000,
      ease: MOTION_EASE,
      onUpdate: (top) => (list.scrollTop = top),
      onComplete: gone,
    });
  };
}
export const roomOf = (list: HTMLElement) => Number(list.dataset.room ?? 0);
/** So far (px) the list stands past its own end, in that room; negative before it. */
export const pastEnd = (list: HTMLElement) =>
  list.scrollTop + list.clientHeight - (list.scrollHeight - roomOf(list));

/**
 * What goes along as the keyboard comes and goes (`glideWithKeyboard`): by which of its edges it is
 * followed – `bottom` for what stands on its lower one while its height changes – or `height`: it
 * stays, its height goes along (a head's picture, which would be drawn smaller at once).
 */
export const WITH_KEYBOARD = 'data-with-keyboard';
const KEYBOARD_GLIDE = 'with-keyboard';

/** The field typed in shows again itself (`fieldAhead`). */
let fieldBack = () => {};

/**
 * iOS looks where the caret is as the keyboard comes and pushes the whole page up where that is
 * still under it. So the field typed in stands at its goal from the start, not seen, and a copy of
 * it goes the way (`px`) with the box around it.
 */
function fieldAhead(field: HTMLElement, px: number, timing: KeyframeAnimationOptions) {
  const copy = field.cloneNode(true) as HTMLElement;
  for (const name of ['id', 'contenteditable', 'role', 'aria-label']) copy.removeAttribute(name);
  copy.inert = true;
  Object.assign(copy.style, {
    position: 'absolute',
    margin: '0',
    left: `${field.offsetLeft}px`,
    top: `${field.offsetTop}px`,
    width: `${field.offsetWidth}px`,
    height: `${field.offsetHeight}px`,
  });
  field.after(copy);
  // A long message scrolled down: not copied along.
  copy.scrollTop = field.scrollTop;
  const ahead = field.animate(
    { transform: [`translateY(${-px}px)`, 'none'], opacity: [0, 0] },
    timing,
  );
  fieldBack = () => {
    fieldBack = () => {};
    ahead.cancel();
    copy.remove();
  };
  ahead.onfinish = fieldBack;
}

/** Longer (ms) than iOS takes to look where the caret is. */
const LOOKED_MS = 300;

/**
 * The keyboard comes where its room is made already (a chat's camera stood there): nothing glides,
 * but iOS pushes the page up all the same while it sees the field typed in.
 */
export const holdForKeyboard = (field: HTMLElement) =>
  fieldAhead(field, 0, { duration: LOOKED_MS });

/**
 * How much of its `way` the page has gone (0 to 1) with `px` of what is `over` px high pulled down: it
 * stays right on it, and as its own way is the shorter one (the bar stands under it again) it comes
 * to rest softly at the end instead of stopping dead.
 */
function goneWith(px: number, over: number, way: number) {
  const spare = over - way;
  if (spare <= 0 || 2 * spare > over) return px / over;
  return px < over - 2 * spare ? px / way : 1 - (over - px) ** 2 / (4 * spare * way);
}

/**
 * Mit der Tastatur (the user, 2026-12-25): a phone's keyboard comes or goes and `change` gives the
 * page its other height at once; what is marked (`WITH_KEYBOARD`) glides from where it stood to its
 * new place, in one movement – by `transform`, nothing but a `height` is laid out on the way. Marked parts may
 * stand in each other: each goes only what the one around it does not.
 *
 * With something of the page's own in the keyboard's place (`ride`: it is `over` px high, `px` of them
 * down, on its way `up` or not) the page goes along right on it instead, under a finger too (the user,
 * 2026-12-27): told by the function returned how far down it is – `null`: it is there.
 */
export function glideWithKeyboard(
  change: () => void,
  ride?: { over: number; px: number; up: boolean },
): (px: number | null) => void {
  let px: number | null = ride?.px ?? 0;
  let runs: Animation[] = [];
  let most = 0;
  const follow = () => {
    if (!ride) return;
    for (const run of runs) {
      if (px === null) run.cancel();
      else {
        const gone = goneWith(px, ride.over, most);
        run.currentTime = (ride.up ? 1 - gone : gone) * Number(run.effect?.getTiming().duration);
      }
    }
  };
  const tell = (to: number | null) => {
    px = to;
    follow();
  };
  if (!ride && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    change();
    return tell;
  }
  const edgeOf = (part: HTMLElement) => {
    const { top, bottom, height } = part.getBoundingClientRect();
    return { '': top, bottom, height }[part.getAttribute(WITH_KEYBOARD) ?? ''] ?? top;
  };
  // Also from the middle of the last way: seen where it is just now.
  const stood = new Map(
    [...document.querySelectorAll<HTMLElement>(`[${WITH_KEYBOARD}]`)].map((part) => [
      part,
      edgeOf(part),
    ]),
  );
  change();
  // A list goes back to its end only once it hears of its new height (`MessageList`): after that,
  // still before anything is drawn.
  const heard = new ResizeObserver(() => {
    heard.disconnect();
    fieldBack();
    for (const part of stood.keys())
      for (const run of part.getAnimations()) if (run.id === KEYBOARD_GLIDE) run.cancel();
    // There already, before anything was drawn.
    if (px === null) return;
    const ways = new Map([...stood].map(([part, was]) => [part, was - edgeOf(part)]));
    const timing = {
      id: KEYBOARD_GLIDE,
      duration: motionMs(),
      easing: ride ? 'linear' : MOTION_EASE_CSS,
    };
    runs = [];
    for (const [part, way] of ways) {
      const around = part.parentElement?.closest<HTMLElement>(`[${WITH_KEYBOARD}]`);
      const own = way - ((around && ways.get(around)) ?? 0);
      if (Math.abs(own) < 1) continue;
      runs.push(
        part.animate(
          part.getAttribute(WITH_KEYBOARD) === 'height'
            ? { height: [`${stood.get(part)}px`, `${edgeOf(part)}px`] }
            : { transform: [`translateY(${own}px)`, 'none'] },
          timing,
        ),
      );
    }
    if (ride) {
      most = Math.max(...[...ways.values()].map(Math.abs));
      for (const run of runs) run.pause();
      return follow();
    }
    const field = document.activeElement;
    const box = field?.closest<HTMLElement>(`[${WITH_KEYBOARD}]`);
    const up = (box && ways.get(box)) ?? 0;
    if (field instanceof HTMLElement && up >= 1) fieldAhead(field, up, timing);
  });
  heard.observe(document.documentElement);
  return tell;
}

const HEAD_GLIDE = 'head-glide';

/**
 * A phone's head stands `by` px higher at once, as another tab's list is scrolled so much further
 * (`useHeadRide`): it glides there, over the scrolling that holds it (that is its `translate`).
 */
export function glideHead(page: HTMLElement, by: number) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const timing = { duration: motionMs(), easing: MOTION_EASE_CSS };
  for (const part of page.querySelectorAll<HTMLElement>('[data-head-host] > *, .head-ride')) {
    if (part.closest('[inert]')) continue;
    // The head by its place: Safari 27 paints none of it while a `transform` moves it.
    const byPlace = !part.matches('.head-ride');
    // Where it rests now: in a list `useHeadRide` says it.
    const rest = byPlace ? parseFloat(part.style.bottom) || 0 : 0;
    // Still gliding for the last tab: on from where it is.
    const last = part.getAnimations().find((run) => run.id === HEAD_GLIDE);
    let left = 0;
    if (last) {
      const { bottom, transform } = getComputedStyle(part);
      const to = (last.effect as KeyframeEffect).getKeyframes().at(-1)?.bottom;
      if (byPlace) left = parseFloat(bottom) - (parseFloat(String(to)) || 0);
      else if (transform !== 'none') left = new DOMMatrixReadOnly(transform).m42;
      last.cancel();
    }
    part.animate(
      byPlace
        ? { bottom: [`${rest - by + left}px`, `${rest}px`] }
        : { transform: [`translateY(${by + left}px)`, 'none'] },
      { ...timing, id: HEAD_GLIDE },
    );
  }
}

/** How far (px) `element` still is below the place it glides to with the keyboard. */
export function glideLeft(element: Element): number {
  let left = 0;
  // Its own too: the field typed in is there already (`fieldAhead`).
  for (
    let part: Element | null = element;
    part;
    part = part.parentElement?.closest(`[${WITH_KEYBOARD}]`) ?? null
  ) {
    const { transform } = getComputedStyle(part);
    if (transform !== 'none') left += new DOMMatrixReadOnly(transform).m42;
  }
  return left;
}

/** So much of its width an action must have for its icon and word to begin to show, and to stand there. */
const WORD_FROM = 0.6;
const WORD_THERE = 0.95;
/** How blurred (px) they begin. */
const WORD_BLUR = 4;

/**
 * What is written on an action a swipe uncovers (`useRowSwipe`): nothing while it is too narrow for it,
 * then clearer with every px the finger goes on – and gone the same way as it gets narrow again.
 */
export function useSwipeWord(
  { width, others, wide }: Pick<ReturnType<typeof useRowSwipe>, 'width' | 'others' | 'wide'>,
  { index, count }: { index: number; count: number },
) {
  const { still } = useMotionTiming();
  const shown = useTransform(() => {
    const part = (index === 0 ? 1 : others.get()) / (1 + (count - 1) * others.get());
    const own = (width.get() * part) / (wide.get() / count || 1);
    return Math.max(0, Math.min(1, (own - WORD_FROM) / (WORD_THERE - WORD_FROM)));
  });
  const filter = useTransform(() =>
    still || shown.get() === 1 ? 'none' : `blur(${WORD_BLUR * (1 - shown.get())}px)`,
  );
  return { opacity: shown, filter };
}

/**
 * Ausweichen: what gives way to a side panel by its margin – or the room beside a page that is
 * scrolled past one, by its width – as the panel slides (`usePanelSlide`).
 */
export function useStepAside() {
  return { className: `${GIVES_WAY} transition-[margin-right,width]`, style: usePanelTiming() };
}

/** One of its two ways is so many times as long as a movement: it is to be read. */
const HINT_LONG = 3;

/**
 * Weg zeigen: `children` (an arrow, 20px) goes from the left end of its box to the right one, twice, and
 * is gone – what a finger can do there, said as it begins (the user, 2026-12-27: a video locked by
 * sliding). Without movement it lights up twice in the middle.
 */
export function WayHint({ className, children }: { className?: string; children: ReactNode }) {
  const { ms, still } = useMotionTiming();
  const time = { duration: (ms * HINT_LONG) / 1000, repeat: 1 };
  return (
    <div aria-hidden className={cn('pointer-events-none pr-5', className)}>
      <motion.div
        className="*:size-5"
        initial={{ opacity: 0 }}
        animate={{
          opacity: [0, 1, 1, 0],
          transform: still ? 'translateX(50%)' : ['translateX(0%)', 'translateX(100%)'],
        }}
        transition={{
          opacity: { ...time, times: [0, 0.25, 0.75, 1], ease: 'linear' },
          transform: still ? { duration: 0 } : { ...time, ease: MOTION_EASE },
        }}
      >
        {children}
      </motion.div>
    </div>
  );
}

/** The way the plane of `MotionSample` flies: up and down in waves, level at both ends (-1 to 1). */
const FLIGHT_WAVES = 1.5;
const flightAt = (part: number) => Math.sin(part * FLIGHT_WAVES * 2 * Math.PI);
/** How far up and down, in % of the row's height, and how far its nose turns, in degrees. */
const FLIGHT = { swing: 20, turn: 14 };
/** Its trail, over a box of 100 by 100. */
const FLIGHT_TRAIL = `M${Array.from(
  { length: 101 },
  (_, at) => `${at} ${(50 - FLIGHT.swing * flightAt(at / 100)).toFixed(2)}`,
).join('L')}`;

/**
 * How long a movement takes, to look at under the choice of it: a paper plane in one's colour crosses
 * the whole row each time another is picked, in that time, on the curve of all, its trail behind it. A
 * picture, nothing one could take hold of: a dot on a line looked like a slider (the user, 2026-12-28).
 */
export function MotionSample({ color }: { color: AccentColor }) {
  const { ms, still } = useMotionTiming();
  const way = useMotionValue(1);
  const flown = useRef(ms);
  useEffect(() => {
    if (flown.current === ms) return;
    flown.current = ms;
    if (still) return;
    way.set(0);
    const flight = animate(way, 1, { duration: ms / 1000, ease: MOTION_EASE });
    return () => flight.complete();
  }, [ms, still, way]);
  const across = useTransform(way, (part) => `translateX(${part * 100}%)`);
  const swing = useTransform(way, (part) => {
    const slope = Math.cos(part * FLIGHT_WAVES * 2 * Math.PI);
    return `translateY(${-FLIGHT.swing * flightAt(part)}%) rotate(${-FLIGHT.turn * slope}deg)`;
  });
  const behind = useTransform(way, (part) => `inset(0 ${(1 - part) * 100}% 0 0)`);
  return (
    <div aria-hidden className={cn('pointer-events-none w-full pr-5', rowHeightClass)}>
      <div className="relative size-full">
        <motion.svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full text-muted-foreground"
          style={{ clipPath: behind }}
        >
          <path
            d={FLIGHT_TRAIL}
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeDasharray="1 6"
            vectorEffect="non-scaling-stroke"
          />
        </motion.svg>
        <motion.div className="absolute inset-0" style={{ transform: across }}>
          <motion.div className="flex h-full w-5 items-center" style={{ transform: swing }}>
            <PaperPlaneRightIcon
              weight="fill"
              className="size-5"
              style={{ color: accentColor(color) }}
            />
          </motion.div>
        </motion.div>
      </div>
    </div>
  );
}

/**
 * An seine Stelle: a popover that takes the place of a menu just picked in (`ConfirmDialog`) stands
 * there at once. The menu goes in the same moment; faded in, there was nothing for a while between the
 * two (the user, 2026-12-25).
 */
export const IN_ITS_PLACE = 'data-entering:animate-none';

/** Überblenden: what fades from one look to another (by a class it gains, `dark:`) – as long as set. */
export function useFade() {
  const { ms, still } = useMotionTiming();
  return {
    className: 'transition-opacity',
    style: { transitionDuration: `${still ? 0 : ms}ms` },
  };
}

/** Where a picture stands in the window. */
type PictureBox = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;

/** A picture that goes: how much of it was there (1: all of it), and where it stood. */
interface LeftPicture {
  node: ReactNode;
  opacity: number;
  box: PictureBox;
}

/** The picture a head shows, and what it is fading from since when (`FadeSwitch`). */
interface ShownPicture {
  at: string;
  node: ReactNode;
  place: HTMLElement;
  /** `since` not set: they stand until the new one has loaded. */
  from: { pictures: readonly LeftPicture[]; since: number | null } | null;
}
let shownPicture: ShownPicture | null = null;
/** What the head gone in this very commit showed, and when, for the one that comes with it. */
let leftPicture: { shown: ShownPicture; time: number } | null = null;
/** So long at most the last one stands while the new one loads. */
const PICTURE_WAITS_MS = 2000;
/** From a head beside a list to one over its whole width: what goes runs out so far at its left, no edge. */
const PICTURE_EDGE = '10rem';
/** Less of a picture than this is none. */
const PICTURE_SEEN = 0.02;

/**
 * What a head shows at a time, to go on from: its picture, standing in `box` – and, left in the
 * middle of a fade, what is still there of those before it.
 */
function picturesSeen(
  { node, from }: ShownPicture,
  box: PictureBox,
  now: number,
  ms: number,
): readonly LeftPicture[] {
  if (from?.since === null) return from.pictures;
  const there = from ? Math.min(1, (now - from.since) / ms) : 1;
  return [
    ...(from?.pictures ?? []).map((each) => ({ ...each, opacity: each.opacity * (1 - there) })),
    { node, opacity: there, box },
  ].filter((each) => each.opacity > PICTURE_SEEN);
}

/**
 * Überblenden of one picture for another in the same place (a page's banner, another area opened):
 * the new one fades in as the last one fades out, once it has loaded (`PICTURE_WAITS_MS`) – before,
 * it came up half faded in. A page without one (`at` empty) counts too: the last one fades out to
 * nothing, the next one in from it (the user, 2026-12-25). The same one again just stands. `at`:
 * which one. What goes stays as it was seen (the user, 2026-12-25: it jumped): where it stood, also
 * under a head of another width (beside a list), and as far as it had come in, clicked on quickly.
 * Another page's head is made anew, often twice while it loads – so what stood there is
 * kept beside the components, and the one made next goes on where the fade was. Only for the one
 * place a page has it: its head. Not on a phone: there the picture comes and goes with its page
 * („Seiten schieben“).
 */
export function FadeSwitch({ at, children }: { at: string; children: ReactNode }) {
  return (
    <FadingPicture key={at} at={at}>
      {children}
    </FadingPicture>
  );
}

function FadingPicture({ at, children }: { at: string; children: ReactNode }) {
  const { ms, still } = useMotionTiming();
  const phone = useMediaQuery(NARROW_QUERY);
  // Read while the last one still stands: it takes itself away in the commit that brings this one.
  const [{ from, delay }, setFade] = useState<{
    from: ShownPicture['from'];
    delay: number;
    /** Where the last head's picture stood – read here: as it goes, the next page moves it already. */
    stood?: PictureBox;
  }>(() => {
    const now = performance.now();
    const last = shownPicture;
    if (!last || still || phone) return { from: null, delay: 0 };
    const stood = last.place.getBoundingClientRect();
    const from =
      last.at === at ? last.from : { pictures: picturesSeen(last, stood, now, ms), since: null };
    const past = from?.since == null ? 0 : now - from.since;
    return from && past < ms ? { from, delay: -past, stood } : { from: null, delay: 0 };
  });
  const waits = from !== null && from.since === null;
  const place = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!waits) return;
    let over = false;
    const start = () => {
      if (over) return;
      over = true;
      setFade((now) => ({ ...now, from: now.from && { ...now.from, since: performance.now() } }));
    };
    const timer = window.setTimeout(start, PICTURE_WAITS_MS);
    const pictures = [...(next.current?.querySelectorAll('img') ?? [])];
    // One that fails holds up nothing.
    void Promise.allSettled(pictures.map((each) => each.decode())).then(start);
    return () => {
      over = true;
      window.clearTimeout(timer);
    };
  }, [waits]);
  // A page may take a while to render, the fade running on under it: where that is now counts, not
  // where it was as the render began – else it went back a step.
  useLayoutEffect(() => {
    const left = leftPicture;
    leftPicture = null;
    const time = performance.now();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- before it is painted, once
    setFade((now) => {
      if (!now.from) return now;
      if (now.from.since !== null) return { ...now, delay: now.from.since - time };
      return left && now.stood && left.shown.at !== at
        ? {
            ...now,
            from: { ...now.from, pictures: picturesSeen(left.shown, now.stood, left.time, ms) },
          }
        : now;
    });
    return () => {
      if (shownPicture) leftPicture = { shown: shownPicture, time: performance.now() };
    };
  }, [at, ms]);
  // After the one above: gone, that still reads what is shown.
  useLayoutEffect(() => {
    if (!place.current) return;
    const own: ShownPicture = { at, node: children, place: place.current, from };
    shownPicture = own;
    return () => {
      if (shownPicture === own) shownPicture = null;
    };
  });
  // Those that go stand where they stood in the window, not in this head.
  useLayoutEffect(() => {
    if (!from || !place.current) return;
    const { left, top } = place.current.getBoundingClientRect();
    place.current.style.setProperty('--picture-x', `${-left}px`);
    place.current.style.setProperty('--picture-y', `${-top}px`);
  }, [from]);
  // Not a fade held at its start while it waits: Safari showed a moment of it, then began again.
  const style: CSSProperties | undefined =
    from && !waits
      ? {
          animationDuration: `${ms}ms`,
          animationDelay: `${delay}ms`,
          animationTimingFunction: 'linear',
          animationFillMode: 'both',
        }
      : undefined;
  // Added up, not laid over each other: what both show stays as bright all the way.
  return (
    <div ref={place} className="absolute inset-0 isolate">
      {from && (
        <div
          className={cn(
            'absolute inset-0 mix-blend-plus-lighter',
            !waits && 'animate-out fade-out-0',
          )}
          style={style}
          onAnimationEnd={() => setFade({ from: null, delay: 0 })}
        >
          {from.pictures.map(({ node, opacity, box }, index) => (
            <div
              key={index}
              className="absolute mix-blend-plus-lighter"
              style={{
                opacity,
                left: `calc(${box.left}px + var(--picture-x, 0px))`,
                top: `calc(${box.top}px + var(--picture-y, 0px))`,
                width: box.width,
                height: box.height,
                // As far as it stands inside this head – level with it, nothing.
                maskImage: `linear-gradient(to right, transparent, black clamp(0px, ${box.left}px + var(--picture-x, 0px), ${PICTURE_EDGE}))`,
              }}
            >
              {node}
            </div>
          ))}
        </div>
      )}
      <div
        ref={next}
        className={cn(
          'absolute inset-0',
          from && 'mix-blend-plus-lighter',
          from && (waits ? 'opacity-0' : 'animate-in fade-in-0'),
        )}
        style={style}
      >
        {children}
      </div>
    </div>
  );
}

/** Which tab shows (`TabSlide`). */
export interface TabPlace {
  /** The row of tabs it is one of: another row's page does not slide. */
  of: string;
  /** Where it stands in it, from the left – and in a row within that one: its place there after it. */
  at: readonly number[];
  /** What it shows is still fetched: the last tab stands until it is there (`TAB_WAITS_MS`). */
  waits?: boolean;
}

/** So far to the side a tab's page comes from and goes to, in px. */
const TAB_WAY = 64;
/** The last one is gone by so much of the way, the next one shows from here on: hardly two texts over each other. */
const TAB_GONE = 0.6;
const TAB_COMES = 0.2;
/** What a page left stands ready for the next one no longer than this. */
const TAB_LEFT_MS = 1000;
/** So long at most the last one stands while the next one is fetched – a slide onto an empty page shows nothing. */
const TAB_WAITS_MS = 2000;
/** Frames closer than this, two in a row: the page is drawn, the browser free again. */
const QUIET_FRAME_MS = 50;

const sameTab = (a: TabPlace, b: TabPlace) => a.of === b.of && a.at.join() === b.at.join();

/** 1: `to` stands right of `from`, -1: left of it, 0: neither, it just stands there. */
const tabWay = (from: TabPlace, to: TabPlace) => {
  if (from.of !== to.of) return 0;
  const level = to.at.findIndex((at, index) => at !== from.at[index]);
  return level === -1 ? 0 : Math.sign((to.at[level] ?? 0) - (from.at[level] ?? 0));
};

interface Scrolled {
  part: number;
  top: number;
  left: number;
}

/** The tab just left: a picture of its page (a copy of its nodes) and where that stood. */
interface LeftTab {
  tab: TabPlace;
  picture: HTMLElement;
  box: PictureBox;
  /** The room over its lists (`head-room`): the next page's head may be another height. */
  room: string;
  /** Left while it still came in: it goes on from there. */
  look: { transform: string; opacity: string };
  scrolled: Scrolled[];
  /** What it had in the phone's head over it (`UnderHead`: its column names). */
  names: { picture: HTMLElement; top: number; scrolled: Scrolled[] }[];
  at: number;
}
const picturesOf = ({ picture, names }: LeftTab) => [picture, ...names.map((name) => name.picture)];
/**
 * Beside the components: an area's tabs are pages of their own, the last one is gone as the next comes.
 * One for each row of tabs (`TabPlace.of`): a page may have a row of its own in it („Notizen“ and its
 * „Papierkorb“), which leaves and comes along with it.
 */
const leftTabs = new Map<string, LeftTab>();
/** The tab coming in now. */
let comingTab: TabPlace | null = null;

/** The tabs one stands in, the innermost first, for what is in them (`useFold`, `ListSwitch`). */
const InTab = createContext<readonly TabPlace[]>([]);
/** The row of tabs it belongs to (`TabPlace.of`), for what a tab's page draws outside it (`UnderHead`). */
export const useTabRow = () => use(InTab)[0]?.of;

/** Coming in from the side: nothing in it unfolds as well. */
const tabComes = (tabs: readonly TabPlace[]) =>
  tabs.some((tab) => {
    if (comingTab && sameTab(comingTab, tab)) return true;
    const left = leftTabs.get(tab.of);
    return !!left && performance.now() - left.at < TAB_LEFT_MS && tabWay(left.tab, tab) !== 0;
  });

const SCROLLS = '[class*="overflow-"]';

/** A picture only: no choice of the page's own is unpicked by its twin, nothing in it loads again. */
function stillCopy(part: HTMLElement) {
  const copy = part.cloneNode(true) as HTMLElement;
  for (const each of copy.querySelectorAll('[name]')) each.removeAttribute('name');
  for (const each of copy.querySelectorAll('iframe, video, audio')) {
    each.removeAttribute('src');
    each.removeAttribute('srcdoc');
    each.removeAttribute('autoplay');
  }
  return copy;
}

function pictureOnly(part: HTMLElement) {
  const picture = stillCopy(part);
  picture.inert = true;
  picture.setAttribute('aria-hidden', 'true');
  return picture;
}

/** How far each part of it is scrolled: a copy starts at its beginning. */
const scrolledIn = (page: HTMLElement): Scrolled[] =>
  [...page.querySelectorAll(SCROLLS)].flatMap((each, part) =>
    each.scrollTop || each.scrollLeft ? [{ part, top: each.scrollTop, left: each.scrollLeft }] : [],
  );
const scrollAs = (picture: HTMLElement, scrolled: Scrolled[]) => {
  const parts = picture.querySelectorAll(SCROLLS);
  for (const { part, top, left } of scrolled) parts[part]?.scrollTo({ top, left });
};

/** What a tab's page has in a phone's head, over its list – the head itself stays (`UnderHead`). */
const namesOf = (tab: TabPlace, page: HTMLElement) => [
  ...(page
    .closest('[data-head-rides]')
    ?.querySelectorAll<HTMLElement>(`[data-tab-names='${CSS.escape(tab.of)}']:not([inert])`) ?? []),
];
const headOver = (part: HTMLElement) => part.closest<HTMLElement>('[data-head-host] > *');

function pictureOf(tab: TabPlace, page: HTMLElement): LeftTab {
  const { left, top, width, height } = page.getBoundingClientRect();
  const style = getComputedStyle(page);
  const { transform, opacity } = style;
  const picture = pictureOnly(page);
  picture.dataset.tabLeft = '';
  const shift = transform === 'none' ? 0 : new DOMMatrix(transform).m41;
  return {
    tab,
    picture,
    box: { left: left - shift, top, width, height },
    room: style.getPropertyValue('--head-room'),
    look: { transform, opacity },
    scrolled: scrolledIn(page),
    names: namesOf(tab, page).map((part) => ({
      picture: pictureOnly(part),
      top: part.getBoundingClientRect().top - (headOver(part)?.getBoundingClientRect().top ?? 0),
      scrolled: scrolledIn(part),
    })),
    at: performance.now(),
  };
}

interface TabSlideProps {
  tab: TabPlace;
  /** As high as its room, what is in it scrolls – else as high as what is in it, and no lower than that room. */
  fill?: boolean;
  /** How the page in it is laid out. */
  className?: string;
  children: ReactNode;
}

/**
 * Tab wechseln (the user, 2026-12-24: „immer so ein seitliches Wischen“): the page under a row of
 * tabs goes out to one side and fades as the next one comes in from the other, by where the tabs
 * stand. Both set off in the same frame, once the next one is drawn – until then the last one just
 * stands. Before, Post's old list left at once and the new one waited for its rows: nothing was
 * there for a quarter of a second. The browser moves both by itself (`element.animate`), so what the
 * page still has to do holds nothing up. The one going is a picture – a copy of its nodes –, never
 * the page kept alive: that would read the next one's address and pick among its rows. The first
 * page, or one from elsewhere, just stands there.
 */
export function TabSlide({ className, fill = false, ...props }: TabSlideProps) {
  const { ms, still } = useMotionTiming();
  const room = cn('flex flex-col', fill ? 'min-h-0 flex-1' : 'flex-auto');
  const around = use(InTab);
  return (
    <InTab value={[props.tab, ...around]}>
      <div className={cn('relative', room)}>
        <TabStage
          {...props}
          around={around}
          ms={ms}
          still={still}
          className={cn(room, className)}
        />
      </div>
    </InTab>
  );
}

/** Cloud's place in the address (`/w/…/dateien/<place>`): the tabs of one row never lie in two. */
const placeNow = () => window.location.pathname.split('/')[4];

/** Said on a tab's page before its picture is taken: what is not its own goes out of it (`useHeadRide`). */
export const TAB_LEAVES = 'tab-leaves';
/** Said on the next one's as it is seen: it slides in, or just stands there. */
export const TAB_ARRIVES = 'tab-arrives';

/** A class: only that is told while the last page still stands as it was, before it changes. */
class TabStage extends Component<
  TabSlideProps & { around: readonly TabPlace[]; ms: number; still: boolean }
> {
  private page = createRef<HTMLDivElement>();
  /** Standing over the next page until that is ready. */
  private held: LeftTab | null = null;
  /** The pictures on their way: the page's, its names'. */
  private going: HTMLElement[] = [];
  private coming: Animation[] = [];
  private frame = 0;
  private timer = 0;
  private place: string | undefined;

  override componentDidMount() {
    this.place = placeNow();
    this.arrive();
  }

  override getSnapshotBeforeUpdate(before: TabSlideProps) {
    if (!sameTab(before.tab, this.props.tab)) this.leave(before.tab);
    return null;
  }

  override componentDidUpdate(before: TabSlideProps) {
    this.place = placeNow();
    if (!sameTab(before.tab, this.props.tab)) this.arrive();
    else if (before.tab.waits && !this.props.tab.waits && this.held) this.whenDrawn();
  }

  override componentWillUnmount() {
    // On to another place nothing slides: a long page is not copied for it.
    if (placeNow() !== this.place) leftTabs.delete(this.props.tab.of);
    else if (!this.goesAlong()) this.leave(this.props.tab);
    this.stopWaiting();
    if (comingTab && sameTab(comingTab, this.props.tab)) comingTab = null;
  }

  private stopWaiting() {
    cancelAnimationFrame(this.frame);
    window.clearTimeout(this.timer);
  }

  private arrives() {
    this.page.current?.dispatchEvent(new Event(TAB_ARRIVES, { bubbles: true }));
  }

  /** Another row's page around it goes too: that one's picture has it already (told first, the outer one). */
  private goesAlong() {
    const { tab, around } = this.props;
    return around.some((outer) => {
      const left = leftTabs.get(outer.of);
      return outer.of !== tab.of && !!left && sameTab(left.tab, outer);
    });
  }

  private leave(tab: TabPlace) {
    const page = this.page.current;
    page?.dispatchEvent(new Event(TAB_LEAVES, { bubbles: true }));
    if (!page || this.props.still) return;
    // On to a third one before the second was seen: the first still stands there, and goes.
    const left = this.held ? { ...this.held, at: performance.now() } : pictureOf(tab, page);
    leftTabs.set(tab.of, left);
    // Another page came instead: let go of.
    window.setTimeout(() => {
      if (leftTabs.get(tab.of) === left) leftTabs.delete(tab.of);
    }, TAB_LEFT_MS);
  }

  private arrive() {
    const { tab, still } = this.props;
    const page = this.page.current;
    const left = leftTabs.get(tab.of);
    leftTabs.delete(tab.of);
    this.stopWaiting();
    if (this.held) {
      for (const picture of picturesOf(this.held)) picture.remove();
      // Back before the next one was seen: nothing slides, what this one had made ready goes.
      comingTab = null;
    }
    this.held = null;
    for (const picture of this.going) picture.remove();
    this.going = [];
    if (!page) return;
    this.coming.forEach((run) => run.cancel());
    for (const part of this.parts()) part.style.opacity = '';
    this.openGround(false);
    const frame = page.parentElement;
    frame?.style.removeProperty('overflow-x');
    if (
      !left ||
      !frame ||
      still ||
      performance.now() - left.at > TAB_LEFT_MS ||
      tabWay(left.tab, tab) === 0
    ) {
      this.arrives();
      return;
    }
    this.hang(left, frame);
    this.held = left;
    comingTab = tab;
    for (const part of this.parts()) part.style.opacity = '0';
    this.openGround(true);
    if (tab.waits) this.timer = window.setTimeout(this.slide, TAB_WAITS_MS);
    else this.whenDrawn();
  }

  /** The page coming, and its names in a phone's head. */
  private parts() {
    const page = this.page.current;
    return page ? [page, ...namesOf(this.props.tab, page)] : [];
  }

  /**
   * The head's ground ends over the names while tabs change: the last page may begin higher than the
   * next one's names do, and was cut off by them.
   */
  private openGround(open: boolean) {
    const [page, ...names] = this.parts();
    const ground = page
      ?.closest('[data-head-rides]')
      ?.querySelector<HTMLElement>('[data-head-ground]');
    if (!ground) return;
    const high = names.reduce((sum, part) => sum + part.offsetHeight, 0);
    ground.style.bottom = open && high ? `${high}px` : '';
  }

  /** The picture where its page stood, over the next one. */
  private hang({ picture, box, room, look, scrolled, names }: LeftTab, frame: HTMLElement) {
    const at = frame.getBoundingClientRect();
    // No longer than the window: a long page would let the next one scroll as far.
    const height = Math.min(box.height, Math.max(0, window.innerHeight - box.top));
    // On a phone the next tab's head may be higher, which is known only later: it stays where it is.
    const head = parseFloat(getComputedStyle(frame).getPropertyValue('--head-height')) || 0;
    Object.assign(picture.style, {
      position: 'absolute',
      // Its own (`head-room`) is in its box already.
      margin: '0',
      left: `${box.left - at.left}px`,
      top: `calc(${box.top - at.top + head}px - var(--head-height, 0px))`,
      width: `${box.width}px`,
      height: `${height}px`,
      overflowY: CUT,
      pointerEvents: 'none',
      transform: look.transform,
      opacity: look.opacity,
    });
    picture.style.setProperty('--head-room', room);
    // Nothing scrolls sideways for what is on its way.
    frame.style.overflowX = CUT;
    frame.append(picture);
    for (const run of picture.getAnimations({ subtree: true })) run.cancel();
    scrollAs(picture, scrolled);
    const over = frame.closest('[data-head-rides]')?.querySelector('[data-head-host] > *');
    for (const name of over ? names : []) {
      Object.assign(name.picture.style, {
        position: 'absolute',
        insetInline: '0',
        // Its columns as many as before, out of the names' place (`@container`).
        containerType: 'inline-size',
        top: `${name.top}px`,
        // Its page goes on behind it, as under the head's ground (`openGround`).
        background: 'var(--background)',
        pointerEvents: 'none',
      });
      over!.append(name.picture);
      scrollAs(name.picture, name.scrolled);
    }
  }

  /** Once the browser has drawn it: a long list takes a while, and a slide begun meanwhile is over unseen. No longer than a movement takes. */
  private whenDrawn() {
    let quick = 0;
    let last = performance.now();
    this.stopWaiting();
    this.timer = window.setTimeout(this.slide, this.props.ms);
    const tick = (now: number) => {
      quick = now - last < QUIET_FRAME_MS ? quick + 1 : 0;
      last = now;
      if (quick >= 2) this.slide();
      else this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  private slide = () => {
    this.stopWaiting();
    const page = this.page.current;
    const left = this.held;
    if (!page || !left) return;
    this.held = null;
    const { look, tab: from } = left;
    const { tab, ms } = this.props;
    const way = tabWay(from, tab) * TAB_WAY;
    const timing = { duration: ms, easing: MOTION_EASE_CSS };
    for (const part of this.parts()) part.style.opacity = '';
    this.arrives();
    this.coming = this.parts().map((part) =>
      part.animate(
        [
          { transform: `translateX(${way}px)`, opacity: 0 },
          { opacity: 0, offset: TAB_COMES },
          { transform: 'translateX(0)', opacity: 1 },
        ],
        timing,
      ),
    );
    const going = picturesOf(left);
    this.going = going;
    const done = () => {
      for (const picture of going) picture.remove();
      if (this.going === going) {
        this.going = [];
        this.openGround(false);
        page.parentElement?.style.removeProperty('overflow-x');
      }
      if (comingTab && sameTab(comingTab, tab)) comingTab = null;
    };
    const runs = going.map((picture) =>
      picture.animate(
        [
          look,
          { opacity: 0, offset: TAB_GONE },
          { transform: `translateX(${-way}px)`, opacity: 0 },
        ],
        { ...timing, fill: 'forwards' },
      ),
    );
    Promise.all(runs.map((run) => run.finished)).then(done, done);
  };

  override render() {
    const { className, children } = this.props;
    return (
      <div ref={this.page} className={className} data-tab-page="">
        {children}
      </div>
    );
  }
}
