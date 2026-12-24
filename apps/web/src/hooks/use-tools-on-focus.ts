import { useEffect, useRef, useState, type FocusEvent, type RefObject } from 'react';
import { isTextTarget } from '@/lib/dom';

/** A scroll this soon after a finger's or a wheel's move is theirs (ms) – not the keyboard's. */
const BY_HAND_MS = 150;

/** How long the focus may be nowhere on its way from the field into a menu of its tools (ms). */
const FOCUS_WAY_MS = 150;

/**
 * Whether a field's tools stand at it (the user, 2026-12-24): once one is in the field, gone as one
 * scrolls what it stands in, there again as the field is tapped or typed in. The focus in one of
 * the tools, or in a menu they opened, counts as in the field.
 *
 * Only a finger's or a wheel's scroll: the keyboard, a new message and a growing field scroll
 * the list too. `focused` stays while they are only scrolled away: where their room is not kept
 * for good (`Composer`), it is so long, or the page would jump under the finger.
 */
export function useToolsOnFocus(box: RefObject<HTMLElement | null>) {
  const [focused, setFocused] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const leaving = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(leaving.current), []);
  useEffect(() => {
    if (!focused) return;
    let moved = -Infinity;
    const hand = () => {
      moved = performance.now();
    };
    const onScroll = (event: Event) => {
      if (performance.now() - moved > BY_HAND_MS) return;
      // The words scrolling in the field, an open menu: not what the field stands in.
      if (event.target instanceof Node && event.target.contains(box.current)) setScrolled(true);
    };
    const listen = { capture: true, passive: true };
    document.addEventListener('touchmove', hand, listen);
    document.addEventListener('wheel', hand, listen);
    document.addEventListener('scroll', onScroll, listen);
    return () => {
      document.removeEventListener('touchmove', hand, listen);
      document.removeEventListener('wheel', hand, listen);
      document.removeEventListener('scroll', onScroll, listen);
    };
  }, [focused, box]);
  const back = (event: { target: EventTarget }) => {
    if (isTextTarget(event.target)) setScrolled(false);
  };
  return {
    focused,
    shown: focused && !scrolled,
    /** For the box around the field and its tools. */
    props: {
      // React's events come from the tools' menus too, though those stand elsewhere in the page.
      onFocus: (event: FocusEvent) => {
        window.clearTimeout(leaving.current);
        if (!isTextTarget(event.target)) return;
        setFocused(true);
        setScrolled(false);
      },
      onBlur: () => {
        window.clearTimeout(leaving.current);
        leaving.current = window.setTimeout(() => {
          // Another window in front (the file picker): one is still in the field.
          if (!document.hasFocus() || box.current?.contains(document.activeElement)) return;
          setFocused(false);
        }, FOCUS_WAY_MS);
      },
      // The field has the focus still: a tap on it brings no other. As the finger comes down – iOS
      // sends the click in a field a good moment later.
      onPointerDown: back,
      onInput: back,
    },
  };
}
