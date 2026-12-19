import { useLayoutEffect, useState, type RefObject } from 'react';

/**
 * Whether what is written in `fieldRef` runs past one line: then a composer gives the words the
 * whole width and its buttons a row of their own below. It stays so until the field is empty
 * again – a line that fits once the buttons are gone would send them back and forth.
 */
export function useTallField(fieldRef: RefObject<HTMLElement | null>, text: string) {
  const [tall, setTall] = useState(false);
  // A field loaded after the composer (the rich one, lazily) – measured once it is there: a draft
  // it opens with may run past a line.
  const [waited, setWaited] = useState(0);
  if (tall && !text) setTall(false);
  useLayoutEffect(() => {
    if (tall || !text) return;
    if (text.includes('\n')) {
      setTall(true);
      return;
    }
    const field = fieldRef.current;
    if (!field) {
      if (waited > 120) return;
      const frame = requestAnimationFrame(() => setWaited((n) => n + 1));
      return () => cancelAnimationFrame(frame);
    }
    const line = parseFloat(getComputedStyle(field).lineHeight) || 18;
    if (field.scrollHeight > line * 1.5) setTall(true);
  }, [fieldRef, text, tall, waited]);
  return tall;
}
