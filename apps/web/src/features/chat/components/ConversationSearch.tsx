import type { ChatAgent, ChatChannel } from '@slider/shared';
import { AgentAvatar, AreaMark } from '@/features/cloud';
import { useChat } from '../hooks/useChat';
import { UserAvatar } from '@/components/user-avatar';
import { ChatCircleIcon, UsersIcon } from '@phosphor-icons/react';

/** A conversation's mark: an agent's face, a person, a group, an area. */
export function ConversationMark({ conversation }: { conversation: ChatChannel | ChatAgent }) {
  const ui = useChat();
  if ('title' in conversation) return <AgentAvatar id={conversation.id} />;
  if (conversation.person) return <UserAvatar author={conversation.person} size="sm" />;
  if (conversation.kind === 'group') return <UsersIcon className="size-4 shrink-0" />;
  if (conversation.kind === 'channel') return <ChatCircleIcon className="size-4 shrink-0" />;
  const area = ui.home?.areas.find((each) => each.id === conversation.areaId);
  return <AreaMark area={area ?? { name: '', id: conversation.areaId ?? undefined }} />;
}
