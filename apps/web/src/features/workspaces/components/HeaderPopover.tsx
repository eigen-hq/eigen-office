import { useId, type ReactNode, type Ref } from 'react';
import { Popover, PopoverInline, PopoverScope } from '@/components/ui/popover';
import { usePopover } from '@/hooks/use-popover';
import { cn } from '@/lib/utils';
import { Button, type ButtonProps } from '@/components/ui/button';
import { SidebarMenuButton } from '@/components/ui/sidebar';

/** Undoes the button's own size and centring: the trigger's content sets them. */
const TRIGGER_RESET =
  'h-auto min-w-0 justify-start gap-0 px-0 text-[length:inherit] font-normal whitespace-normal';

/**
 * Header dropdown (workspace switcher, app switcher): the kit's `Button` as trigger and shadcn's popover below
 * it (React Aria). Escape, a click outside or `close` closes it and hands focus back to the trigger.
 */
export function HeaderPopover({
  label,
  before,
  className,
  trigger,
  triggerClassName,
  triggerSize,
  sideBarRow = false,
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
  /**
   * The trigger as shadcn's ghost button of this size, `triggerClassName` for its place only.
   * Without it the old way: the button's look undone (`TRIGGER_RESET`), the caller's classes draw it.
   */
  triggerSize?: ButtonProps['size'];
  /** The trigger as a row of a side bar: shadcn's sidebar menu button, as every row there. */
  sideBarRow?: boolean;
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
  const { open, close, wrapperRef, panelId, panelRef, triggerProps, popover, popoverProps } =
    usePopover({
      onOpenChange,
    });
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
      {sideBarRow ? (
        <SidebarMenuButton
          id={triggerId}
          aria-label={label}
          {...triggerProps}
          className={triggerClassName}
        >
          {trigger(open)}
        </SidebarMenuButton>
      ) : (
        <Button
          variant="ghost"
          size={triggerSize}
          id={triggerId}
          aria-label={label}
          {...triggerProps}
          className={triggerSize ? triggerClassName : cn(TRIGGER_RESET, triggerClassName)}
        >
          {trigger(open)}
        </Button>
      )}
      {open &&
        (panelPosition === 'none' ? (
          // In place, placed by `panelClassName` (a folded side bar's foot, its rows).
          <PopoverScope popover={popover}>
            <PopoverInline
              id={panelId}
              ref={panelRef as Ref<HTMLDivElement>}
              variant={panelTone === 'bare' ? 'bare' : 'default'}
              className={cn(
                panelTone !== 'bare' && 'p-1.5',
                panelClassName ?? 'w-[min(320px,calc(100vw-32px))]',
              )}
            >
              {children(closeAndRefocus)}
            </PopoverInline>
          </PopoverScope>
        ) : (
          <Popover
            {...popoverProps}
            placement={`${side} ${align === 'left' ? 'start' : 'end'}` as const}
            offset={panelTone ? 4 : 8}
            // A width of its own replaces the default.
            className={cn(
              'gap-0 overflow-y-auto',
              panelTone ? 'p-0' : 'p-1.5',
              panelClassName ?? 'w-[min(320px,calc(100vw-32px))]',
            )}
          >
            {children(closeAndRefocus)}
          </Popover>
        ))}
    </div>
  );
}
