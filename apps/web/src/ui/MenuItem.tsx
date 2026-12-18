import type {
  ComponentPropsWithRef,
  ElementType,
  HTMLAttributes,
  MouseEvent,
  ReactNode,
} from 'react';
import { cn } from '@/lib/utils';
import { Divider } from './Divider';
import { Icon, type IconName } from '@/components/icon';

interface MenuItemOwnProps<T extends ElementType> {
  /**
   * `button` (default), `a` (full page navigation), a router `Link`, or `div` for a static,
   * non-interactive row (e.g. a status line).
   */
  as?: T;
  /** An icon name (18px, `text-fg-subtle` unless danger) or any node (avatar, brand mark). */
  icon?: IconName | ReactNode;
  /** Content at the end of the row: a check, a kbd hint, an arrow. */
  trailing?: ReactNode;
  /** The current choice in a list (`bg-accent`, `aria-current` on buttons). */
  selected?: boolean;
  tone?: 'default' | 'danger';
  /**
   * `sm` (default): 13px menu row; `md`: 14px option row in a dialog list; `bar`: a side bar's row
   * (`sideBarRow`) – its icon, a mark's box and its name where the bar's rows have them.
   */
  size?: 'sm' | 'md' | 'bar';
  /** Padding of the surrounding panel (`4` menus, `6` header popovers) – shadcn's `rounded-md` for both. */
  inset?: 4 | 6;
  /** Not selectable: no hover, clicks are swallowed, `aria-disabled`. */
  disabled?: boolean;
  /** Disabled rows are dimmed (default); `false` keeps full opacity (current location). */
  dimDisabled?: boolean;
  /**
   * A disabled `button` stays focusable (`aria-disabled` instead of `disabled`), e.g. menu items
   * that keep their `title` as the reason and stay in the roving focus order.
   */
  focusableWhenDisabled?: boolean;
  /** One-line label that ends in "…" instead of wrapping. */
  truncate?: boolean;
  children: ReactNode;
}

export type MenuItemProps<T extends ElementType = 'button'> = MenuItemOwnProps<T> &
  Omit<ComponentPropsWithRef<T>, keyof MenuItemOwnProps<T>>;

/** shadcn's menu item (`sm`), its list option (`md`); a side bar's row stays the bar's. */
const sizeClasses = {
  sm: "gap-1.5 rounded-md px-1.5 py-1 text-sm [&_svg:not([class*='size-'])]:size-4",
  md: "gap-2 rounded-md px-2 py-1.5 text-sm [&_svg:not([class*='size-'])]:size-4",
  bar: 'min-h-9 gap-2.5 rounded-chip border-y border-transparent bg-clip-padding px-2.5 py-0 text-sm',
} as const;

/**
 * A row in a menu, popover or option list: icon, label, trailing content. Hover and keyboard
 * focus share the `bg-hover` tint; keyboard focus adds an inset mention-blue ring (WCAG 1.4.11).
 */
export function MenuItem<T extends ElementType = 'button'>({
  as,
  icon,
  trailing,
  selected = false,
  tone = 'default',
  size = 'sm',
  inset: _inset,
  disabled = false,
  dimDisabled = true,
  focusableWhenDisabled = false,
  truncate = false,
  className,
  children,
  onClick,
  ...props
}: MenuItemProps<T>) {
  const Component: ElementType = as ?? 'button';
  const isButton = Component === 'button';
  const interactive = Component !== 'div';
  const danger = tone === 'danger';

  const handleClick = (event: MouseEvent<HTMLElement>) => {
    if (disabled) {
      event.preventDefault();
      return;
    }
    (onClick as ((event: MouseEvent<HTMLElement>) => void) | undefined)?.(event);
  };

  return (
    <Component
      {...(isButton && { type: 'button' })}
      {...(isButton && disabled && !focusableWhenDisabled && { disabled: true })}
      aria-disabled={(interactive && disabled) || undefined}
      aria-current={(isButton && selected) || undefined}
      onClick={interactive ? handleClick : undefined}
      className={cn(
        'flex w-full items-center text-left outline-hidden select-none [&_svg]:shrink-0',
        sizeClasses[size],
        size === 'bar'
          ? [
              interactive &&
                !disabled &&
                // The tint alone is ~1.3:1 on glass: keyboard focus adds the inset mention ring.
                'focus-visible:bg-hover focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset',
              disabled && dimDisabled && 'opacity-40',
              selected && 'bg-surface-2',
              danger ? 'text-danger' : 'text-fg',
            ]
          : [
              interactive &&
                !disabled &&
                (danger
                  ? 'hover:bg-destructive/10 focus-visible:bg-destructive/10 dark:hover:bg-destructive/20 dark:focus-visible:bg-destructive/20'
                  : 'hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground'),
              disabled && dimDisabled && 'opacity-50',
              selected && 'bg-accent text-accent-foreground',
              danger && 'text-destructive',
            ],
        interactive && disabled && 'cursor-default',
        className,
      )}
      {...props}
    >
      {typeof icon === 'string' ? (
        size === 'bar' ? (
          <Icon
            name={icon as IconName}
            size={18}
            className={danger ? undefined : 'text-fg-subtle'}
          />
        ) : (
          <Icon name={icon as IconName} />
        )
      ) : size === 'bar' && icon ? (
        // A mark (a workspace's, an app's) as large as an avatar, its middle on the icons' line.
        <span className="-mx-[3px] flex size-6 shrink-0 items-center justify-center">{icon}</span>
      ) : (
        icon
      )}
      <span className={cn('min-w-0 flex-1', truncate ? 'truncate' : 'flex items-center gap-2')}>
        {children}
      </span>
      {trailing}
    </Component>
  );
}

/** Hairline between groups of menu rows (shadcn's menu separator). */
export function MenuDivider({ className }: { className?: string }) {
  return <Divider className={cn('-mx-1 my-1', className)} />;
}

/** Small uppercase caption above a group of rows ("Workspaces"). Give it an `id` to label a group. */
export function MenuHeading({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn('px-1.5 py-1 text-xs font-medium text-muted-foreground', className)}
      {...props}
    />
  );
}
