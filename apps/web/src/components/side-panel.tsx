import { useLayoutEffect, type ComponentPropsWithRef, type ReactNode } from 'react';
import { SIDE_PANEL_MOVED } from '@/lib/page-give';
import { cn } from '@/lib/utils';

/**
 * Side panel over the page (a file's details, a call, cropping a picture): a card at the right edge
 * from tablet up, a bottom sheet on phones. It takes the focus itself (`tabIndex={-1}`), so callers
 * focus it from an effect; callers add their own `data-*` hook.
 */
export function SidePanel({
  className,
  side = 'right',
  ref,
  ...props
}: ComponentPropsWithRef<'aside'> & {
  /**
   * `left`: the same card at the left edge, at every width (a menu that slides in). `bottom`: the
   * phone's sheet at every width, half as high (centred, at most 720 px) – where the page needs its
   * whole width and the upper half stays the page's.
   */
  side?: 'left' | 'right' | 'bottom';
}) {
  // Came and gone, the page's toolbars fit their new width at once (`onSidePanelMoved`).
  useLayoutEffect(() => {
    const moved = () => window.dispatchEvent(new Event(SIDE_PANEL_MOVED));
    queueMicrotask(moved);
    return () => {
      queueMicrotask(moved);
    };
  }, []);
  return (
    <aside
      data-side-panel
      data-side={side}
      tabIndex={-1}
      {...props}
      ref={ref}
      className={cn(
        'fixed z-40 flex flex-col overflow-hidden bg-background text-foreground shadow-lg ring-1 ring-foreground/10 outline-none',
        side === 'left'
          ? 'inset-y-2 left-2 w-3/4 rounded-xl sm:max-w-sm'
          : side === 'bottom'
            ? 'inset-x-0 bottom-0 mx-auto max-h-[50dvh] w-full max-w-[720px] rounded-t-xl'
            : cn(
                // Phone: bottom sheet.
                'inset-x-0 bottom-0 max-h-[85dvh] rounded-t-xl',
                // Tablet and up: a card at the right edge as wide as shadcn's sheet (`w-3/4`,
                // `max-w-sm`), 8px from the window all round, as the side bar on the left; its
                // left edge where the page gives way (`mr-98`: the sheet's 24rem and its 8px).
                'md:inset-y-2 md:right-2 md:left-auto md:max-h-none md:w-3/4 md:max-w-sm md:rounded-xl',
              ),
        className,
      )}
    />
  );
}

/** The panel's header: title row and meta lines, as shadcn's sheet header. */
export function SidePanelHeader({ children }: { children: ReactNode }) {
  return <header className="flex flex-col gap-0.5 p-4">{children}</header>;
}
