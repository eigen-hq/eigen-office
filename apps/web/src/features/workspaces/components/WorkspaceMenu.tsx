import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useAuthProviders, useMe } from '@/lib/api';
import { routes } from '@/lib/routes';
import { installationHost } from '../hooks/useInstallations';
import { useActiveWorkspace } from '../hooks/useWorkspace';
import { InstallationRows } from './InstallationRows';
import { WorkspaceMark } from './WorkspaceMark';
import { Button } from '@/components/ui/button';
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { SidebarMenuButton } from '@/components/ui/sidebar';
import { CaretDownIcon, GearSixIcon } from '@phosphor-icons/react';

/**
 * The workspace one is in, by its logo alone (its name stands in the panel, the user 2026-12-15) –
 * as Slack's top left. It opens the side panel at the right, as the account (the user, 2026-12-22):
 * the workspace, its settings, and the other workspaces one goes to, each another Eigen Office (one
 * installation, one workspace: another one lies at its own address), a click away; „Workspace
 * beitreten …“ takes an address or an invitation link and goes there. No „Neuer Workspace“: a new
 * one is a new installation (the user, 2026-12-15).
 */
export function WorkspaceMenu({
  row = null,
}: {
  /** At a side bar's foot (Cloud, Sender – no header): the mark alone, a row's size. */
  row?: 'foot' | null;
} = {}) {
  const { data: me } = useMe();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const current = useActiveWorkspace();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  // The desktop app's own pages are this computer's, no installation.
  const desktop = useAuthProviders().data?.desktop ?? false;
  if (!me?.user || !current || desktop) return null;
  // Cloud and Sender name the workspace alone – in their side bar and in their header on a phone
  // or tablet (the user, 2026-12-16: „Adresse weg“). The pages between them (Konto,
  // Einstellungen) keep it.
  const showHost =
    !row &&
    !pathname.startsWith(routes.cloudApp(current.id)) &&
    !pathname.startsWith(routes.messages(current.id));

  return (
    <div className="flex">
      <Button
        variant="ghost"
        size={row ? 'icon' : 'lg'}
        aria-label={`Workspace: ${current.name}`}
        aria-expanded={open}
        onPress={() => setOpen(true)}
      >
        <WorkspaceMark name={current.name} logoUrl={current.logoUrl} />
        {!row && <CaretDownIcon data-icon="inline-end" />}
      </Button>
      <Sheet isOpen={open} onOpenChange={setOpen}>
        <SheetHeader>
          <div className="flex items-center gap-3">
            <WorkspaceMark name={current.name} logoUrl={current.logoUrl} />
            <div className="flex min-w-0 flex-1 flex-col">
              <SheetTitle className="truncate">{current.name}</SheetTitle>
              <SheetDescription className="truncate">
                {showHost ? installationHost(window.location.origin) : 'Workspace'}
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overscroll-contain p-2">
          <SidebarMenuButton
            onPress={() => {
              close();
              void navigate(routes.workspaceSettings(current.id));
            }}
          >
            <GearSixIcon />
            <span>Workspace-Einstellungen</span>
          </SidebarMenuButton>
          <InstallationRows close={close} />
        </div>
      </Sheet>
    </div>
  );
}
