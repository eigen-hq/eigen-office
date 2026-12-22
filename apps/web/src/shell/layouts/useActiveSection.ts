import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { sectionElement } from './section-element';

/**
 * Scroll spy for a panel's groups (`box`: its scrolling part): the one being read. Several short
 * groups may end it, none ever near the top – so the line it is read at runs down the box as one
 * scrolls through, from its top at the start to its bottom at the end, and each gets its turn. `go`
 * scrolls a group to the top and marks it right away; it stays marked – even where the box ends
 * before it reaches the top – until one scrolls on oneself.
 */
export function useActiveSection(ids: readonly string[], box: RefObject<HTMLElement | null>) {
  const [active, setActive] = useState(ids[0]);
  // Clicked: that group stays marked until the person scrolls (wheel, touch, keys).
  const clicked = useRef(false);
  const key = ids.join(' ');

  useEffect(() => {
    const root = box.current;
    if (!root) return;
    let frame = 0;
    // Other groups than at the click (searched for, the search emptied): what is read counts again.
    clicked.current = false;
    const measure = () => {
      frame = 0;
      if (clicked.current) return;
      const elements = ids
        .map((id) => sectionElement(id, box))
        .filter((element): element is HTMLElement => element !== null);
      if (elements.length === 0) return;
      const from = root.getBoundingClientRect().top;
      const way = root.scrollHeight - root.clientHeight;
      const line = from + (way > 0 ? root.scrollTop / way : 0) * root.clientHeight;
      const read = elements.filter((element) => element.getBoundingClientRect().top <= line);
      setActive((read.at(-1) ?? elements[0]!).id);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const release = () => {
      if (!clicked.current) return;
      clicked.current = false;
      onScroll();
    };
    // The box's own scroll bar dragged: a press on the box, not on something in it.
    const onPress = (event: Event) => {
      if (event.target === root) release();
    };
    measure();
    root.addEventListener('pointerdown', onPress);
    root.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    for (const type of ['wheel', 'touchmove', 'keydown'] as const) {
      root.addEventListener(type, release, { passive: true });
    }
    return () => {
      cancelAnimationFrame(frame);
      root.removeEventListener('pointerdown', onPress);
      root.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      for (const type of ['wheel', 'touchmove', 'keydown'] as const) {
        root.removeEventListener(type, release);
      }
    };
    // `key` stands for `ids`: a new array with the same groups doesn't start over; `box` is a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const go = useCallback(
    (id: string) => {
      clicked.current = true;
      setActive(id);
      sectionElement(id, box)?.scrollIntoView({ block: 'start' });
    },
    [box],
  );

  return { active, go };
}
