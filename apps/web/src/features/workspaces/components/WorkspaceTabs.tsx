import type { Workspace } from '@slider/shared';
import { useAccount } from '@/features/auth';
import { SectionTabs } from '@/shell/layouts/SectionTabs';
import { workspaceGroups } from '../workspace-groups';
import { WorkspaceRows } from './WorkspaceRows';

/** A workspace's settings in the side panel: the rows of their page under tabs to their groups. */
export function WorkspaceTabs({ workspace }: { workspace: Workspace }) {
  const { platform } = useAccount();
  return (
    <SectionTabs sections={workspaceGroups(platform)}>
      <WorkspaceRows workspace={workspace} />
    </SectionTabs>
  );
}
