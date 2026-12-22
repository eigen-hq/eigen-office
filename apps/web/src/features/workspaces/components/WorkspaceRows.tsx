import type { ReactNode } from 'react';
import type { Workspace } from '@slider/shared';
import { useAccount } from '@/features/auth';
import { showToast } from '@/lib/toast';
import { SettingView } from '@/components/settings';
import { SettingPanel } from '@/shell/layouts/SettingPanel';
import { AiSection } from './AiSection';
import { CloudUsage } from './CloudUsage';
import { EmojiSection } from './EmojiSection';
import { MembersSection } from './MembersSection';
import { WorkspaceHero } from './WorkspaceSections';

/**
 * All of a workspace's settings in the side panel behind its logo (`WorkspacePanel`). Members and
 * emoji are lists without an end: views of their own. On eigen-platform the workspace's members are
 * its people and its usage is told there: no members here, the numbers only for admins.
 */
export function WorkspaceRows({
  workspace,
  host,
  children,
}: {
  workspace: Workspace;
  host: string | null;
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
        { id: 'allgemein', title: 'Allgemein' },
        ...(members ? [{ id: 'mitglieder', title: 'Mitglieder' }] : []),
        { id: 'emoji', title: 'Emoji' },
        ...(usage ? [{ id: 'nutzung', title: 'Speicher' }] : []),
      ]}
    >
      <SettingView id="allgemein">
        <WorkspaceHero workspace={workspace} host={host} onNotify={showToast} />
        <AiSection workspace={workspace} onNotify={showToast} />
        {children}
      </SettingView>
      {members && (
        <SettingView id="mitglieder">
          <MembersSection workspace={workspace} userId={user.id} onNotify={showToast} />
        </SettingView>
      )}
      <SettingView id="emoji">
        <EmojiSection workspace={workspace} onNotify={showToast} />
      </SettingView>
      {usage && (
        <SettingView id="nutzung">
          <CloudUsage workspace={workspace} />
        </SettingView>
      )}
    </SettingPanel>
  );
}
