import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import type { MailThreadSummary, ChatAgent, ChatChannel } from '@slider/shared';
import {
  GroupMark,
  isMailChat,
  mailGroupName,
  PersonFace,
  pinKindOf,
  useMuteAction,
  usePinAction,
  useChatOrNull,
  useUnreadAction,
} from '@/features/chat';
import type { MenuAction } from '@/components/action-menu';
import { twoRowsClass } from '@/lib/page-row';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { UsersIcon, UsersThreeIcon } from '@phosphor-icons/react';
import { useCloud } from '../hooks/useCloud';

/** A chat outside the areas: a person, a group, a mail a colleague is on – agents have their own. */
export type Chat = ChatChannel | MailThreadSummary;

/** Those among all one writes with. */
export const withoutAgents = (chats: readonly (Chat | ChatAgent)[]) =>
  chats.filter((chat): chat is Chat => isMailChat(chat) || !('title' in chat));

/** Its name, as the side bar and „Team“ show it. */
export const chatName = (chat: Chat) => (isMailChat(chat) ? mailGroupName(chat) : chat.name);

/** The conversation itself – not a mail. */
export const conversationOf = (chat: Chat) => (isMailChat(chat) ? null : chat);

/**
 * A chat's row in „Team“: two rows of the grid, as a mail's on a phone (the user, 2026-12-23) – in
 * the first its sign, its name and what stands at the end, in the second, from the row's very left,
 * its last message (`ChatLines`).
 */
export const chatRowClass = `flex ${twoRowsClass} shrink-0 cursor-pointer items-start`;

/**
 * A chat's sign and name, under them its last message (the user, 2026-12-23) – one's own after „Du“, in a
 * group and from an agent after who wrote it. Nothing written yet: its topic or its people.
 */
export function ChatLines({
  chat,
  open,
  children,
}: {
  chat: ChatChannel;
  open?: boolean;
  /** At the first row's end: its count, when it was written in, its menu. */
  children?: ReactNode;
}): ReactNode {
  const ui = useCloud();
  const me = ui.userId;
  const { last } = chat;
  const mine = Boolean(last?.userId) && last?.userId === me;
  const toOneself = mine && chat.person?.id === me;
  const who = toOneself
    ? null
    : mine
      ? 'Du'
      : last && (chat.kind !== 'direct' || !last.userId)
        ? last.userId
          ? last.name?.split(' ')[0]
          : last.name
        : null;
  const under = last
    ? `${who ? `${who}: ` : ''}${last.text}`
    : chat.topic ||
      (chat.kind === 'group' ? chat.members.map((member) => member.name).join(', ') : '');
  return (
    // Two of the grid's rows as one (the user, 2026-12-23: as Slack's): the picture as high as its two
    // first lines, close together. At the top, the name in the middle of the grid's first row, level
    // with the side bar's; the message takes a second line in the room under them (the user,
    // 2026-12-24). Its own height, not the row's: folding, the row only uncovers it.
    <span className="flex min-w-0 flex-1 items-start gap-3 pt-1.5 pointer-coarse:pt-2">
      {chat.person ? (
        <PersonFace person={chat.person} size="lg" workspaceId={ui.workspace.id} />
      ) : (
        <GroupMark size="lg" />
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex h-5 items-center gap-3">
          {/* As a mail's sender (the user, 2026-12-23). */}
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{chatName(chat)}</span>
          {children}
        </span>
        {under && (
          // On the open row's ground (`openRowClass`) its light words, as an open mail's.
          <span
            className={cn(
              'line-clamp-2 text-sm wrap-anywhere',
              open ? 'text-primary-foreground' : 'text-muted-foreground',
            )}
          >
            {under}
          </span>
        )}
      </span>
    </span>
  );
}

/** Where a chat opens – the same from the side bar and from „Team“. */
export function useChatPath() {
  const chatUi = useChatOrNull();
  return (chat: Chat) =>
    !chatUi ? '' : isMailChat(chat) ? chatUi.mailThreadPath(chat.id) : chatUi.pathOf(chat);
}

/** Its sign in the side bar: the person's face, else a group's icon. */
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
 * listed (the side bar, „Team“).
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
