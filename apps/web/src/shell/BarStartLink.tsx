import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import { cn } from '@/lib/utils';
import { Icon, type IconName } from '@/components/icon';
import { sideBarFoldedRow, sideBarHide, sideBarRow } from './SideBar';
import { Button, type ButtonProps } from '@/components/ui/button';

/**
 * A side bar's start – „Aktuell“: a row as every other (`sideBarRow`), on the ink only where one is
 * (the user, 2026-12-17: „normales Seitenleisten-Ding vom Look“). `away`: on a page that stands over it (`?neu=`) it is not where one is.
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
    <div data-side-row="" className="group/start relative flex min-w-0 flex-1">
      <NavLink
        to={to}
        end
        title={folded ? label : undefined}
        aria-label={folded ? label : undefined}
        {...(away ? { 'aria-current': false as const } : {})}
        className={(state) =>
          cn(
            sideBarRow(state),
            'min-w-0 flex-1',
            folded && cn(sideBarFoldedRow, 'bar:flex-none'),
            !folded && (action || count > 0) && 'pr-9',
          )
        }
      >
        <Icon name="home" />
        <span className={cn('min-w-0 flex-1 truncate', folded && sideBarHide)}>{label}</span>
      </NavLink>
      {count > 0 && !folded && (
        <span
          aria-label={`${count} ungelesen`}
          className={cn(
            'pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-fg-subtle tabular-nums',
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
export function BarStartAction({
  icon,
  label,
  ...props
}: Omit<ButtonProps, 'size' | 'variant' | 'className' | 'children'> & {
  icon: IconName;
  label: string;
}) {
  return (
    <Button
      size="icon-xs"
      variant="ghost"
      aria-label={label}
      title={label}
      {...props}
      // Shown on the row's hover or focus. Its colours kept: it stands beside the row, not in it, so
      // on the picked row's ink ghost's own would be dark on black.
      className="text-fg-subtle! opacity-0 group-hover/start:opacity-100 focus-visible:opacity-100 aria-expanded:bg-fg/10! aria-expanded:opacity-100 pointer-coarse:opacity-100"
    >
      <Icon name={icon} />
    </Button>
  );
}
