import { useId, type ReactNode } from 'react';
import { Popover } from '@/components/ui/popover';
import { usePopover } from '@/hooks/use-popover';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { SidebarMenuButton } from '@/components/ui/sidebar';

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
  panelClassName,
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
  /** The trigger as shadcn's ghost button of this size, `triggerClassName` for its place only. */
  triggerSize?: React.ComponentProps<typeof Button>['size'];
  /** The trigger as a row of a side bar: shadcn's sidebar menu button, as every row there. */
  sideBarRow?: boolean;
  align?: 'left' | 'right';
  /** `top`: over the trigger – at a side bar's foot; `right`: beside it – a folded bar's. */
  side?: 'top' | 'bottom' | 'right';
  panelClassName?: string;
  onOpenChange?: (open: boolean) => void;
  children: (close: () => void) => ReactNode;
}) {
  const { open, close, wrapperRef, triggerProps, popoverProps } = usePopover({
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
          className={triggerClassName}
        >
          {trigger(open)}
        </Button>
      )}
      {open && (
        <Popover
          {...popoverProps}
          placement={
            side === 'right'
              ? `right ${align === 'left' ? 'top' : 'bottom'}`
              : `${side} ${align === 'left' ? 'start' : 'end'}`
          }
          className={cn('overflow-y-auto', panelClassName)}
        >
          {children(closeAndRefocus)}
        </Popover>
      )}
    </div>
  );
}
