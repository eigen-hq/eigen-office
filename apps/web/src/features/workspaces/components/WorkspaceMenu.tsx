import { useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useAuthProviders, useMe } from '@/lib/api';
import { routes } from '@/lib/routes';
import { cn, Icon, IconButton, MenuHeading, MenuItem } from '@/ui';
import { installationHost, useInstallations } from '../hooks/useInstallations';
import { useActiveWorkspace } from '../hooks/useWorkspace';
import { HeaderPopover } from './HeaderPopover';
import { InstallationRows } from './InstallationRows';
import { WorkspaceMark } from './WorkspaceMark';

/**
 * Header: the workspace one is in, by its logo alone (its name stands in the menu, the user
 * 2026-12-15) – as Slack's top left. Its menu lists it and the other workspaces one goes to, each
 * another Eigen Office (one installation, one workspace: another one lies at its own address), a
 * click away; „Workspace beitreten …“ takes an
 * address or an invitation link and goes there. No „Neuer Workspace“: a new one is a new
 * installation (the user, 2026-12-15).
 */
export function WorkspaceMenu({
  row = null,
  after,
  footAlign = 'right',
}: {
  /**
   * At a side bar's foot (Cloud, Sender – no header): `open` a row of its whole width with the
   * name, `folded` the mark alone in the icons' column.
   */
  row?: 'open' | 'folded' | 'foot' | null;
  /** In the open row, before the chevron: who of it is online. */
  after?: ReactNode;
  /**
   * `foot`: which edge the menu keeps – the open bar's right; `left`: the folded column's, where
   * it is a column of pictures beside the mark, no wider than it.
   */
  footAlign?: 'left' | 'right';
} = {}) {
  const { data: me } = useMe();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { others, goTo } = useInstallations();
  // The folded column's: pictures only, till „Workspace beitreten“ needs its field.
  const [joining, setJoining] = useState(false);
  const column = row === 'foot' && footAlign === 'left' && !joining;
  const current = useActiveWorkspace();
  // The desktop app's own pages are this computer's, no installation.
  const desktop = useAuthProviders().data?.desktop ?? false;
  if (!me?.user || !current || desktop) return null;
  const host = installationHost(window.location.origin);
  // Cloud and Sender name the workspace alone – in their side bar and in their header on a phone
  // or tablet (the user, 2026-12-16: „Adresse weg“). Writer, Reader and Slider keep it.
  const showHost =
    !row &&
    !pathname.startsWith(routes.cloud(current.id)) &&
    !pathname.startsWith(routes.messages(current.id));

  return (
    <HeaderPopover
      label={`Workspace: ${current.name}`}
      className={row === 'open' ? 'w-full' : undefined}
      // At the foot's end (`SideBarFoot`): over it, the side bar's width, flush with its edges.
      {...(row === 'foot' &&
        (footAlign === 'left'
          ? {
              // Beside the mark, its bottom level with it: a column as wide as the bar's.
              panelPosition: 'none' as const,
              // The pictures as the bar's rows (no ground); the field to join on glass.
              ...(column && { panelTone: 'bare' as const }),
              panelClassName: column
                ? 'absolute bottom-0 left-full ml-2 w-[38px] origin-bottom-left items-center'
                : 'absolute -bottom-1 left-full ml-2 w-[260px] origin-bottom-left',
            }
          : {
              // Rows of the bar over its foot, as wide as the bar (the user, 2026-12-16).
              side: 'top' as const,
              align: footAlign,
              panelTone: 'bare' as const,
              panelClassName: 'w-[228px]',
            }))}
      triggerClassName={
        row === 'open'
          ? 'flex h-9 w-full min-w-0 items-center gap-2.5 rounded-chip px-[7px] text-sm text-fg transition-colors hover:bg-hover aria-expanded:bg-hover'
          : row === 'folded' || row === 'foot'
            ? 'flex h-9 w-[38px] items-center justify-center rounded-chip transition-colors hover:bg-hover aria-expanded:bg-hover'
            : 'flex h-9 items-center gap-1 rounded-control px-1.5 text-fg transition-colors hover:bg-hover aria-expanded:bg-hover'
      }
      trigger={() => (
        <>
          <WorkspaceMark name={current.name} logoUrl={current.logoUrl} {...(row && { size: 24 })} />
          {row === 'open' && <span className="min-w-0 truncate">{current.name}</span>}
          {row === 'open' && after}
          {(row === 'open' || !row) && (
            <Icon
              name="expandMore"
              size={18}
              className={cn('shrink-0 text-fg-subtle', row === 'open' && 'ml-auto')}
            />
          )}
        </>
      )}
    >
      {(close) =>
        column ? (
          <>
            <button
              type="button"
              aria-label={current.name}
              aria-current="true"
              title={current.name}
              className="flex h-9 w-[38px] items-center justify-center rounded-chip bg-hover"
              onClick={close}
            >
              <WorkspaceMark name={current.name} logoUrl={current.logoUrl} size={24} />
            </button>
            <IconButton
              icon="settings"
              label="Workspace-Einstellungen"
              variant="ghost"
              size="lg"
              onClick={() => {
                close();
                void navigate(routes.workspaceSettings(current.id));
              }}
            />
            {others.map((origin) => (
              <IconButton
                key={origin}
                icon="public"
                label={`Zu ${installationHost(origin)} wechseln`}
                variant="ghost"
                size="lg"
                onClick={() => {
                  close();
                  goTo(origin);
                }}
              />
            ))}
            <IconButton
              icon="add"
              label="Workspace beitreten …"
              variant="ghost"
              size="lg"
              onClick={() => setJoining(true)}
            />
          </>
        ) : (
          <>
            {/* In a side bar its trigger says what this is: no heading over the list. */}
            {!row && <MenuHeading>Workspaces</MenuHeading>}
            {/* In a side bar the workspace's settings at its row's end, as an installation's
                „Entfernen“ (the user, 2026-12-16) – no longer in the account's panel there. */}
            <div className="group relative">
              <MenuItem
                size="md"
                selected
                icon={<WorkspaceMark name={current.name} logoUrl={current.logoUrl} />}
                className={cn(row && 'pr-10')}
                onClick={close}
              >
                <span className="truncate">{current.name}</span>
                {showHost && (
                  <span className="ml-auto shrink-0 truncate text-xs text-fg-subtle">{host}</span>
                )}
              </MenuItem>
              {row && (
                <IconButton
                  icon="settings"
                  label="Workspace-Einstellungen"
                  variant="subtle"
                  size="compact"
                  className="absolute top-1/2 right-1 -translate-y-1/2"
                  onClick={() => {
                    close();
                    void navigate(routes.workspaceSettings(current.id));
                  }}
                />
              )}
            </div>
            <InstallationRows close={close} joining={joining} />
          </>
        )
      }
    </HeaderPopover>
  );
}
