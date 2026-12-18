import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useAuthProviders, useMe } from '@/lib/api';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { Icon } from '@/components/icon';
import { installationHost, useInstallations } from '../hooks/useInstallations';
import { useActiveWorkspace } from '../hooks/useWorkspace';
import { HeaderPopover } from './HeaderPopover';
import { InstallationRows } from './InstallationRows';
import { WorkspaceMark } from './WorkspaceMark';
import { Button } from '@/components/ui/button';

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
  footAlign = 'right',
}: {
  /** At a side bar's foot (Cloud, Sender – no header): the mark alone, a row's size. */
  row?: 'foot' | null;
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
  // or tablet (the user, 2026-12-16: „Adresse weg“). The pages between them (Konto,
  // Einstellungen) keep it.
  const showHost =
    !row &&
    !pathname.startsWith(routes.cloudApp(current.id)) &&
    !pathname.startsWith(routes.messages(current.id));

  return (
    <HeaderPopover
      label={`Workspace: ${current.name}`}
      // Shut, the folded column is pictures again.
      onOpenChange={(open) => !open && setJoining(false)}
      // At the foot's end (`SideBarFoot`): over it, the side bar's width, flush with its edges.
      {...(row === 'foot' &&
        (footAlign === 'left'
          ? {
              // Beside the mark, its bottom level with it: a column as wide as the bar's.
              panelPosition: 'none' as const,
              // The pictures as the bar's rows (no ground); the field to join on glass.
              ...(column && { panelTone: 'bare' as const }),
              panelClassName: column
                ? 'absolute bottom-0 left-full ml-2 w-9 origin-bottom-left items-center'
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
        row
          ? 'flex h-9 w-9 items-center justify-center rounded-chip aria-expanded:bg-hover'
          : 'flex h-9 items-center gap-1 rounded-control px-1.5 text-fg aria-expanded:bg-hover'
      }
      trigger={() => (
        <>
          <WorkspaceMark name={current.name} logoUrl={current.logoUrl} {...(row && { size: 24 })} />
          {!row && <Icon name="expandMore" size={18} className="shrink-0 text-fg-subtle" />}
        </>
      )}
    >
      {(close) =>
        column ? (
          <>
            <Button
              variant="ghost"
              aria-label={current.name}
              aria-current="true"
              title={current.name}
              onPress={close}
              className="size-9 rounded-chip bg-muted px-0"
            >
              <WorkspaceMark name={current.name} logoUrl={current.logoUrl} size={24} />
            </Button>
            <Button
              aria-label="Workspace-Einstellungen"
              variant="ghost"
              size="icon-lg"
              onPress={() => {
                close();
                void navigate(routes.workspaceSettings(current.id));
              }}
              title="Workspace-Einstellungen"
            >
              <Icon name="settings" />
            </Button>
            {others.map((origin) => (
              <Button
                key={origin}
                aria-label={`Zu ${installationHost(origin)} wechseln`}
                variant="ghost"
                size="icon-lg"
                onPress={() => {
                  close();
                  goTo(origin);
                }}
                title={`Zu ${installationHost(origin)} wechseln`}
              >
                <Icon name="public" />
              </Button>
            ))}
            <Button
              aria-label="Workspace beitreten …"
              variant="ghost"
              size="icon-lg"
              onPress={() => setJoining(true)}
              title="Workspace beitreten …"
            >
              <Icon name="add" />
            </Button>
          </>
        ) : (
          <>
            {/* In a side bar its trigger says what this is: no heading over the list. */}
            {!row && (
              <p className="px-1.5 py-1 text-xs font-medium text-muted-foreground">Workspaces</p>
            )}
            {/* In a side bar the workspace's settings at its row's end, as an installation's
                „Entfernen“ (the user, 2026-12-16) – no longer in the account's panel there. */}
            <div className="group relative">
              <Button
                variant="ghost"
                size={row ? 'lg' : 'default'}
                aria-current="true"
                onPress={close}
                className={cn(
                  'w-full justify-start font-normal bg-muted',
                  row && 'gap-2.5',
                  row && 'pr-10',
                )}
              >
                <span
                  className={cn(
                    'flex shrink-0 items-center justify-center',
                    row && '-mx-[3px] size-6',
                  )}
                >
                  <WorkspaceMark name={current.name} logoUrl={current.logoUrl} />
                </span>
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="truncate">{current.name}</span>
                  {showHost && (
                    <span className="ml-auto shrink-0 truncate text-xs text-fg-subtle">{host}</span>
                  )}
                </span>
              </Button>
              {row && (
                <Button
                  aria-label="Workspace-Einstellungen"
                  variant="ghost"
                  size="icon-sm"
                  onPress={() => {
                    close();
                    void navigate(routes.workspaceSettings(current.id));
                  }}
                  title="Workspace-Einstellungen"
                  className="text-muted-foreground absolute inset-y-0 right-1 my-auto"
                >
                  <Icon name="settings" />
                </Button>
              )}
            </div>
            <InstallationRows close={close} joining={joining} bar={row === 'foot'} />
          </>
        )
      }
    </HeaderPopover>
  );
}
