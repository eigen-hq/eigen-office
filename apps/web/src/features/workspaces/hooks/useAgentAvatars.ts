import { useCallback } from 'react';
import { DEFAULT_AGENT_AVATARS } from '@slider/shared';
import { generatedAgentAvatar } from '@slider/shared/avatars';
import { useMe } from '@/lib/api';
import { useOwnPictures } from '@/lib/people-pictures';
import { useActiveWorkspace } from './useWorkspace';

/**
 * Draws agents: the picture their owner gave them, else as their workspace has them look
 * (`Workspace.agentAvatars`) – `workspaceId`'s, or the active one's. The one way an agent's
 * picture is made – `AgentAvatar`, calls, menus.
 */
export function useAgentAvatars(workspaceId?: string): (agentId: string) => string {
  const { data: me } = useMe();
  const active = useActiveWorkspace();
  const workspace = workspaceId
    ? me?.workspaces?.find((candidate) => candidate.id === workspaceId)
    : active;
  const style = workspace?.agentAvatars ?? DEFAULT_AGENT_AVATARS;
  const own = useOwnPictures();
  return useCallback(
    (agentId: string) => own[agentId] ?? generatedAgentAvatar(agentId, style),
    [own, style],
  );
}
