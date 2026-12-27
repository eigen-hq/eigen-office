import type { ReactNode } from 'react';
import type { Workspace } from '@slider/shared';
import { useAccount } from '@/features/auth';
import { showToast } from '@/lib/toast';
import { SettingView } from '@/components/settings';
import { SettingPanel } from '@/shell/layouts/SettingPanel';
import { AiSection } from './AiSection';
import { CloudUsage } from './CloudUsage';
import { MembersSection } from './MembersSection';
import { WorkspaceHero } from './WorkspaceSections';
import { HardDrivesIcon, SlidersHorizontalIcon, UsersIcon } from '@phosphor-icons/react';

/**
 * All of a workspace's settings in the side panel behind its logo (`WorkspacePanel`), in
 * tabs by what is in them. On eigen-platform the workspace's members are
 * its people and its usage is told there: no members here, the numbers only for admins.
 */
export function WorkspaceRows({
  workspace,
  children,
}: {
  workspace: Workspace;
  /** The panel's own, last: the other workspaces. */
  children?: ReactNode;
}) {
  const { user, platform } = useAccount();
  const members = !platform;
  const usage = !platform || workspace.role === 'admin';
  return (
    <SettingPanel
      label="Workspace durchsuchen"
      views={[
        { id: 'allgemein', title: 'Allgemein', icon: SlidersHorizontalIcon },
        ...(members ? [{ id: 'mitglieder', title: 'Mitglieder', icon: UsersIcon }] : []),
        ...(usage ? [{ id: 'nutzung', title: 'Speicher', icon: HardDrivesIcon }] : []),
      ]}
    >
      <SettingView id="allgemein" title="Allgemein">
        <WorkspaceHero workspace={workspace} onNotify={showToast} />
        <AiSection workspace={workspace} onNotify={showToast} />
        {children}
      </SettingView>
      {members && (
        <SettingView id="mitglieder" title="Mitglieder">
          <MembersSection workspace={workspace} userId={user.id} onNotify={showToast} />
        </SettingView>
      )}
      {usage && (
        <SettingView id="nutzung" title="Speicher">
          <CloudUsage workspace={workspace} />
        </SettingView>
      )}
    </SettingPanel>
  );
}
