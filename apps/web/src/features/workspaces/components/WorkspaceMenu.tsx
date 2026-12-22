import { useState } from 'react';
import { useLocation } from 'react-router';
import { useAuthProviders, useCloudOverview, useMe, useMembers, useWorkspaceAi } from '@/lib/api';
import { routes } from '@/lib/routes';
import { installationHost } from '../hooks/useInstallations';
import { useActiveWorkspace } from '../hooks/useWorkspace';
import { InstallationRows } from './InstallationRows';
import { WorkspaceMark } from './WorkspaceMark';
import { Button } from '@/components/ui/button';
import { MenuPanel } from '@/components/menu-panel';
import { DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { awaited, usePanelContent } from '@/hooks/use-panel-content';
import { CaretDownIcon } from '@phosphor-icons/react';

const load = () => import('./WorkspaceTabs').then((module) => module.WorkspaceTabs);

/**
 * The workspace one is in, by its logo alone (its name stands in the panel, the user 2026-12-15) –
 * as Slack's top left. It opens the side panel at the right, as the account (the user, 2026-12-22):
 * the workspace with all of its settings, as „Einstellungen“ in theirs, and at its foot the other
 * workspaces one goes to, each another Eigen Office (one installation, one workspace: another one
 * lies at its own address), a click away; „Workspace beitreten …“ takes an address or an invitation link and goes there. No „Neuer Workspace“: a new
 * one is a new installation (the user, 2026-12-15).
 */
export function WorkspaceMenu() {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex">
      <WorkspaceButton open={open} onPress={() => setOpen(!open)} />
      <WorkspacePanel open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

/** The workspace the menu is for – none on the desktop app's own pages: this computer's, no installation. */
function useMenuWorkspace() {
  const { data: me } = useMe();
  const current = useActiveWorkspace();
  const desktop = useAuthProviders().data?.desktop ?? false;
  return me?.user && !desktop ? current : null;
}

/** Its button; apart from its panel where the bar moves it and the panel stays (`SideBarFoot`). */
export function WorkspaceButton({
  row = null,
  open,
  onPress,
}: {
  /** At a side bar's foot (Cloud, Sender – no header): the mark alone, a row's size. */
  row?: 'foot' | null;
  open: boolean;
  onPress: () => void;
}) {
  const current = useMenuWorkspace();
  if (!current) return null;
  return (
    <Button
      variant={row && open ? 'default' : 'ghost'}
      size={row ? 'icon' : 'lg'}
      aria-label={`Workspace: ${current.name}`}
      aria-expanded={open}
      onPress={onPress}
    >
      <WorkspaceMark name={current.name} logoUrl={current.logoUrl} />
      {!row && <CaretDownIcon data-icon="inline-end" />}
    </Button>
  );
}

export function WorkspacePanel({
  row = null,
  open,
  onClose,
}: {
  row?: 'foot' | null;
  open: boolean;
  onClose: () => void;
}) {
  const { pathname } = useLocation();
  const current = useMenuWorkspace();
  const platform = useMe().data?.limits?.platform ?? false;
  // What its rows show, asked for as it opens – only what this person sees.
  const id = current?.id ?? '';
  const asks = open && !!current && !current.blocked;
  const asksMembers = asks && !platform;
  const asksFiles = asks && current.role === 'admin';
  const ai = useWorkspaceAi(id, asks);
  const members = useMembers(id, asksMembers);
  const files = useCloudOverview(id, asksFiles);
  const { Content, panel } = usePanelContent(
    open,
    load,
    !(asks && awaited(ai)) && !(asksMembers && awaited(members)) && !(asksFiles && awaited(files)),
  );
  if (!current) return null;
  // Cloud and Sender name the workspace alone – in their side bar and in their header on a phone
  // or tablet (the user, 2026-12-16: „Adresse weg“). The pages between them (Konto,
  // Einstellungen) keep it.
  const showHost =
    !row &&
    !pathname.startsWith(routes.cloudApp(current.id)) &&
    !pathname.startsWith(routes.messages(current.id));

  return (
    <MenuPanel
      {...panel}
      onClose={onClose}
      mark={<WorkspaceMark name={current.name} logoUrl={current.logoUrl} />}
      title={current.name}
      description={showHost ? installationHost(window.location.origin) : 'Workspace'}
    >
      {/* Blocked by the instance's admin: nothing of it to see, only the ways to others. */}
      {Content && !current.blocked && <Content workspace={current} />}
      <div className="flex shrink-0 flex-col gap-1 px-2 pb-2">
        {!current.blocked && <DropdownMenuSeparator />}
        <InstallationRows close={onClose} />
      </div>
    </MenuPanel>
  );
}
