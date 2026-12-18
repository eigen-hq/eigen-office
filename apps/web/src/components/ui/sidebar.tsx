import type * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Button as ButtonPrimitive, type ButtonProps } from 'react-aria-components';
import { bubblePress, renderNative, type NativeProps } from '@/lib/aria-native';
import { cn } from '@/lib/utils';

/*
 * shadcn's sidebar (style aria-nova) – its menu only: the row's look, the action at its end, the
 * count, their classes as shadcn ships them. The rest of it (provider, sheet, rail, collapsing) the
 * app's own bar does (`shell/SideBar`). Its `sidebar-*` colours are shadcn's base ones here
 * (`accent`, `ring` – no own sidebar theme); the action and the count take their row's colour
 * (no `text-sidebar-foreground`), and the count stands in its row's line, not `absolute`.
 */

const sidebarMenuButtonVariants = cva(
  'peer/menu-button group/menu-button flex w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm ring-ring outline-hidden transition-[width,height,padding] group-has-data-[sidebar=menu-action]/menu-item:pr-8 hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 active:bg-accent active:text-accent-foreground disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 aria-expanded:hover:bg-accent aria-expanded:hover:text-accent-foreground data-open:hover:bg-accent data-open:hover:text-accent-foreground data-active:bg-accent data-active:font-medium data-active:text-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0 [&>span:last-child]:truncate',
  {
    variants: {
      size: {
        default: 'h-8 text-sm',
        sm: 'h-7 text-xs',
        lg: 'h-12 text-sm',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  },
);

/**
 * shadcn's sidebar menu button (as it ships, without its tooltip and provider): a row of the bar
 * that is a button, not a link of the tree (`components/ui/tree`) – the app's row, the date's.
 * `isActive` its picked look (`data-active`).
 */
function SidebarMenuButton({
  isActive = false,
  size = 'default',
  className,
  title,
  tabIndex,
  onKeyDown,
  onPointerDown,
  onMouseDown,
  onPressStart,
  onPressUp,
  onPressEnd,
  ...props
}: Omit<ButtonProps, 'className' | 'onKeyDown'> &
  NativeProps<HTMLButtonElement> &
  React.RefAttributes<HTMLButtonElement> &
  VariantProps<typeof sidebarMenuButtonVariants> & { isActive?: boolean; className?: string }) {
  return (
    <ButtonPrimitive
      data-slot="sidebar-menu-button"
      data-sidebar="menu-button"
      data-size={size}
      data-active={isActive || undefined}
      className={cn(sidebarMenuButtonVariants({ size }), className)}
      {...props}
      {...bubblePress({ onPressStart, onPressUp, onPressEnd })}
      render={renderNative({ title, tabIndex, onKeyDown, onPointerDown, onMouseDown }, 'button')}
    />
  );
}

function SidebarMenuAction({
  className,
  title,
  tabIndex,
  onKeyDown,
  onPointerDown,
  onMouseDown,
  onPressStart,
  onPressUp,
  onPressEnd,
  ...props
}: Omit<ButtonProps, 'className' | 'onKeyDown'> &
  NativeProps<HTMLButtonElement> &
  React.RefAttributes<HTMLButtonElement> & { className?: string }) {
  return (
    <ButtonPrimitive
      data-slot="sidebar-menu-action"
      data-sidebar="menu-action"
      className={cn(
        'absolute top-1.5 right-1 flex aspect-square w-5 items-center justify-center rounded-md p-0 ring-ring outline-hidden transition-transform peer-hover/menu-button:text-accent-foreground peer-data-[size=default]/menu-button:top-1.5 peer-data-[size=lg]/menu-button:top-2.5 peer-data-[size=sm]/menu-button:top-1 after:absolute after:-inset-2 hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 md:after:hidden [&>svg]:size-4 [&>svg]:shrink-0',
        className,
      )}
      {...props}
      // As shadcn's Button here (`components/ui/button`): the native props React Aria leaves off,
      // its press bubbling on as a native button's.
      {...bubblePress({ onPressStart, onPressUp, onPressEnd })}
      render={renderNative({ title, tabIndex, onKeyDown, onPointerDown, onMouseDown }, 'button')}
    />
  );
}

function SidebarMenuBadge({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="sidebar-menu-badge"
      data-sidebar="menu-badge"
      className={cn(
        'pointer-events-none flex h-5 min-w-5 items-center justify-center rounded-md px-1 text-xs font-medium tabular-nums select-none peer-hover/menu-button:text-accent-foreground peer-data-active/menu-button:text-accent-foreground',
        className,
      )}
      {...props}
    />
  );
}

export { SidebarMenuAction, SidebarMenuBadge, SidebarMenuButton, sidebarMenuButtonVariants };
