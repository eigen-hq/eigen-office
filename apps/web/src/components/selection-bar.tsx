import { cloneElement, Fragment, isValidElement, useLayoutEffect, useRef, useState } from 'react';
import { ActionMenu, ActionMenuButton, type MenuAction } from '@/components/action-menu';
import { Toolbar, type ToolbarProps } from '@/components/ui/toolbar';
import { Button } from '@/components/ui/button';
import { DotsThreeVerticalIcon, XIcon } from '@phosphor-icons/react';

interface SelectionBarProps extends Omit<ToolbarProps, 'aria-label' | 'role' | 'children'> {
  count: number;
  actions: readonly MenuAction[];
  onClear: () => void;
  /** What is selected, e.g. "Ausgewählte Dateien". */
  label: string;
}

/** `gap-1` between the actions (px). */
const GAP = 4;

/**
 * What is selected and what can be done with it – the files in Cloud (in the toolbar's place).
 * Several items, one bar: close (Esc), the count, the actions as buttons whose labels give way to
 * their icons on phones.
 *
 * As tall as the row of filters it stands in for (36px: `p-1` round 28px controls, as the
 * `SegmentedControl`'s segments), so nothing below moves by a pixel when a pick comes or goes.
 *
 * One row: what does not fit beside the count (a panel beside the page, a narrow window) goes,
 * from the end, behind a „…“ menu – measured on invisible copies of the buttons, as `ViewToolbar`
 * measures its parts, so the choice never flips back and forth.
 */
export function SelectionBar({
  count,
  actions,
  onClear,
  label,
  className,
  ...props
}: SelectionBarProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const countRef = useRef<HTMLSpanElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(actions.length);
  const keys = actions.map((action) => action.key ?? action.label).join('\n');

  useLayoutEffect(() => {
    const root = rootRef.current;
    const box = root?.parentElement;
    const closer = closeRef.current;
    const counted = countRef.current;
    const measure = measureRef.current;
    if (!root || !box || !closer || !counted || !measure) return;
    const px = (element: Element, ...sides: ('paddingLeft' | 'paddingRight')[]) => {
      const style = getComputedStyle(element);
      return sides.reduce((sum, side) => sum + parseFloat(style[side]), 0);
    };
    const fit = () => {
      // Layout widths, not what a transform draws at the moment.
      const scale =
        root.offsetWidth > 0 ? root.getBoundingClientRect().width / root.offsetWidth : 1;
      const width = (element: Element | null) =>
        element ? element.getBoundingClientRect().width / (scale || 1) : 0;
      const part = (name: string) => width(measure.querySelector(`[data-measure='${name}']`));
      // The room the bar may take – its container's, not its own: a bar as wide as what it shows
      // would never get back what went behind „…“.
      const style = getComputedStyle(root);
      const frame =
        px(root, 'paddingLeft', 'paddingRight') +
        parseFloat(style.borderLeftWidth) +
        parseFloat(style.borderRightWidth);
      const room =
        box.clientWidth -
        px(box, 'paddingLeft', 'paddingRight') -
        frame -
        width(closer) -
        width(counted) -
        2 * GAP;
      const all = measure.querySelectorAll('[data-measure^="action-"]').length;
      const widths = Array.from({ length: all }, (_, index) => part(`action-${index}`));
      const total = widths.reduce((sum, each) => sum + each, 0) + GAP * Math.max(all - 1, 0);
      let next = all;
      if (total > room) {
        let used = part('more');
        next = 0;
        while (next < all && used + GAP + (widths[next] ?? 0) <= room) {
          used += GAP + (widths[next] ?? 0);
          next += 1;
        }
      }
      setShown(next);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    observer.observe(counted);
    for (const each of measure.children) observer.observe(each);
    return () => observer.disconnect();
  }, [keys]);

  const look = (action: MenuAction) => (
    <Button
      variant={action.tone === 'danger' ? 'destructive' : 'ghost'}
      size="xs"
      isDisabled={action.disabled}
      title={action.title ?? action.label}
      aria-label={action.label}
      {...(!action.submenu && { onPress: action.onSelect })}
    >
      {isValidElement<{ 'data-icon'?: string }>(action.icon) &&
        cloneElement(action.icon, { 'data-icon': 'inline-start' })}
      {/* On phones the icons alone. */}
      <span className="max-sm:hidden">{action.label}</span>
    </Button>
  );
  // One with choices of its own (a status to set) opens them under it.
  const button = (action: MenuAction) =>
    action.submenu ? (
      <ActionMenuButton label={action.label} actions={action.submenu}>
        {look(action)}
      </ActionMenuButton>
    ) : (
      look(action)
    );
  const rest = actions.slice(shown);

  return (
    <Toolbar ref={rootRef} data-selection-bar aria-label={label} className={className} {...props}>
      <Button
        ref={closeRef}
        aria-label="Auswahl aufheben (Esc)"
        size="icon-xs"
        onPress={onClear}
        variant="ghost"
        title="Auswahl aufheben (Esc)"
      >
        <XIcon />
      </Button>
      <span
        ref={countRef}
        className="px-2 text-sm font-medium whitespace-nowrap text-foreground tabular-nums"
        aria-live="polite"
      >
        {count}
        <span> ausgewählt</span>
      </span>
      <div className="relative ml-auto flex items-center gap-1">
        {actions.slice(0, shown).map((action) => (
          <Fragment key={action.key ?? action.label}>{button(action)}</Fragment>
        ))}
        {rest.length > 0 && (
          <ActionMenu label="Weitere Aktionen" actions={rest} triggerSize="icon-xs" />
        )}
        {/* The invisible copies the row is measured by – out of reach for focus and readers. */}
        <div
          ref={measureRef}
          aria-hidden
          inert
          className="pointer-events-none invisible absolute top-0 right-0 flex h-0 w-max overflow-hidden"
        >
          {actions.map((action, index) => (
            <div
              key={action.key ?? action.label}
              className="flex shrink-0"
              data-measure={`action-${index}`}
            >
              {look(action)}
            </div>
          ))}
          <div className="flex shrink-0" data-measure="more">
            <Button
              aria-label="Weitere Aktionen"
              size="icon-xs"
              variant="ghost"
              title="Weitere Aktionen"
            >
              <DotsThreeVerticalIcon />
            </Button>
          </div>
        </div>
      </div>
    </Toolbar>
  );
}
