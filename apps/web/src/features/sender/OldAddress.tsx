import { Navigate, useParams } from 'react-router';
import { CLOUD_CALL_PARAM, routes } from '@/lib/routes';
import { useSenderOrNull } from './hooks/useSender';

/**
 * Sender's addresses from before it was Cloud's pages (`/nachrichten/kanal/:id`, `…/agent/:id`,
 * each with `/anruf/:callId`) – from a notification, the desktop app or a saved link: on to where
 * the chat is now, a channel's call beside it (`?anruf=`). An area's other pages (Startseite,
 * files, to-dos, agents): on to its chat, the only one in Sender.
 */
export function Component() {
  const { channelId, agentId, areaId, '*': rest = '' } = useParams();
  const ui = useSenderOrNull();
  const callId = /^anruf\/([^/]+)/.exec(rest)?.[1];
  if (!ui) return null;
  const workspaceId = ui.workspace.id;
  if (areaId) return <Navigate to={routes.cloudAreaChat(workspaceId, areaId)} replace />;
  if (agentId) {
    return (
      <Navigate
        to={
          callId
            ? routes.cloudAgentCall(workspaceId, agentId, callId)
            : routes.cloudAgent(workspaceId, agentId)
        }
        replace
      />
    );
  }
  if (!ui.home) return null;
  const channel = channelId ? ui.channel(channelId) : undefined;
  if (!channelId) return <Navigate to={routes.cloud(workspaceId)} replace />;
  // Not in the side bar yet (a push for a group one was just added to): the chat by its id.
  const to = channel ? ui.pathOf(channel) : routes.cloudChat(workspaceId, channelId);
  const call = callId ? `${to.includes('?') ? '&' : '?'}${CLOUD_CALL_PARAM}=${callId}` : '';
  return <Navigate to={to + call} replace />;
}
