import { useLocation } from 'react-router';
import { useAuthProviders, useCloudOverview, useMe, useMembers, useWorkspaceAi } from '@/lib/api';
import { routes } from '@/lib/routes';
import { useSettingsPanel } from '@/lib/settings-panel';
import { installationHost } from '../hooks/useInstallations';
import { useActiveWorkspace } from '../hooks/useWorkspace';
import { InstallationRows } from './InstallationRows';
import { WorkspaceMark } from './WorkspaceMark';
import { Button } from '@/components/ui/button';
import { MenuPanel } from '@/components/menu-panel';
import { SettingGroup } from '@/components/settings';
import { awaited, usePanelContent } from '@/hooks/use-panel-content';
import { CaretDownIcon } from '@phosphor-icons/react';

const load = () => import('./WorkspaceRows').then((module) => module.WorkspaceRows);

/**
 * The workspace one is in, by its logo alone (its name stands in the panel, the user 2026-12-15) –
 * as Slack's top left. It opens the side panel at the right, as the account (the user, 2026-12-22):
 * the workspace with all of its settings, as „Einstellungen“ in theirs, and last the other
 * workspaces one goes to, each another Eigen Office (one installation, one workspace: another one
 * lies at its own address), a click away; „Workspace beitreten …“ takes an address or an invitation link and goes there. No „Neuer Workspace“: a new
 * one is a new installation (the user, 2026-12-15).
 */
export function WorkspaceMenu() {
  const { button, panel } = useSettingsPanel('workspace');
  return (
    <div className="flex">
      <WorkspaceButton {...button} />
      <WorkspacePanel {...panel} />
    </div>
  );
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
  const current = useActiveWorkspace();
  // None on the desktop app's own pages: this computer's, no installation. Its panel opens there
  // from where one adds an emoji.
  const desktop = useAuthProviders().data?.desktop ?? false;
  if (!current || desktop) return null;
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
  const current = useActiveWorkspace();
  const desktop = useAuthProviders().data?.desktop ?? false;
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
  // or tablet (the user, 2026-12-16: „Adresse weg“). A blocked one's page
  // keeps it.
  const showHost =
    !row &&
    !pathname.startsWith(routes.cloudApp(current.id)) &&
    !pathname.startsWith(routes.messages(current.id));

  const others = desktop ? null : <InstallationRows close={onClose} />;

  return (
    <MenuPanel
      {...panel}
      onClose={onClose}
      // Blocked by the instance's admin: nothing of it to see, only its name and the ways to others.
      mark={current.blocked && <WorkspaceMark name={current.name} logoUrl={current.logoUrl} />}
      title={current.blocked ? current.name : 'Workspace'}
    >
      {current.blocked ? (
        <div className="flex flex-col gap-1 px-2 pb-2">{others}</div>
      ) : (
        Content && (
          <Content
            workspace={current}
            host={showHost ? installationHost(window.location.origin) : null}
          >
            {others && (
              <SettingGroup id="andere" title="Andere Workspaces">
                {others}
              </SettingGroup>
            )}
          </Content>
        )
      )}
    </MenuPanel>
  );
}
