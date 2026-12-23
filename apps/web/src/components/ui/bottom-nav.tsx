import type { ComponentProps, ReactNode } from 'react';
import {
  Button as ButtonPrimitive,
  Link as LinkPrimitive,
  type ButtonProps,
  type LinkProps,
} from 'react-aria-components';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

/*
 * shadcn has no bar at a phone's lower edge: React Aria's Link (a place) and Button (what opens
 * over the page) side by side, icon over word, in shadcn's colours. While it is there `--app-foot`
 * is its height (index.css) – what a page's height leaves for it.
 */

function BottomNav({ className, ...props }: ComponentProps<'nav'>) {
  return (
    <nav
      data-slot="bottom-nav"
      className={cn(
        // Under the side panels (`z-40`), which come up over it as sheets.
        'fixed inset-x-0 bottom-0 z-20 flex h-(--app-foot) border-t border-border bg-background px-2 pb-[env(safe-area-inset-bottom)]',
        className,
      )}
      {...props}
    />
  );
}

const itemClass =
  'flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-md text-xs font-medium text-muted-foreground ring-ring/50 outline-none transition-colors ring-inset focus-visible:ring-[3px] [&_svg]:pointer-events-none [&_svg]:size-6 [&_svg]:shrink-0';

type BottomNavItemProps = {
  icon: ReactNode;
  children: string;
  /** What is new there: on the icon's corner. */
  count?: number | undefined;
  /** Where one is. */
  isCurrent: boolean;
  className?: string;
} & (
  | (Omit<LinkProps, 'children' | 'className'> & { href: string })
  | (Omit<ButtonProps, 'children' | 'className'> & { href?: never })
);

function BottomNavItem({
  icon,
  children,
  count = 0,
  isCurrent,
  className,
  ...props
}: BottomNavItemProps) {
  const look = cn(itemClass, isCurrent && 'text-foreground', className);
  const content = (
    <>
      <span className="relative flex">
        {icon}
        {count > 0 && (
          <Badge className="absolute -top-2 left-3.5">{count > 99 ? '99+' : count}</Badge>
        )}
      </span>
      <span className="max-w-full truncate">{children}</span>
    </>
  );
  return props.href !== undefined ? (
    <LinkPrimitive
      data-slot="bottom-nav-item"
      aria-current={isCurrent ? 'page' : undefined}
      className={look}
      {...props}
    >
      {content}
    </LinkPrimitive>
  ) : (
    <ButtonPrimitive data-slot="bottom-nav-item" className={look} {...props}>
      {content}
    </ButtonPrimitive>
  );
}

export { BottomNav, BottomNavItem };
