import { useId, type ReactNode } from 'react';
import { cn, PopoverPanel, usePopover } from '@/ui';

/**
 * Header dropdown (workspace switcher, app switcher): a trigger button and shadcn's popover below
 * it (React Aria). Escape, a click outside or `close` closes it and hands focus back to the trigger. Fill it with
 * `MenuItem` / `MenuDivider` / `MenuHeading` rows (`inset={6}`, the default).
 */
export function HeaderPopover({
  label,
  before,
  className,
  trigger,
  triggerClassName,
  align = 'left',
  side = 'bottom',
  panelPosition = 'anchored',
  panelClassName,
  panelTone,
  onOpenChange,
  children,
}: {
  /** Accessible name of the trigger. */
  label: string;
  /** Stands before the trigger and belongs to it: the panel opens flush with its left edge. */
  before?: ReactNode;
  /** Of the wrapper the panel is anchored to. */
  className?: string;
  trigger: (open: boolean) => ReactNode;
  triggerClassName?: string;
  align?: 'left' | 'right';
  /** `top`: over the trigger – at a side bar's foot. */
  side?: 'top' | 'bottom';
  /**
   * `none`: in place, placed by `panelClassName` alone (beside the trigger, a folded side bar's
   * foot); else a popover at the wrapper (`--trigger-width` is its width).
   */
  panelPosition?: 'anchored' | 'none';
  panelClassName?: string;
  /** `bare`: rows of a side bar's foot – no ground, no padding, close over the trigger. */
  panelTone?: 'bare';
  onOpenChange?: (open: boolean) => void;
  children: (close: () => void) => ReactNode;
}) {
  const { open, close, wrapperRef, triggerProps, popoverProps } = usePopover({ onOpenChange });
  const triggerId = useId();
  // Focus back on the trigger before the panel (and the focused item) unmounts: a dialog the
  // item opens remembers the trigger, not <body>, and hands the focus back there when it closes.
  // By id: `children` runs during render, where the compiler lint forbids handing out refs.
  const closeAndRefocus = () => {
    document.getElementById(triggerId)?.focus();
    close();
  };

  return (
    <div ref={wrapperRef} className={cn('relative min-w-0', className)}>
      {before}
      <button
        type="button"
        id={triggerId}
        aria-label={label}
        {...triggerProps}
        className={triggerClassName}
      >
        {trigger(open)}
      </button>
      {open && (
        <PopoverPanel
          {...popoverProps}
          align={align === 'left' ? 'start' : 'end'}
          side={side}
          position={panelPosition}
          tone={panelTone}
          offset={panelTone ? 'sm' : 'md'}
          padding={panelTone ? 'none' : 'md'}
          // A width of its own replaces the default (no class merging: both would fight).
          className={panelClassName ?? 'w-[min(320px,calc(100vw-32px))]'}
        >
          {children(closeAndRefocus)}
        </PopoverPanel>
      )}
    </div>
  );
}
