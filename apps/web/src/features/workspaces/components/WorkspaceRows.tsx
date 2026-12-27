import type { ReactNode } from 'react';
import type { Workspace } from '@slider/shared';
import { useAccount } from '@/features/auth';
import { showToast } from '@/lib/toast';
import { AiSection } from './AiSection';
import { CloudUsage } from './CloudUsage';
import { MembersSection } from './MembersSection';
import { WorkspaceHero } from './WorkspaceSections';

/**
 * All of a workspace's settings under each other, one tab of „Einstellungen“ (`useWorkspaceTab`;
 * the user, 2026-12-27). On eigen-platform the workspace's members are
 * its people and its usage is told there: no members here, the numbers only for admins.
 */
export function WorkspaceRows({
  workspace,
  children,
}: {
  workspace: Workspace;
  /** Last: the other workspaces. */
  children?: ReactNode;
}) {
  const { user, platform } = useAccount();
  return (
    <>
      <WorkspaceHero workspace={workspace} onNotify={showToast} />
      <AiSection workspace={workspace} onNotify={showToast} />
      {!platform && <MembersSection workspace={workspace} userId={user.id} onNotify={showToast} />}
      {(!platform || workspace.role === 'admin') && <CloudUsage workspace={workspace} />}
      {children}
    </>
  );
}
