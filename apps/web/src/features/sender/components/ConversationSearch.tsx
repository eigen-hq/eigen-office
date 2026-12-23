import type { SenderAgent, SenderChannel } from '@slider/shared';
import { AgentAvatar, AreaMark } from '@/features/cloud';
import { useSender } from '../hooks/useSender';
import { UserAvatar } from '@/components/user-avatar';
import { ChatCircleIcon, UsersIcon } from '@phosphor-icons/react';

/** A conversation's mark: an agent's face, a person, a group, an area. */
export function ConversationMark({ conversation }: { conversation: SenderChannel | SenderAgent }) {
  const ui = useSender();
  if ('title' in conversation) return <AgentAvatar id={conversation.id} />;
  if (conversation.person) return <UserAvatar author={conversation.person} size="sm" />;
  if (conversation.kind === 'group') return <UsersIcon className="size-4 shrink-0" />;
  if (conversation.kind === 'channel') return <ChatCircleIcon className="size-4 shrink-0" />;
  const area = ui.home?.areas.find((each) => each.id === conversation.areaId);
  return <AreaMark area={area ?? { name: '', id: conversation.areaId ?? undefined }} />;
}
