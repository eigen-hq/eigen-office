import type { Workspace } from '@slider/shared';
import { useAccount } from '@/features/auth';
import { showToast } from '@/lib/toast';
import { SETTING_GROUPS } from '@/components/setting-rows';
import { workspaceGroups } from '../workspace-groups';
import { AiSection } from './AiSection';
import { CloudUsage } from './CloudUsage';
import { EmojiSection } from './EmojiSection';
import { MembersSection } from './MembersSection';
import { GeneralSection } from './WorkspaceSections';

/**
 * All of a workspace's settings, group by group in rows, in the side panel behind its
 * logo (`WorkspacePanel`).
 */
export function WorkspaceRows({ workspace }: { workspace: Workspace }) {
  const { user, platform } = useAccount();
  const groups = workspaceGroups(platform, workspace.role).map((group) => group.id);
  return (
    <div className={SETTING_GROUPS}>
      <GeneralSection workspace={workspace} onNotify={showToast} />
      {groups.includes('mitglieder') && (
        <MembersSection workspace={workspace} userId={user.id} onNotify={showToast} />
      )}
      <AiSection workspace={workspace} onNotify={showToast} />
      <EmojiSection workspace={workspace} onNotify={showToast} />
      {groups.includes('nutzung') && <CloudUsage workspace={workspace} />}
    </div>
  );
}
