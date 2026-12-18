import type * as React from 'react';
import { cva } from 'class-variance-authority';
import { Button as ButtonPrimitive, type ButtonProps } from 'react-aria-components';
import { cn } from '@/lib/utils';

/*
 * shadcn's sidebar (style aria-nova) – its menu only: the row's look, the action at its end, the
 * count. The rest of it (provider, sheet, rail, collapsing) the app's own bar does (`shell/SideBar`).
 * Its `sidebar-*` colours are shadcn's base ones here (no own sidebar theme); hover and
 * transitions as shadcn ships them. The action takes its row's colour (as the badge does) instead
 * of `text-sidebar-foreground`: on the picked row's ink it would vanish.
 */

const sidebarMenuButtonVariants = cva(
  'peer/menu-button group/menu-button flex w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm ring-ring outline-hidden transition-[width,height,padding] hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 active:bg-accent active:text-accent-foreground disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 aria-expanded:hover:bg-accent aria-expanded:hover:text-accent-foreground data-open:hover:bg-accent data-open:hover:text-accent-foreground data-active:bg-accent data-active:font-medium data-active:text-accent-foreground [&_svg]:shrink-0 [&>span:last-child]:truncate',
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

function SidebarMenuAction({
  className,
  ...props
}: Omit<ButtonProps, 'className'> &
  React.RefAttributes<HTMLButtonElement> & { className?: string }) {
  return (
    <ButtonPrimitive
      data-slot="sidebar-menu-action"
      data-sidebar="menu-action"
      className={cn(
        'absolute top-1.5 right-1 flex aspect-square w-5 items-center justify-center rounded-md p-0 ring-ring outline-hidden transition-transform peer-hover/menu-button:text-accent-foreground hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 [&>svg]:shrink-0',
        className,
      )}
      {...props}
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

export { SidebarMenuAction, SidebarMenuBadge, sidebarMenuButtonVariants };
