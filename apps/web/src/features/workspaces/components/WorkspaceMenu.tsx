import { PopoverHeader, PopoverTitle } from '@/components/ui/popover';
import { useLocation, useNavigate } from 'react-router';
import { useAuthProviders, useMe } from '@/lib/api';
import { routes } from '@/lib/routes';
import { installationHost, useInstallations } from '../hooks/useInstallations';
import { useActiveWorkspace } from '../hooks/useWorkspace';
import { HeaderPopover } from './HeaderPopover';
import { InstallationRows } from './InstallationRows';
import { WorkspaceMark } from './WorkspaceMark';
import { Button } from '@/components/ui/button';
import { SidebarMenuAction, SidebarMenuButton } from '@/components/ui/sidebar';
import { SIDEBAR_MARK } from '@/shell/SideBar';
import { ChevronDownIcon, SettingsIcon } from 'lucide-react';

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
   * `foot`: the open bar's – the menu over the foot; `left`: the folded bar's – the menu beside
   * it, its bottom level with the mark.
   */
  footAlign?: 'left' | 'right';
} = {}) {
  const { data: me } = useMe();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { others, goTo } = useInstallations();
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
      // At the foot's end (`SideBarFoot`): over it; folded, beside it.
      {...(row === 'foot' && { side: footAlign === 'left' ? 'right' : 'top', align: 'right' })}
      triggerSize={row ? 'icon' : 'lg'}
      trigger={() => (
        <>
          <WorkspaceMark name={current.name} logoUrl={current.logoUrl} {...(row && { size: 24 })} />
          {!row && <ChevronDownIcon data-icon="inline-end" />}
        </>
      )}
    >
      {(close) => (
        <>
          {/* In a side bar its trigger says what this is: no heading over the list. */}
          {!row && (
            <PopoverHeader>
              <PopoverTitle>Workspaces</PopoverTitle>
            </PopoverHeader>
          )}
          {/* In a side bar the workspace's settings at its row's end, as an installation's
                „Entfernen“ (the user, 2026-12-16) – no longer in the account's panel there. */}
          {row ? (
            // A row of the bar, its action at the end (shadcn's menu item).
            <div className="group/menu-item relative">
              <SidebarMenuButton isActive aria-current="true" onPress={close}>
                <WorkspaceMark name={current.name} logoUrl={current.logoUrl} size={SIDEBAR_MARK} />
                <span>{current.name}</span>
              </SidebarMenuButton>
              <SidebarMenuAction
                aria-label="Workspace-Einstellungen"
                onPress={() => {
                  close();
                  void navigate(routes.workspaceSettings(current.id));
                }}
                title="Workspace-Einstellungen"
              >
                <SettingsIcon />
              </SidebarMenuAction>
            </div>
          ) : (
            <Button
              variant="secondary"
              aria-current="true"
              onPress={close}
              className="w-full justify-start"
            >
              <WorkspaceMark name={current.name} logoUrl={current.logoUrl} />
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <span className="truncate">{current.name}</span>
                {showHost && (
                  <span className="ml-auto shrink-0 truncate text-xs text-muted-foreground">
                    {host}
                  </span>
                )}
              </span>
            </Button>
          )}
          <InstallationRows close={close} bar={row === 'foot'} />
        </>
      )}
    </HeaderPopover>
  );
}
