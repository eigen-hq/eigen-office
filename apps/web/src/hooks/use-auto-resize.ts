import { useLayoutEffect, type RefObject } from 'react';

/**
 * A textarea that grows with its content up to `maxHeight`, then scrolls – fitted again when its
 * value changes or its width does (its lines wrap anew).
 */
export function useAutoResize(
  ref: RefObject<HTMLTextAreaElement | null>,
  value: unknown,
  maxHeight: number,
  enabled = true,
) {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !enabled) return;
    const fit = () => {
      element.style.height = 'auto';
      const contentHeight = element.scrollHeight;
      // A fitting border box cannot overflow after shrinking to its content height. Reuse that
      // read; capped or content-box fields still need their final scroll height (padding/rows).
      const fits =
        contentHeight <= maxHeight && getComputedStyle(element).boxSizing === 'border-box';
      element.style.height = `${Math.min(contentHeight, maxHeight)}px`;
      element.style.overflowY = fits
        ? 'hidden'
        : element.scrollHeight > maxHeight
          ? 'auto'
          : 'hidden';
    };
    fit();
    // Wider or narrower (buttons beside it gone into a menu, a column): its lines wrap anew. Only
    // the width: its own height, just set, is no reason.
    let width = element.offsetWidth;
    const watch = new ResizeObserver(() => {
      if (element.offsetWidth === width) return;
      width = element.offsetWidth;
      fit();
    });
    watch.observe(element);
    return () => watch.disconnect();
  }, [ref, value, maxHeight, enabled]);
}
