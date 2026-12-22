import type { Workspace } from '@slider/shared';
import { useAccount } from '@/features/auth';
import { SettingTabs } from '@/shell/layouts/SettingTabs';
import { workspaceGroups } from '../workspace-groups';
import { WorkspaceRows } from './WorkspaceRows';

/** A workspace's settings in the side panel: its rows under tabs to their groups, searched in its head. */
export function WorkspaceTabs({ workspace }: { workspace: Workspace }) {
  const { platform } = useAccount();
  return (
    <SettingTabs label="Workspace durchsuchen" sections={workspaceGroups(platform, workspace.role)}>
      <WorkspaceRows workspace={workspace} />
    </SettingTabs>
  );
}
