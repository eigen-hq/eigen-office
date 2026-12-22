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

/** A chat outside the areas: a person, a group, a mail a colleague is on – agents have their own. */
export type Chat = SenderChannel | MailThreadSummary;

/** Those among all one writes with. */
export const withoutAgents = (chats: readonly (Chat | SenderAgent)[]) =>
  chats.filter((chat): chat is Chat => isMailChat(chat) || !('title' in chat));

/** Its name, as the side bar and „Bereiche › Chats“ show it. */
export const chatName = (chat: Chat) => (isMailChat(chat) ? mailGroupName(chat) : chat.name);

/** The conversation itself – not a mail. */
export const conversationOf = (chat: Chat) => (isMailChat(chat) ? null : chat);

/** Where a chat opens – the same from the side bar and from „Bereiche › Chats“. */
export function useChatPath() {
  const sender = useSenderOrNull();
  return (chat: Chat) =>
    !sender ? '' : isMailChat(chat) ? sender.mailThreadPath(chat.id) : sender.pathOf(chat);
}

/** Its sign: the person's face, else a group's. */
export function ChatSign({ chat, className }: { chat: Chat; className?: string }): ReactNode {
  const ui = useCloud();
  // A mail a colleague is on: as a group.
  if (isMailChat(chat)) return <UsersIcon className={className} />;
  if (chat.person)
    return <PersonFace person={chat.person} size="sm" workspaceId={ui.workspace.id} />;
  return <UsersThreeIcon className={cn(className)} />;
}

/**
 * What can be done with a chat – pin it, unread, mute: one menu wherever it is
 * listed (the side bar, „Bereiche › Chats“).
 */
export function useChatActions(chat: Chat, to: string): MenuAction[] {
  const ui = useCloud();
  const pinAction = usePinAction(ui.workspace.id, ui.notify);
  const muteAction = useMuteAction(ui.workspace.id, ui.notify);
  const unreadAction = useUnreadAction(ui.workspace.id, ui.notify);
  const { pathname } = useLocation();
  const conversation = conversationOf(chat);
  return [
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
  ];
}
