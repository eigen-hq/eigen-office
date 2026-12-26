import { useAuthProviders, useCloudOverview, useMe, useMembers } from '@/lib/api';
import { useActiveWorkspace } from '../hooks/useWorkspace';
import { InstallationRows } from './InstallationRows';
import { WorkspaceMark } from './WorkspaceMark';
import { Button } from '@/components/ui/button';
import { MenuPanel } from '@/components/menu-panel';
import { SettingGroup } from '@/components/settings';
import { awaited, usePanelContent } from '@/hooks/use-panel-content';

const load = () => import('./WorkspaceRows').then((module) => module.WorkspaceRows);

/**
 * The workspace one is in, by its logo alone (its name stands in the panel, the user 2026-12-15) –
 * as Slack's top left. It opens the side panel at the right, as the account (the user, 2026-12-22):
 * the workspace with all of its settings, as „Einstellungen“ in theirs, and last the other
 * workspaces one goes to, each another Eigen Office (one installation, one workspace: another one
 * lies at its own address), a click away; „Workspace beitreten …“ takes an address or an invitation link and goes there. No „Neuer Workspace“: a new
 * one is a new installation (the user, 2026-12-15).
 */
export function WorkspacePanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const current = useActiveWorkspace();
  const desktop = useAuthProviders().data?.desktop ?? false;
  const platform = useMe().data?.limits?.platform ?? false;
  // What its rows show, asked for as it opens – only what this person sees.
  const id = current?.id ?? '';
  const asks = open && !!current;
  const asksMembers = asks && !platform;
  const asksFiles = asks && current.role === 'admin';
  const members = useMembers(id, asksMembers);
  const files = useCloudOverview(id, asksFiles);
  const { Content, panel } = usePanelContent(
    open,
    load,
    !(asksMembers && awaited(members)) && !(asksFiles && awaited(files)),
  );
  if (!current) return null;

  const others = desktop ? null : <InstallationRows close={onClose} />;

  return (
    <MenuPanel {...panel} onClose={onClose} title="Workspace">
      {Content && (
        <Content workspace={current}>
          {others && (
            <SettingGroup id="andere" title="Andere Workspaces">
              {others}
            </SettingGroup>
          )}
        </Content>
      )}
    </MenuPanel>
  );
}

/** Its button, at a side bar's foot (`SideBarFoot`); the bar moves it, the panel stays. */
export function WorkspaceButton({ open, onPress }: { open: boolean; onPress: () => void }) {
  const current = useActiveWorkspace();
  // None on the desktop app's own pages: this computer's, no installation.
  const desktop = useAuthProviders().data?.desktop ?? false;
  if (!current || desktop) return null;
  return (
    <Button
      variant={open ? 'default' : 'ghost'}
      size="icon"
      aria-label={`Workspace: ${current.name}`}
      aria-expanded={open}
      onPress={onPress}
    >
      <WorkspaceMark name={current.name} logoUrl={current.logoUrl} />
    </Button>
  );
}
