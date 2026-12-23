import { Button as ButtonPrimitive, type ButtonProps } from 'react-aria-components';
import { cn } from '@/lib/utils';

/*
 * The handle at a sheet's top, as in shadcn's Drawer: it says the sheet can be pulled down, and a
 * press on it closes it. shadcn's Drawer itself is not here – it is a dialog of its own (Vaul), our
 * sheets are the side panels, not modal and swiped by `usePanelSwipe`: React Aria's Button in the
 * handle's look.
 */
function DrawerHandle({
  className,
  ...props
}: Omit<ButtonProps, 'children' | 'className'> & { className?: string }) {
  return (
    <ButtonPrimitive
      data-slot="drawer-handle"
      className={cn(
        'group/drawer-handle flex h-6 w-full shrink-0 items-center justify-center outline-none',
        className,
      )}
      {...props}
    >
      <span className="h-1 w-10 rounded-full bg-muted-foreground/40 ring-ring/50 group-focus-visible/drawer-handle:ring-[3px]" />
    </ButtonPrimitive>
  );
}

export { DrawerHandle };
