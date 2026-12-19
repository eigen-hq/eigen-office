import { useLayoutEffect, useRef, type RefObject } from 'react';
import { prefersReducedMotion } from './motion';

/**
 * How long a morph runs where `element` stands: `--morph-duration`, which nothing sets any more
 * (the page's column no longer eases) – 0, nothing moves. TEMP until workspaces is swept (its
 * `ViewToolbar` still calls `useWidthMorph`); then this file goes.
 */
function morphMs(element: Element) {
  const value = getComputedStyle(element).getPropertyValue('--morph-duration').trim();
  const ms = value.endsWith('ms') ? parseFloat(value) : parseFloat(value) * 1000;
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * A part sized by what it holds (a toolbar's action that drops its label, the selects a filter
 * brings along): when a render beside a panel coming or going makes it wider or narrower, it
 * grows or shrinks there with the column – what holds it clipped meanwhile, its neighbours moving
 * with it – instead of jumping; anywhere else it changes at once. Changes from outside
 * a render (the window) only update the width it starts from. Not in an `inert` copy that is
 * measured (`ViewToolbar`): that one has to show the end width at once.
 */
export function useWidthMorph(
  ref: RefObject<HTMLElement | null>,
  /** The one thing in it morphs (a button in a wrapper of its own), not the wrapper. */
  child = false,
) {
  const last = useRef<number | undefined>(undefined);
  const running = useRef<Animation | undefined>(undefined);

  const target = () =>
    (child ? ref.current?.firstElementChild : ref.current) as HTMLElement | null | undefined;

  useLayoutEffect(() => {
    const element = target();
    if (!element || element.closest('[inert]')) return;
    // A morph still under way starts the next from where it stands.
    const now = running.current ? element.getBoundingClientRect().width : undefined;
    running.current?.cancel();
    running.current = undefined;
    const to = element.getBoundingClientRect().width;
    const from = now ?? last.current;
    last.current = to;
    const duration = morphMs(element);
    if (from === undefined || Math.abs(from - to) < 1 || duration <= 0 || prefersReducedMotion())
      return;
    const easing =
      getComputedStyle(element).getPropertyValue('--ease-emphasized').trim() || 'ease-out';
    const animation = element.animate(
      [
        { width: `${from}px`, overflow: 'clip' },
        { width: `${to}px`, overflow: 'clip' },
      ],
      { duration, easing },
    );
    running.current = animation;
    animation.onfinish = () => {
      if (running.current === animation) running.current = undefined;
    };
  });

  // Resized from outside (the window, the search folding): the next morph starts from there.
  useLayoutEffect(() => {
    const element = target();
    if (!element) return;
    const observer = new ResizeObserver(() => {
      if (!running.current) last.current = element.getBoundingClientRect().width;
    });
    observer.observe(element);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the element is the ref's
  }, [ref, child]);
}
