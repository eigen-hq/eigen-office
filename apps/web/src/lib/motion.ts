/*
 * Whether the user asked for reduced motion, for what JavaScript moves itself. CSS animations are
 * cut short by the reduced-motion rule in `styles/index.css`. No timings of our own: what moves
 * keeps Tailwind's and shadcn's defaults.
 */

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

const reducedMotionList = (): MediaQueryList | null =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(REDUCED_MOTION)
    : null;

/** Whether the user asked for reduced motion right now (`false` without a DOM). */
export const prefersReducedMotion = (): boolean => reducedMotionList()?.matches ?? false;
