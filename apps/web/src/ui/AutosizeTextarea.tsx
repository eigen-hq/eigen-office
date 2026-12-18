import {
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type Ref,
  type TextareaHTMLAttributes,
} from 'react';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

interface AutosizeTextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  value: string;
  maxHeight?: number;
  /** Default: no box of its own – the surrounding composer draws it. `false`: shadcn's box. */
  bare?: boolean;
  ref?: Ref<HTMLTextAreaElement>;
}

/** shadcn's textarea without its box, size or font: what a composer's own field holds. */
const BARE =
  'min-h-0 rounded-none border-0 bg-transparent p-0 text-[length:inherit] shadow-none field-sizing-fixed focus-visible:ring-0 disabled:bg-transparent aria-invalid:ring-0 md:text-[length:inherit] dark:bg-transparent dark:disabled:bg-transparent';

/**
 * shadcn's textarea (React Aria's TextArea) that grows with its content up to `maxHeight`, then
 * scrolls. Bare by default: the surrounding field (a composer) draws the box.
 */
export function AutosizeTextarea({
  value,
  maxHeight = 200,
  className,
  rows = 1,
  bare = true,
  ref: forwardedRef,
  ...props
}: AutosizeTextareaProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(forwardedRef, () => ref.current!, []);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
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
  }, [value, maxHeight]);

  return (
    <Textarea
      ref={ref}
      value={value}
      rows={rows}
      className={cn('resize-none', bare && BARE, className)}
      {...props}
    />
  );
}
