import { useLayoutEffect, useRef, useState } from 'react';

/** A toolbar's row and whether it is narrower than `width` (px): its action then keeps only its sign. */
export function useTightRow(width: number) {
  const row = useRef<HTMLDivElement>(null);
  const [tight, setTight] = useState(false);
  useLayoutEffect(() => {
    const element = row.current;
    if (!element) return;
    const fit = () => setTight(element.getBoundingClientRect().width < width);
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(element);
    return () => watch.disconnect();
  }, [width]);
  return { row, tight };
}
