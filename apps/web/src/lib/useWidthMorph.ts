import type { RefObject } from 'react';

/**
 * TEMP until workspaces is swept (its `ViewToolbar` still calls it), then this file goes: a part
 * sized by what it holds no longer grows or shrinks with a column beside a panel – it changes at
 * once, as everything does (no motion of our own).
 */
export function useWidthMorph(
  _ref: RefObject<HTMLElement | null>,
  /** The one thing in it morphs (a button in a wrapper of its own), not the wrapper. */
  _child = false,
) {}
