import { createElement, type ReactElement } from 'react';
import type * as React from 'react';
import type { PressEvent } from 'react-aria-components';

/*
 * What a native `<button>`/`<a>` does that React Aria's Button and Link leave out – for shadcn's
 * `components/ui/button.tsx` and `components/ui/link.tsx`, the one place it lives (call sites
 * never import it).
 */

/** The native element's props React Aria's Button/Link don't take (or take otherwise). */
export interface NativeProps<T extends HTMLElement> {
  /** The native tooltip – React Aria leaves `title` off its element. */
  title?: string | undefined;
  tabIndex?: number | undefined;
  'aria-busy'?: boolean | 'true' | 'false' | undefined;
  'aria-keyshortcuts'?: string | undefined;
  /**
   * The raw key down, before React Aria's: `preventDefault` on Enter/Space keeps the press from
   * starting (a menu button opening on the key, as a native button does), and it bubbles on –
   * React Aria's own `onKeyDown` stops every key.
   */
  onKeyDown?: React.KeyboardEventHandler<T> | undefined;
  /**
   * The raw pointer down, before React Aria's. A drag handle that takes the pointer
   * (`setPointerCapture`) keeps it – React Aria lets go of the pointer a press starts with.
   */
  onPointerDown?: React.PointerEventHandler<T> | undefined;
  /**
   * Kept, React Aria's left out (it only stops the event): the tool bars around a button keep
   * the focus in the text with theirs.
   */
  onMouseDown?: React.MouseEventHandler<T> | undefined;
}

type Press = ((event: PressEvent) => void) | undefined;

/**
 * React Aria stops a press's pointerdown, click and Enter/Space where it starts; a native button
 * lets them bubble – so do ours (a popover closing on a press outside it, a tooltip, a tool bar).
 */
export function bubblePress({
  onPressStart,
  onPressUp,
  onPressEnd,
}: {
  onPressStart?: Press;
  onPressUp?: Press;
  onPressEnd?: Press;
}) {
  const goOn = (handler: Press) => (event: PressEvent) => {
    handler?.(event);
    event.continuePropagation();
  };
  return {
    onPressStart: goOn(onPressStart),
    onPressUp: goOn(onPressUp),
    onPressEnd: goOn(onPressEnd),
  };
}

type Props = Record<string, unknown>;
type Handler = (event: never) => void;

/**
 * The `render` of a React Aria Button/Link: `native` goes onto its element, over React Aria's
 * (see `NativeProps`). `fallback` is the element without `href` (`button`, or `span` for a Link).
 */
export function renderNative<T extends HTMLElement>(
  { onKeyDown, onPointerDown, onMouseDown, ...attributes }: NativeProps<T>,
  fallback: 'button' | 'span',
) {
  return (props: object): ReactElement => {
    const theirs = props as Props;
    const out: Props = { ...theirs, onMouseDown };
    for (const [key, value] of Object.entries(attributes))
      if (value !== undefined) out[key] = value;
    const theirKeyDown = theirs.onKeyDown as Handler | undefined;
    if (onKeyDown)
      out.onKeyDown = (event: React.KeyboardEvent<T>) => {
        onKeyDown(event);
        if (!event.defaultPrevented) theirKeyDown?.(event as never);
      };
    const theirPointerDown = theirs.onPointerDown as Handler | undefined;
    if (onPointerDown)
      out.onPointerDown = (event: React.PointerEvent<T>) => {
        onPointerDown(event);
        const element = event.currentTarget;
        const kept = element.hasPointerCapture(event.pointerId);
        theirPointerDown?.(event as never);
        if (kept && !element.hasPointerCapture(event.pointerId))
          element.setPointerCapture(event.pointerId);
      };
    return createElement(theirs.href === undefined ? fallback : 'a', out);
  };
}
