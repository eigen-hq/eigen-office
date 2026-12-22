import type { Workspace } from '@slider/shared';
import { useAccount } from '@/features/auth';
import { showToast } from '@/lib/toast';
import { SETTING_GROUPS } from '@/components/setting-rows';
import { AgentAvatarsSection } from './AgentAvatarsSection';
import { AiSection } from './AiSection';
import { CloudUsage } from './CloudUsage';
import { EmojiSection } from './EmojiSection';
import { MembersSection } from './MembersSection';
import { UsageSection } from './UsageSection';
import { GeneralSection } from './WorkspaceSections';

/**
 * All of a workspace's settings, group by group in rows: on their own page
 * (`/w/:workspaceId/einstellungen`) and in the side panel behind its logo (`WorkspacePanel`).
 */
export function WorkspaceRows({ workspace }: { workspace: Workspace }) {
  // Usage and members: not on eigen-platform (`workspaceGroups`).
  const { user, platform } = useAccount();
  return (
    <div className={SETTING_GROUPS}>
      {!platform && <UsageSection workspace={workspace} />}
      <GeneralSection key={workspace.id} workspace={workspace} onNotify={showToast} />
      <CloudUsage workspaceId={workspace.id} admin={workspace.role === 'admin'} />
      <AgentAvatarsSection workspace={workspace} onNotify={showToast} />
      <AiSection workspace={workspace} onNotify={showToast} />
      <EmojiSection workspace={workspace} onNotify={showToast} />
      {!platform && <MembersSection workspace={workspace} userId={user.id} onNotify={showToast} />}
    </div>
  );
}
