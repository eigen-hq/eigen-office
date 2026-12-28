import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';
import { Button as ButtonPrimitive } from 'react-aria-components';
import { useMotionTiming } from '@/components/motion';
import { tick } from '@/lib/press';
import { cn } from '@/lib/utils';
import { t } from '@/lib/i18n';

/** Held this long (ms) it films. */
const HOLD_MS = 400;

/*
 * shadcn has no camera's shutter: React Aria's Button, a white circle without a ring around it (the
 * user, 2026-12-27) – the finger has a little more room than is seen. Pressed it takes a photo, held it
 * films till the finger lifts, wherever that is by then. Slid to the right meanwhile, onto the `lock` its
 * place shows there, it turns red and can be held on; let go there, it locks: back in the middle the red
 * shrinks to a stop sign on the white, and it films on till it is pressed again (the user, 2026-12-27).
 * Slid off the lock again it is white and ends as the finger lifts. Its shadow alone shows it on a white
 * picture (a sheet of paper).
 */
function ShutterButton({
  className,
  onPhoto,
  onHold,
  onLetGo,
  onLock,
  onReach,
  lock,
  isFilming = false,
  isLocked = false,
  isDisabled = false,
}: {
  className?: string;
  onPhoto: () => void;
  onHold: () => void;
  /** The video is over: the finger lifted, or the locked one was pressed. */
  onLetGo: () => void;
  /** Let go on the lock. */
  onLock: () => void;
  /** It came onto the lock, or off it again. */
  onReach?: (onIt: boolean) => void;
  /** What it is slid onto, there while it films. */
  lock: RefObject<HTMLElement | null>;
  isFilming?: boolean;
  isLocked?: boolean;
  isDisabled?: boolean;
}) {
  /** Where the finger on it came down (px), and how far to the right it is by now. */
  const [from, setFrom] = useState<number | null>(null);
  const [slid, setSlid] = useState(0);
  /** The finger holds it on the lock. */
  const [onIt, setOnIt] = useState(false);
  const { ms, still } = useMotionTiming();
  const button = useRef<HTMLButtonElement>(null);
  // Read as the finger lifts, maybe before the last step was drawn.
  const now = useRef({ held: false, slid: 0, onIt: false, stops: false });

  const hold = useEffectEvent(() => {
    now.current.held = true;
    onHold();
  });
  const slide = useEffectEvent((px = now.current.slid) => {
    now.current.slid = Math.max(0, px);
    if (!isFilming || from === null || !lock.current || !button.current) return;
    const own = button.current.getBoundingClientRect();
    const there = lock.current.getBoundingClientRect();
    const way = there.left + there.width / 2 - (own.left + own.width / 2);
    setSlid(Math.min(way, now.current.slid));
    // Over its middle is enough.
    const reached = now.current.slid >= way - there.width / 2;
    if (reached === now.current.onIt) return;
    now.current.onIt = reached;
    setOnIt(reached);
    onReach?.(reached);
    if (reached) tick();
  });
  const lift = useEffectEvent(() => {
    setFrom(null);
    if (!now.current.held) return;
    if (now.current.onIt && isFilming) onLock();
    else onLetGo();
  });
  useEffect(() => {
    if (from === null) return;
    const timer = window.setTimeout(() => hold(), HOLD_MS);
    const onMove = (event: PointerEvent) => slide(event.clientX - from);
    const onLift = () => lift();
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onLift, true);
    window.addEventListener('pointercancel', onLift, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onLift, true);
      window.removeEventListener('pointercancel', onLift, true);
    };
  }, [from]);
  // Slid there already as the film began: it starts a moment after the hold.
  useEffect(() => {
    if (isFilming) slide();
  }, [isFilming]);

  const runsAlone = isFilming && isLocked;
  const follows = isFilming && from !== null;
  const glide = still ? 0 : ms;
  return (
    <ButtonPrimitive
      ref={button}
      data-slot="shutter-button"
      aria-label={runsAlone ? t('Video beenden') : t('Foto machen, halten für Video')}
      isDisabled={isDisabled}
      onPressStart={({ pointerType, target, x }) => {
        // The same finger, back over it: slid quickly it leaves the circle, which then comes under it.
        if (from !== null) return;
        now.current = { held: false, slid: 0, onIt: false, stops: runsAlone };
        if (runsAlone) return;
        setSlid(0);
        setOnIt(false);
        if (pointerType === 'keyboard' || pointerType === 'virtual') return;
        setFrom(target.getBoundingClientRect().left + x);
      }}
      onPress={() => {
        if (now.current.stops) onLetGo();
        else if (!now.current.held) onPhoto();
      }}
      className={cn(
        // `touch-none`: the finger neither scrolls nor pulls the sheet down while it films.
        'group/shutter-button flex size-18 shrink-0 touch-none items-center justify-center rounded-full ring-ring/50 outline-none select-none [-webkit-touch-callout:none] focus-visible:ring-[3px] disabled:opacity-50',
        className,
      )}
    >
      <span
        style={{
          translate: follows ? `${slid}px` : undefined,
          transitionDuration: `150ms, ${glide}ms`,
        }}
        className={cn(
          'flex size-14 items-center justify-center rounded-full bg-white shadow-[0_0_6px_rgb(0_0_0/0.4)] group-data-pressed/shutter-button:scale-90',
          // Under the finger at once; let go, it slides back.
          follows ? 'transition-[scale]' : 'transition-[scale,translate]',
        )}
      >
        {/* All of it red on the lock; the stop sign once it is back in the middle. */}
        <span
          style={
            runsAlone
              ? { transitionDuration: `${glide}ms`, transitionDelay: `${glide}ms` }
              : undefined
          }
          className={cn(
            'bg-red-500',
            runsAlone
              ? 'size-5 rounded-sm transition-[width,height,border-radius]'
              : 'size-14 rounded-[1.75rem]',
            follows && 'transition-opacity',
            !runsAlone && !(follows && onIt) && 'opacity-0',
          )}
        />
      </span>
    </ButtonPrimitive>
  );
}

export { ShutterButton };
