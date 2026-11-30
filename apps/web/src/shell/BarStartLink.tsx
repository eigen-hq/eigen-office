import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import { buttonClasses, cn, Icon, IconButton, type IconButtonProps } from '@/ui';

/**
 * A side bar's start as its first button – Cloud's „Zuletzt“, Sender's „Aktuell“: the ink of the
 * bar, the same from every page. Open, as wide as the bar, its icon and name where the rows' stand
 * (`px-2.5`, `gap-2.5`). `away`: on a page that stands over it (`?neu=`) it is not where one is.
 * Folded (`lg`), only its icon. `action` stands at its right end (`BarStartAction`).
 */
export function BarStartLink({
  to,
  label,
  away = false,
  folded = false,
  action,
}: {
  to: string;
  label: string;
  away?: boolean;
  folded?: boolean;
  action?: ReactNode;
}) {
  return (
    <div className="group/start relative flex min-w-0 flex-1">
      <NavLink
        to={to}
        end
        title={folded ? label : undefined}
        aria-label={folded ? label : undefined}
        {...(away ? { 'aria-current': false as const } : {})}
        className={cn(
          buttonClasses({ variant: 'primary', size: 'md' }),
          'min-w-0 flex-1',
          folded
            ? // Folded a square as high as it is open (36px, the page's title row), 1px in from
              // the bar's 38px edges so its icon stands over the rows' icons.
              'lg:mx-px lg:w-9 lg:flex-none lg:gap-0 lg:px-0'
            : // `cn` does not merge: the row's inset over the button's.
              'justify-start! gap-2.5! px-2.5!',
          !folded && action && 'pr-9!',
        )}
      >
        <Icon name="home" size={18} />
        <span className={cn('truncate', folded && 'lg:hidden')}>{label}</span>
      </NavLink>
      {action && !folded && <span className="absolute top-1.5 right-1.5 flex">{action}</span>}
    </div>
  );
}

/**
 * The start's action at its right end („Neu“'s plus): there on hover, on focus, while what it
 * opens is open – and always where nothing hovers (touch).
 */
export function BarStartAction(props: Omit<IconButtonProps, 'size' | 'variant' | 'className'>) {
  return (
    <IconButton
      size="xs"
      iconSize={18}
      variant="ghost"
      {...props}
      // On the start's ink, not the bar's: its text and a veil of it.
      className="text-on-primary! opacity-0 transition-opacity group-hover/start:opacity-100 hover:bg-on-primary/10! focus-visible:opacity-100 aria-expanded:bg-on-primary/10! aria-expanded:opacity-100 pointer-coarse:opacity-100"
    />
  );
}
