import { useRef, type KeyboardEvent, type MouseEvent } from 'react';

/**
 * React Aria's pickers (a calendar's days, a swatch picker's colours) say nothing when the one
 * already picked is pressed again – ours close their panel on a pick, also of the same one. Spread
 * `pickAgain` on what holds the picker and call `picked()` in its `onChange`: a press on the
 * picked one (`[data-selected=true]`) then calls `onAgain` with it, once.
 */
export function usePickAgain(onAgain: (element: HTMLElement) => void) {
  // The press that changed the pick ends in a click on what is picked now: not a second pick.
  const changedAt = useRef(0);
  const again = (target: EventTarget) => {
    if (performance.now() - changedAt.current < 400) return;
    const element =
      target instanceof Element ? target.closest<HTMLElement>('[data-selected=true]') : null;
    if (element) onAgain(element);
  };
  return {
    picked: () => {
      changedAt.current = performance.now();
    },
    pickAgain: {
      onClick: (event: MouseEvent) => again(event.target),
      onKeyUp: (event: KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') again(event.target);
      },
    },
  };
}
