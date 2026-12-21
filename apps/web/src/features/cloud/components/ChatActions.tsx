import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import type { MailThreadSummary, SenderAgent, SenderChannel } from '@slider/shared';
import {
  isMailChat,
  mailGroupName,
  PersonFace,
  pinKindOf,
  useMuteAction,
  usePinAction,
  useSenderOrNull,
  useUnreadAction,
} from '@/features/sender';
import type { MenuAction } from '@/components/action-menu';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { UsersIcon, UsersThreeIcon } from '@phosphor-icons/react';
import { useCloud } from '../hooks/useCloud';
import { AgentAvatar } from './AgentAvatar';
import { useDeleteAgentAction } from './AgentActions';

/** A chat outside the areas: a person, a group, an agent, a mail a colleague is on. */
export type Chat = SenderChannel | SenderAgent | MailThreadSummary;

/** Its name, as the side bar and „Bereiche › Chats“ show it. */
export const chatName = (chat: Chat) =>
  isMailChat(chat) ? mailGroupName(chat) : 'title' in chat ? chat.title : chat.name;

/** The conversation itself – not an agent, not a mail. */
export const conversationOf = (chat: Chat) =>
  !isMailChat(chat) && !('title' in chat) ? chat : null;

/** Where a chat opens – the same from the side bar and from „Bereiche › Chats“. */
export function useChatPath() {
  const sender = useSenderOrNull();
  return (chat: Chat) =>
    !sender
      ? ''
      : isMailChat(chat)
        ? sender.mailThreadPath(chat.id)
        : 'title' in chat
          ? sender.agentPath(chat.id)
          : sender.pathOf(chat);
}

/** Its sign: the person's face, the agent's, else a group's. */
export function ChatSign({ chat, className }: { chat: Chat; className?: string }): ReactNode {
  const ui = useCloud();
  // A mail a colleague is on: as a group.
  if (isMailChat(chat)) return <UsersIcon className={className} />;
  if ('title' in chat) return <AgentAvatar id={chat.id} />;
  if (chat.person)
    return <PersonFace person={chat.person} size="sm" workspaceId={ui.workspace.id} />;
  return <UsersThreeIcon className={cn(className)} />;
}

/**
 * What can be done with a chat – pin it, unread, mute, an agent deleted: one menu wherever it is
 * listed (the side bar, „Bereiche › Chats“). `dialog` goes beside the list's row.
 */
export function useChatActions(chat: Chat, to: string): { actions: MenuAction[]; dialog: ReactNode } {
  const ui = useCloud();
  const pinAction = usePinAction(ui.workspace.id, ui.notify);
  const muteAction = useMuteAction(ui.workspace.id, ui.notify);
  const unreadAction = useUnreadAction(ui.workspace.id, ui.notify);
  const { pathname } = useLocation();
  const remove = useDeleteAgentAction({
    agent: !isMailChat(chat) && 'title' in chat ? chat : null,
    to,
    homePath: routes.cloud(ui.workspace.id),
    workspaceId: ui.workspace.id,
    notify: ui.notify,
  });
  const conversation = conversationOf(chat);
  return {
    actions: [
      pinAction(pinKindOf(chat), chat.id, chat.pinnedAt),
      ...(conversation
        ? [
            unreadAction(
              conversation,
              pathname.startsWith(to) ? routes.cloud(ui.workspace.id) : undefined,
            ),
            muteAction(conversation),
          ]
        : []),
      ...remove.actions,
    ],
    dialog: remove.dialog,
  };
}
