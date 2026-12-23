import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import type { MailThreadSummary, SenderAgent, SenderChannel } from '@slider/shared';
import {
  GroupMark,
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
import type { AvatarSize } from '@/components/user-avatar';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { UsersIcon, UsersThreeIcon } from '@phosphor-icons/react';
import { useCloud } from '../hooks/useCloud';

/** A chat outside the areas: a person, a group, a mail a colleague is on – agents have their own. */
export type Chat = SenderChannel | MailThreadSummary;

/** Those among all one writes with. */
export const withoutAgents = (chats: readonly (Chat | SenderAgent)[]) =>
  chats.filter((chat): chat is Chat => isMailChat(chat) || !('title' in chat));

/** Its name, as the side bar and „Team“ show it. */
export const chatName = (chat: Chat) => (isMailChat(chat) ? mailGroupName(chat) : chat.name);

/** The conversation itself – not a mail. */
export const conversationOf = (chat: Chat) => (isMailChat(chat) ? null : chat);

/**
 * A chat's row in „Team“: two rows of the grid (the user, 2026-12-23) – in the first its sign, its
 * name and what stands at the end, in the second its last message (`ChatLines`).
 */
export const chatRowClass = 'flex h-17 shrink-0 cursor-pointer items-start gap-3';
/**
 * Where its sign stands: over both rows (the user, 2026-12-23), 4px from the row's edges all round –
 * 60px, larger than shadcn's largest avatar, only here.
 */
export const chatMarkClass =
  'flex h-17 w-15 shrink-0 items-center justify-center *:data-[slot=avatar]:size-15!';

/**
 * A chat's name and under it its last message (the user, 2026-12-23) – one's own after „Du“, in a
 * group and from an agent after who wrote it. Nothing written yet: its topic or its people.
 */
export function ChatLines({
  chat,
  open,
  children,
}: {
  chat: SenderChannel;
  open?: boolean;
  /** At the first row's end: its count, when it was written in, its menu. */
  children?: ReactNode;
}): ReactNode {
  const me = useCloud().userId;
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
    <span className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="flex h-8 items-center gap-3">
        {/* As a mail's sender (the user, 2026-12-23). */}
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{chatName(chat)}</span>
        {children}
      </span>
      {under && (
        // On the open row's ground (`openRowClass`) its light words, as an open mail's.
        <span
          className={cn(
            'truncate text-sm leading-8',
            open ? 'text-primary-foreground' : 'text-muted-foreground',
          )}
        >
          {under}
        </span>
      )}
    </span>
  );
}

/** Where a chat opens – the same from the side bar and from „Team“. */
export function useChatPath() {
  const sender = useSenderOrNull();
  return (chat: Chat) =>
    !sender ? '' : isMailChat(chat) ? sender.mailThreadPath(chat.id) : sender.pathOf(chat);
}

/** Its sign: the person's face, else a group's. */
export function ChatSign({
  chat,
  size = 'sm',
  className,
}: {
  chat: Chat;
  size?: AvatarSize;
  className?: string;
}): ReactNode {
  const ui = useCloud();
  // A mail a colleague is on: as a group.
  if (isMailChat(chat)) return <UsersIcon className={className} />;
  if (chat.person)
    return <PersonFace person={chat.person} size={size} workspaceId={ui.workspace.id} />;
  // Larger than an icon's place: a group's square, as over its chat.
  if (size !== 'sm') return <GroupMark size={size} />;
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
