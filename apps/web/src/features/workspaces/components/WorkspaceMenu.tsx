import { useAuthProviders, useCloudOverview, useMe, useMembers } from '@/lib/api';
import { useActiveWorkspace } from '../hooks/useWorkspace';
import { InstallationRows } from './InstallationRows';
import { WorkspaceMark } from './WorkspaceMark';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import { SettingGroup } from '@/components/settings';
import { awaited, usePanelContent } from '@/hooks/use-panel-content';
import { t } from '@/lib/i18n';

const load = () => import('./WorkspaceRows').then((module) => module.WorkspaceRows);

/**
 * The workspace one is in, as one tab of „Einstellungen“ (`PreferencesPanel`; the user, 2026-12-27;
 * before: a side panel of its own): all of its settings, and last the other
 * workspaces one goes to, each another Eigen Office (one installation, one workspace: another one
 * lies at its own address), a click away; „Workspace beitreten …“ takes an address or an invitation link and goes there. No „Neuer Workspace“: a new
 * one is a new installation (the user, 2026-12-15).
 * `rows`: `null` till its code is there – none on the desktop app's own pages: this computer's, no
 * installation. `ready`: what they show is there too.
 */
export function useWorkspaceTab(open: boolean, onClose: () => void) {
  const current = useActiveWorkspace();
  const desktop = useAuthProviders().data?.desktop ?? false;
  const platform = useMe().data?.limits?.platform ?? false;
  const there = !!current && !desktop;
  // What its rows show, asked for as it opens – only what this person sees.
  const id = current?.id ?? '';
  const asksMembers = open && there && !platform;
  const asksFiles = open && there && current.role === 'admin';
  const members = useMembers(id, asksMembers);
  const files = useCloudOverview(id, asksFiles);
  const { Content, panel } = usePanelContent(
    open,
    load,
    !(asksMembers && awaited(members)) && !(asksFiles && awaited(files)),
  );
  const rows =
    there && Content ? (
      <Content workspace={current}>
        <SettingGroup id="andere" title={t('Andere Workspaces')}>
          <InstallationRows close={onClose} />
        </SettingGroup>
      </Content>
    ) : null;
  return { there, rows, ready: panel.open };
}

/**
 * Its logo alone at a side bar's foot (`SideBarFoot`; its name stands in the settings, the user
 * 2026-12-15) – as Slack's top left: one sees which one is open, and it leads to its tab there.
 */
export function WorkspaceButton({
  open,
  onPress,
  tip = false,
}: {
  open: boolean;
  onPress: () => void;
  /** Its name beside it under the pointer: the bar folded to its icons. */
  tip?: boolean;
}) {
  const current = useActiveWorkspace();
  // None on the desktop app's own pages: this computer's, no installation.
  const desktop = useAuthProviders().data?.desktop ?? false;
  if (!current || desktop) return null;
  return (
    <TooltipTrigger isDisabled={!tip}>
      <Button
        variant={open ? 'default' : 'ghost'}
        size="icon"
        aria-label={t('Workspace: {{name}}', { name: current.name })}
        aria-expanded={open}
        onPress={onPress}
      >
        <WorkspaceMark name={current.name} logoUrl={current.logoUrl} />
      </Button>
      <Tooltip placement="right">{current.name}</Tooltip>
    </TooltipTrigger>
  );
}
