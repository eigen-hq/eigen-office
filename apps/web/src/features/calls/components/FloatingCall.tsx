import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { useMove } from 'react-aria';

/** How far from the window's edge it stops, in px. */
const EDGE = 8;

/**
 * A call floating over the page, bottom right at first (the chats' composer stays free): pulled
 * anywhere by all of it but its buttons, never out of the window.
 */
export function FloatingCall({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ x: 0, y: 0 });
  const moveBy = (deltaX: number, deltaY: number) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const within = (delta: number, start: number, end: number, room: number) =>
      Math.max(EDGE - start, Math.min(room - EDGE - end, delta));
    const x = within(deltaX, box.left, box.right, window.innerWidth);
    const y = within(deltaY, box.top, box.bottom, window.innerHeight);
    if (x || y) setAt((was) => ({ x: was.x + x, y: was.y + y }));
  };
  const { moveProps } = useMove({ onMove: ({ deltaX, deltaY }) => moveBy(deltaX, deltaY) });
  // The window smaller, the phone turned: back into it from where it was pulled to.
  const backIn = useEffectEvent(() => moveBy(0, 0));
  useEffect(() => {
    const onResize = () => backIn();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return (
    <div
      ref={ref}
      {...moveProps}
      onPointerDown={(event) => {
        if (!(event.target as Element).closest('button')) moveProps.onPointerDown?.(event);
      }}
      // The arrow keys stay the buttons' and the page's.
      onKeyDown={undefined}
      style={{ transform: `translate(${at.x}px, ${at.y}px)` }}
      className="pointer-events-auto flex min-h-71 cursor-grab touch-none flex-col select-none"
    >
      {children}
    </div>
  );
}
