import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import { buttonClasses, cn, Icon, IconButton, type IconButtonProps } from '@/ui';

/**
 * A side bar's start as its first button – „Aktuell“ in Cloud and Sender: the ink of the
 * bar, the same from every page. Open, as wide as the bar, its icon and name where the rows' stand
 * (`px-2.5`, `gap-2.5`). `away`: on a page that stands over it (`?neu=`) it is not where one is.
 * Folded (`bar:`), only its icon. `action` stands at its right end (`BarStartAction`). `count`: what
 * is unread, at its right end as the rows' counts („Post“, „Entwürfe“) – under the pointer the
 * action takes its place (the user, 2026-12-15: „dass Home eben auch eine Zahl da haben kann“).
 */
export function BarStartLink({
  to,
  label,
  away = false,
  folded = false,
  action,
  count = 0,
}: {
  to: string;
  label: string;
  away?: boolean;
  folded?: boolean;
  action?: ReactNode;
  count?: number;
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
          // The rows' radius: one size and shape for every button of the bar (the user,
          // 2026-12-16: „nicht so ein crazy Sonder-Treatment“) – 12, as every 36px button.
          'min-w-0 flex-1 rounded-control!',
          folded
            ? // Folded as a folded row: the bar's 38px wide, 36px high.
              'bar:w-[38px] bar:flex-none bar:gap-0 bar:px-0'
            : // `cn` does not merge: the row's inset over the button's.
              'justify-start! gap-2.5! px-2.5!',
          !folded && (action || count > 0) && 'pr-9!',
        )}
      >
        <Icon name="home" size={18} />
        <span className={cn('truncate', folded && 'bar:hidden')}>{label}</span>
      </NavLink>
      {count > 0 && !folded && (
        <span
          aria-label={`${count} ungelesen`}
          className={cn(
            'pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-on-primary/70 tabular-nums transition-opacity',
            // Under the pointer or on its focus the action stands there; on touch it always does.
            action &&
              'group-hover/start:opacity-0 group-has-[button:focus-visible]/start:opacity-0 pointer-coarse:right-9',
          )}
        >
          {count}
        </span>
      )}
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
