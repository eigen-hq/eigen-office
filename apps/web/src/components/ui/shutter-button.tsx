import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { LockSimpleIcon } from '@phosphor-icons/react';
import { Button as ButtonPrimitive } from 'react-aria-components';
import { tick } from '@/lib/press';
import { cn } from '@/lib/utils';

/** Held this long (ms) it films. */
const HOLD_MS = 400;
/** Slid this far to the left (px), onto the lock, it films on without the finger. */
const LOCK_PX = 96;

/*
 * shadcn has no camera's shutter: React Aria's Button, a white circle without a ring around it (the
 * user, 2026-12-27) – the finger has a little more room than is seen. Pressed it takes a photo, held it
 * films till the finger lifts, wherever that is by then. Slid to the left meanwhile it locks (the user,
 * 2026-12-27): it films on till it is pressed again.
 */
function ShutterButton({
  className,
  onPhoto,
  onHold,
  onLetGo,
  isFilming = false,
  isDisabled = false,
}: {
  className?: string;
  onPhoto: () => void;
  onHold: () => void;
  /** The video is over: the finger lifted, or the locked one was pressed. */
  onLetGo: () => void;
  isFilming?: boolean;
  isDisabled?: boolean;
}) {
  /** Where the finger on it came down (px), and how far to the left it is by now. */
  const [from, setFrom] = useState<number | null>(null);
  const [slid, setSlid] = useState(0);
  const [locked, setLocked] = useState(false);
  // Read as the finger lifts, maybe before the last step was drawn.
  const now = useRef({ held: false, slid: 0, locked: false, stops: false });

  const hold = useEffectEvent(() => {
    now.current.held = true;
    onHold();
  });
  const lock = useEffectEvent(() => {
    if (!isFilming || now.current.locked || now.current.slid < LOCK_PX) return;
    now.current.locked = true;
    setLocked(true);
    tick();
  });
  const slide = useEffectEvent((px: number) => {
    now.current.slid = Math.max(0, Math.min(LOCK_PX, px));
    setSlid(now.current.slid);
    lock();
  });
  const lift = useEffectEvent(() => {
    setFrom(null);
    if (now.current.held && !now.current.locked) onLetGo();
  });
  useEffect(() => {
    if (from === null) return;
    const timer = window.setTimeout(() => hold(), HOLD_MS);
    const onMove = (event: PointerEvent) => slide(from - event.clientX);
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
    if (isFilming) lock();
  }, [isFilming]);

  const runsAlone = isFilming && locked;
  const follows = isFilming && !locked && from !== null;
  return (
    <ButtonPrimitive
      data-slot="shutter-button"
      aria-label={runsAlone ? 'Video beenden' : 'Foto machen, halten für Video'}
      isDisabled={isDisabled}
      onPressStart={({ pointerType, target, x }) => {
        now.current = { held: false, slid: 0, locked: runsAlone, stops: runsAlone };
        if (runsAlone) return;
        setLocked(false);
        setSlid(0);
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
      {follows && (
        <span
          aria-hidden
          style={{ translate: `${-LOCK_PX}px` }}
          className="absolute flex size-10 items-center justify-center rounded-full bg-secondary text-secondary-foreground"
        >
          <LockSimpleIcon className="size-5" />
        </span>
      )}
      <span
        data-filming={(isFilming && !locked) || undefined}
        style={{ translate: follows ? `${-slid}px` : undefined }}
        className={cn(
          'relative flex size-14 items-center justify-center rounded-full bg-white group-data-pressed/shutter-button:scale-90 data-filming:bg-red-500',
          // Under the finger at once; locked or let go, it slides back.
          follows
            ? 'transition-[scale,background-color]'
            : 'transition-[scale,background-color,translate]',
        )}
      >
        {runsAlone && <span className="size-5 rounded-sm bg-red-500" />}
      </span>
    </ButtonPrimitive>
  );
}

export { ShutterButton };
