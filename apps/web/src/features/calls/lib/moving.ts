import type { CSSProperties } from 'react';

/**
 * A part of the call that goes from its place in the head to the call's own page and back („Call
 * vergrößern“, `app/page-moves.ts`, index.css): the same name on both pages, there once on each.
 */
export const movingPart = (name: string) => ({
  'data-call-part': name,
  style: { '--call-part': `call-${name}` } as CSSProperties,
});
