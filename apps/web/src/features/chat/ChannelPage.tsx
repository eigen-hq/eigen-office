import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  CONVERSATION_AGENT_TAG,
  callableHere,
  MAX_CHAT_NAME,
  MAX_CHAT_TOPIC,
  type Attachment,
  type CloudAgentSummary,
  type ChatChannel,
  type ChatChannelAgent,
  type ChatMessage,
  type ChatScheduled,
} from '@slider/shared';
import {
  isPending,
  messagesOf,
  newPendingId,
  tellTypingInChat,
  useDeleteChatChannel,
  useDeleteChatMessage,
  useEditChatMessage,
  useLeaveChatGroup,
  useDiscardFailedSend,
  useFailedSends,
  usePinChatMessage,
  usePostChatMessage,
  useReactChatMessage,
  useReadChatChannel,
  useChatMessages,
  useCloudAgents,
  useRemoveChatAgent,
  useUpdateChatChannel,
  useDeleteChatScheduled,
  useScheduleChatMessage,
  useSendChatScheduledNow,
  useSeenChatThread,
  useChatScheduled,
} from '@/lib/api';
import { draftOf, setDraft, useDraftText } from '@/lib/drafts';
import { InHead } from '@/lib/head-row';
import { useMediaQuery } from '@/hooks/use-media-query';
import { PHONE_QUERY } from '@/lib/path-end';
import { hereQuote, useCallHere } from '@/lib/call-here';
import { CallButtons } from '@/features/calls';
import { AgentAvatar, AreaMark } from '@/features/cloud';
import { Avatar, AvatarFallback, AvatarGroup } from '@/components/ui/avatar';
import { canCreateDecks, PageTools, ViewSearch } from '@/features/workspaces';
import { cn } from '@/lib/utils';
import { AddPeople } from './components/AddPeople';
import { Composer, type TagAgent } from './components/Composer';
import { FileDropHint, useAttachments, useFileDrop } from '@/features/attachments';
import { ForwardDialog } from './components/ForwardDialog';
import { MessageList } from './components/MessageList';
import { NewThreadLines, PinnedLines } from './components/PinnedLines';
import { useShownThread } from './hooks/useShownThread';
import { ReplyQuote } from './components/ReplyQuote';
import { ScheduledLines } from './components/ScheduledLine';
import { PersonFace } from './components/PersonFace';
import { quoteOf } from './lib/quote';
import { readByLine } from './lib/read-by';
import { ChatFiles } from './components/ChatFiles';
import { ProfileButton } from './components/ProfilePanel';
import { ChatTitle, useChatView } from './components/ChatTitle';
import { TypingLine } from './components/TypingLine';
import { useMuteAction } from './hooks/useMuteAction';
import { useUnreadAction } from './hooks/useUnreadAction';
import { useChat } from './hooks/useChat';
import { PAGE_HEADER } from './lib/title';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { TabsEnd } from '@/components/tabs-end';
import { ActionMenu, type MenuAction } from '@/components/action-menu';
import { AvatarStack } from '@/components/user-avatar';
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription } from '@/components/ui/empty';
import {
  ArrowUUpLeftIcon,
  ChatCircleIcon,
  NotePencilIcon,
  SignOutIcon,
  TextAlignLeftIcon,
  TrashIcon,
  UsersIcon,
  UsersThreeIcon,
  XIcon,
} from '@phosphor-icons/react';
import type { AvatarSize } from '@/components/user-avatar';
import { SQUARE_AVATAR } from '@/lib/avatar-shape';

/** A field in the header in place of the name: Enter keeps it, Esc leaves it. */
function InlineField({
  label,
  value,
  max,
  onDone,
  className,
}: {
  label: string;
  value: string;
  max: number;
  onDone: (value: string | null) => void;
  className?: string;
}) {
  const [text, setText] = useState(value);
  return (
    <Input
      aria-label={label}
      autoFocus
      value={text}
      maxLength={max}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => onDone(text.trim() === value ? null : text)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Enter') {
          event.preventDefault();
          onDone(text.trim() === value ? null : text);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          onDone(null);
        }
      }}
      // shadcn's input as it ships, where the header's words stood.
      className={cn('w-full', className)}
    />
  );
}

/** A chat's mark before its title, shadcn's avatar: the person, the area, a group. */
export function ChatMark({ channel }: { channel: ChatChannel }) {
  const ui = useChat();
  const area = ui.home?.areas.find((each) => each.id === channel.areaId);
  // A direct chat's person (oneself in one's own): a click opens their profile beside the page.
  if (channel.kind === 'direct' && channel.person)
    return (
      <ProfileButton kind="person" id={channel.person.id} name={channel.person.name}>
        <PersonFace person={channel.person} size="default" workspaceId={ui.workspace.id} />
      </ProfileButton>
    );
  if (channel.kind === 'area' && area) return <AreaMark area={area} size="head" />;
  if (channel.kind === 'group') return <GroupMark />;
  return (
    <Avatar aria-hidden className={SQUARE_AVATAR}>
      <AvatarFallback>
        <ChatCircleIcon className="size-4" />
      </AvatarFallback>
    </Avatar>
  );
}

/** A group's sign by default (the user, 2026-12-21): people three, in a person's square. */
export function GroupMark({ size = 'default' }: { size?: AvatarSize }) {
  return (
    <Avatar aria-hidden size={size} className={SQUARE_AVATAR}>
      <AvatarFallback>
        <UsersThreeIcon className={size === 'lg' ? 'size-5' : 'size-4'} />
      </AvatarFallback>
    </Avatar>
  );
}

type Asking = { kind: 'message'; message: ChatMessage } | { kind: 'channel' } | { kind: 'leave' };

/**
 * One conversation: its name above, the messages, who is writing, the field. What one
 * writes stands at once; changes and deletions too. `compact`: under a title of its own (an
 * area's „Chat“ in Cloud) – the head keeps only the calls, the people and the menu. `callHref`:
 * where a call over opens – in Cloud beside the chat (`CallPanel`), so one stays where one is.
 * `files`: its „Dateien“ is a tab of that title (in the address) – search, call and menu are the
 * chat's, whichever of the two shows (the user, 2026-12-24).
 */
export function Conversation({
  channelId,
  compact = false,
  files = false,
  callHref,
}: {
  channelId: string;
  compact?: boolean;
  files?: boolean;
  callHref: (callId: string) => string;
}) {
  const ui = useChat();
  const navigate = useNavigate();
  const workspaceId = ui.workspace.id;
  const query = useChatMessages(workspaceId, channelId);
  const post = usePostChatMessage(workspaceId, channelId, ui.me);
  const failedOf = useFailedSends();
  const discard = useDiscardFailedSend(workspaceId, channelId);
  // „Später senden“: one's planned messages here, above the field.
  const planned = useChatScheduled(workspaceId, channelId);
  const schedule = useScheduleChatMessage(workspaceId, channelId);
  const unplan = useDeleteChatScheduled(workspaceId, channelId);
  const sendNow = useSendChatScheduledNow(workspaceId, channelId);
  // „Bearbeiten“ on a planned one: its words back into the field (after what stands there).
  const [refill, setRefill] = useState<{ text: string } | null>(null);
  // Files put on the message being written – kept per conversation, as its words.
  const attach = useAttachments({
    workspaceId,
    keep: `chat:${channelId}`,
    onError: (text, again) =>
      ui.notify(text, 'danger', again && { label: 'Erneut versuchen', run: again }),
  });
  // The conversation open by now – an answer from the server may come after another is picked.
  const openChannel = useRef(channelId);
  useLayoutEffect(() => {
    openChannel.current = channelId;
  }, [channelId]);
  const edit = useEditChatMessage(workspaceId, channelId);
  const remove = useDeleteChatMessage(workspaceId, channelId);
  const react = useReactChatMessage(workspaceId, channelId, ui.me);
  const pin = usePinChatMessage(workspaceId, channelId, ui.me);
  const update = useUpdateChatChannel(workspaceId, channelId);
  const removeAgent = useRemoveChatAgent(workspaceId, channelId);
  const cloudAgents = useCloudAgents(workspaceId);
  const deleteChannel = useDeleteChatChannel(workspaceId);
  const leave = useLeaveChatGroup(workspaceId);
  const read = useReadChatChannel(workspaceId);
  // „Im Thread antworten“: the message's thread beside the page (`ThreadPanel`).
  const thread = useShownThread();
  const seenThread = useSeenChatThread(workspaceId);
  const [editing, setEditing] = useState<string | null>(null);
  // „Antworten“: the message answered, quoted above the field – of this conversation only.
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  // „Weiterleiten …“: the message, and its words as they read.
  const [forwarding, setForwarding] = useState<{ message: ChatMessage; text: string } | null>(null);
  // A pinned one clicked: gone to, its older messages loaded first.
  const [goingTo, setGoingTo] = useState<{ id: string } | null>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const phone = useMediaQuery(PHONE_QUERY);
  const [renaming, setRenaming] = useState<'name' | 'topic' | null>(null);
  const [adding, setAdding] = useState(false);
  const muteAction = useMuteAction(workspaceId, ui.notify);
  const unreadAction = useUnreadAction(workspaceId, ui.notify);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [search, setSearch] = useState('');
  // No column beside the messages (the user, 2026-12-16): a direct chat's person opens beside the
  // page from their picture in the head (`ProfilePanel`); a call goes on in the dock, as everywhere.

  const messages = useMemo(() => messagesOf(query.data), [query.data]);
  const replying =
    replyingTo && messages.some((each) => each.id === replyingTo.id && !each.deleted)
      ? replyingTo
      : null;
  const page = query.data?.pages[0];
  // The side bar's copy is the live one (names, counts); the page's has the people.
  const channel = page
    ? { ...page.channel, ...ui.channel(channelId), members: page.channel.members }
    : undefined;
  const isRootArea = !!ui.home?.areas.some((area) => area.root && area.id === channel?.areaId);
  const { agentPath } = ui;
  // Named with @ in a message, a link to its page: those here first, then all one sees.
  const named = useMemo(
    () =>
      [...(channel?.agents ?? []), ...(cloudAgents.data ?? [])].map((agent) => ({
        title: agent.title,
        to: agentPath(agent.id),
      })),
    [channel?.agents, cloudAgents.data, agentPath],
  );
  // Where the „Neu“ line stands: what was read when it opened, not what is read now.
  const [readAt, setReadAt] = useState<{ id: string; seq: number } | null>(null);
  if (page && readAt?.id !== channelId) setReadAt({ id: channelId, seq: page.readSeq });
  // The chat or its „Dateien“, beside its name (in the address). Under an area's title none: its
  // files lie in the area's „Chat-Dateien“ in Cloud.
  const { view: tab, href: viewHref } = useChatView(!compact || files);
  const reads = tab !== 'files';
  // Another conversation: nothing of the last one stays open.
  const [shown, setShown] = useState(channelId);
  if (shown !== channelId) {
    setShown(channelId);
    setEditing(null);
    setRenaming(null);
    setAdding(false);
    setSearch('');
    setGoingTo(null);
  }

  // Searched, its older messages come in too: the search looks through the whole conversation.
  const searching = reads && search.trim() !== '';
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const missing = Boolean(goingTo && !messages.some((each) => each.id === goingTo.id));
  const wanted = searching || missing;
  useEffect(() => {
    if (wanted && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [wanted, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const { setOpenChannel } = ui;
  useEffect(() => {
    if (!reads) return;
    setOpenChannel(channelId);
    return () => setOpenChannel(null);
  }, [channelId, reads, setOpenChannel]);

  // What stands on screen is read – now, and whenever the tab comes back; not over its „Dateien“.
  // Its threads too (`lastSeq`): what is new in them is said above the messages.
  const lastSeq = page?.lastSeq ?? 0;
  useEffect(() => {
    if (!reads) return;
    const mark = () => {
      if (document.visibilityState === 'visible' && lastSeq > 0) read(channelId, lastSeq);
    };
    mark();
    document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
  }, [channelId, lastSeq, read, reads]);

  // What the agent of one's call hears one has in front: the conversation and what one writes into
  // it – never the others' messages (it reads the conversation by its id, with one's rights).
  const written = useDraftText(channelId).trim();
  useCallHere(
    'chat',
    channel
      ? [
          `Unterhaltung ${channel.kind === 'channel' ? `#${channel.name}` : channel.name} (Unterhaltungs-ID ${channelId})`,
          written ? `Nachricht, die ${ui.me.name} gerade schreibt: ${hereQuote(written, 600)}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      : null,
  );

  const toField = () =>
    composerRef.current?.querySelector<HTMLElement>('textarea, [contenteditable="true"]')?.focus();
  // Files dropped anywhere on the conversation (not its „Dateien“): on the message being written.
  const drop = useFileDrop(channel?.canWrite && reads ? attach : undefined, toField);

  if (query.isError && !query.data) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="m-auto">
          <Empty>
            <EmptyHeader>
              <EmptyTitle role="heading" aria-level={2}>
                Unterhaltung nicht gefunden
              </EmptyTitle>
              <EmptyDescription>Es gibt sie nicht mehr, oder du siehst sie nicht.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      </div>
    );
  }
  if (!channel) return null;

  const people = (ui.home?.people ?? []).filter((person) => person.id !== ui.me.id);
  const root = Boolean(ui.home?.areas.find((area) => area.id === channel.areaId)?.root);
  // The agents one may call here – or add: the area's and one's own, elsewhere those one sees.
  const callable = (cloudAgents.data ?? []).filter((agent) =>
    callableHere(
      {
        userId: agent.owner.id,
        shared: agent.shared,
        areaId: agent.areaId,
        conversationId: agent.conversation?.id ?? null,
      },
      { id: channel.id, kind: channel.kind, areaId: channel.areaId, root },
      ui.me.id,
    ),
  );
  const fail = (error: Error) => ui.notify(error.message, 'danger');
  // Gone from the head and the AI's column: no toast.
  const dropAgent = (agent: ChatChannelAgent) => removeAgent.mutate(agent.id, { onError: fail });
  // Not sent: it stays in the list with why, „Erneut senden“ or „Löschen“ – no toast.
  const send = (text: string, attachments: Attachment[], askAi = false) => {
    post.mutate({
      text,
      attachments,
      pendingId: newPendingId(),
      replyTo: replying ? quoteOf(replying) : undefined,
      ...(askAi && { askAi }),
    });
    setReplyingTo(null);
  };
  // Refused: said, the words and files back into the field.
  const sendLater = (text: string, attachments: Attachment[], at: Date) =>
    schedule
      .mutateAsync({
        text,
        attachments,
        replyTo: replying?.id,
        sendAt: at,
        pendingId: newPendingId(),
      })
      .then(
        () => {
          setReplyingTo(null);
          return true;
        },
        (error: Error) => {
          ui.notify(error.message, 'danger');
          return false;
        },
      );
  const editPlanned = (one: ChatScheduled) =>
    void unplan.mutateAsync(one).then(
      (was) => {
        const standing = draftOf(channelId).trim();
        const text = standing ? `${standing}\n${was.text}` : was.text;
        // Kept as the draft too: gone from the server, it must not go with a reload – nor with
        // another conversation picked meanwhile.
        setDraft(channelId, text, { kind: 'conversation', workspaceId });
        if (openChannel.current !== channelId) return;
        setRefill({ text });
        attach.restore(was.attachments);
        const answered = was.replyTo && messages.find((each) => each.id === was.replyTo);
        if (answered) setReplyingTo(answered);
      },
      (error: Error) => ui.notify(error.message, 'danger'),
    );
  const reply = (message: ChatMessage) => {
    setReplyingTo(message);
    toField();
  };
  const lastOwn = [...messages]
    .reverse()
    .find(
      (each) =>
        !each.deleted &&
        !isPending(each) &&
        each.author?.id === ui.me.id &&
        !each.agent &&
        !each.call,
    );

  const actions: MenuAction[] = [
    ...(channel.kind === 'group'
      ? [
          {
            label: 'Personen …',
            icon: <UsersIcon />,
            onSelect: () => setAdding(true),
          } satisfies MenuAction,
        ]
      : []),
    ...(channel.canManage && (channel.kind === 'channel' || channel.kind === 'group')
      ? [
          {
            label: 'Umbenennen',
            icon: <NotePencilIcon />,
            onSelect: () => setRenaming('name'),
          } satisfies MenuAction,
        ]
      : []),
    // What it is about: a line under its name, typed into where it stands.
    ...(channel.canManage && channel.kind !== 'direct'
      ? [
          {
            label: channel.topic ? 'Thema ändern' : 'Thema festlegen',
            icon: <TextAlignLeftIcon />,
            onSelect: () => setRenaming('topic'),
          } satisfies MenuAction,
        ]
      : []),
    ...(channel.canWrite
      ? channel.agents
          .filter((agent) => !agent.own)
          .map(
            (agent) =>
              ({
                label: `${agent.title} entfernen`,
                key: `remove:${agent.id}`,
                icon: <XIcon />,
                onSelect: () => dropAgent(agent),
              }) satisfies MenuAction,
          )
      : []),
    unreadAction(channel, ui.homePath),
    muteAction(channel),
    ...(channel.kind === 'group'
      ? [
          {
            label: 'Gruppe verlassen',
            icon: <SignOutIcon />,
            onSelect: () => setAsking({ kind: 'leave' }),
          } satisfies MenuAction,
        ]
      : []),
    ...(channel.canManage && channel.kind === 'channel'
      ? [
          {
            label: 'Löschen',
            icon: <TrashIcon />,
            tone: 'danger',
            onSelect: () => setAsking({ kind: 'channel' }),
          } satisfies MenuAction,
        ]
      : []),
  ];
  const shownName = channel.kind === 'channel' ? `#${channel.name}` : channel.name;
  // One's own conversation: no one to call, notes to oneself.
  const own = channel.kind === 'direct' && channel.person?.id === ui.me.id;
  const typing = ui.typingIn(channelId);
  const here = (
    <>
      <AgentsHere channel={channel} />
      {channel.kind !== 'direct' && channel.members.length > 0 && (
        <AvatarStack authors={channel.members} max={4} size="sm" interactive />
      )}
    </>
  );

  return (
    <section aria-label={shownName} className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Under a title of its own (an area's chat): in that page's head. */}
      <InHead>
        <header
          className={cn(PAGE_HEADER, compact && 'min-h-8 pointer-coarse:min-h-9 empty:hidden')}
        >
          {!compact && <ChatMark channel={channel} />}
          {(!compact || renaming !== null || channel.topic) && (
            <div className="flex min-w-0 flex-1 flex-col">
              {compact && renaming !== 'name' ? null : renaming === 'name' ? (
                <InlineField
                  label="Name"
                  value={channel.name}
                  max={MAX_CHAT_NAME}
                  className="h-(--row-height)"
                  onDone={(value) => {
                    setRenaming(null);
                    if (value !== null) update.mutate({ name: value }, { onError: fail });
                  }}
                />
              ) : (
                <ChatTitle
                  name={shownName}
                  view={tab}
                  href={viewHref}
                  // The workspace's own chat: „Bereiche“ beside it, its people.
                  areas={channel.kind === 'area' && isRootArea ? ui.areasPath : undefined}
                />
              )}
              {/* The topic, typed where it stands – under an area's title too (`compact`). */}
              {renaming === 'topic' ? (
                <InlineField
                  label="Thema"
                  value={channel.topic}
                  max={MAX_CHAT_TOPIC}
                  onDone={(value) => {
                    setRenaming(null);
                    if (value !== null) update.mutate({ topic: value }, { onError: fail });
                  }}
                />
              ) : (
                channel.topic && (
                  <p className="truncate text-xs text-muted-foreground" title={channel.topic}>
                    {channel.topic}
                  </p>
                )
              )}
            </div>
          )}
          {/* Under a title of its own right of the search, in the tabs' row (the user, 2026-12-24): a
              row for them alone cut the messages off a row too early. */}
          <PageTools className="flex-none gap-3" besideSearch={compact}>
            <ViewSearch
              label={tab === 'files' ? 'Dateien durchsuchen' : 'Chat durchsuchen'}
              value={search}
              onChange={setSearch}
            />
            {!own && <CallButtons channel={channel} />}
            {/* On a phone none: a row for them alone stood over the messages, and „Personen …“
                shows them (the user, 2026-12-24). */}
            {!phone && here}
            {actions.length > 0 && (
              <TabsEnd>
                <ActionMenu
                  label={`Aktionen für ${shownName}`}
                  actions={actions}
                  triggerClassName="text-muted-foreground"
                />
              </TabsEnd>
            )}
          </PageTools>
        </header>
      </InHead>
      {adding && channel.kind === 'group' && (
        <AddPeople channel={channel} onDone={() => setAdding(false)} />
      )}
      <div className="flex min-h-0 flex-1">
        <div {...drop.props} className="relative flex min-h-0 min-w-0 flex-1 flex-col gap-3">
          {drop.over && <FileDropHint />}
          {tab === 'files' ? (
            <ChatFiles
              channelId={channelId}
              workspaceId={workspaceId}
              search={search}
              notify={ui.notify}
            />
          ) : (
            <>
              <PinnedLines
                pins={page?.pins ?? []}
                onShow={(message) => {
                  setSearch('');
                  setGoingTo({ id: message.id });
                }}
                onUnpin={
                  channel.canWrite ? (message) => pin.mutate(message, { onError: fail }) : undefined
                }
              />
              <NewThreadLines
                threads={page?.newThreads ?? []}
                onShow={(message) => thread.open(message.id)}
                onSeen={(message) => seenThread(channelId, message.id)}
              />
              <div className="flex min-h-0 flex-1 flex-col">
                <MessageList
                  show={missing ? null : goingTo}
                  conversationId={channelId}
                  messages={messages}
                  readSeq={readAt?.id === channelId ? readAt.seq : (page?.readSeq ?? 0)}
                  me={ui.me}
                  people={ui.home?.people ?? []}
                  agents={named}
                  editing={editing}
                  older={{
                    more: query.hasNextPage,
                    loading: query.isFetchingNextPage,
                    load: () => void query.fetchNextPage(),
                  }}
                  onEditing={setEditing}
                  onSave={(message, text) =>
                    edit.mutate({ id: message.id, text, before: message }, { onError: fail })
                  }
                  onDelete={(message) => setAsking({ kind: 'message', message })}
                  moderate={channel.canManage}
                  onReact={
                    channel.canWrite
                      ? (message, kind) =>
                          react.mutate({ before: message, kind }, { onError: fail })
                      : undefined
                  }
                  failed={(message) => failedOf(message.id)?.reason}
                  onRetry={(message) => {
                    const again = failedOf(message.id);
                    if (again) post.mutate({ ...again, pendingId: message.id });
                  }}
                  onDiscard={(message) => discard(message.id)}
                  onReply={channel.canWrite ? reply : undefined}
                  onThread={(message) => thread.open(message.id)}
                  onForward={(message, text) => setForwarding({ message, text })}
                  onPin={
                    channel.canWrite
                      ? (message) => pin.mutate(message, { onError: fail })
                      : undefined
                  }
                  readBy={(message) =>
                    readByLine(page?.reads ?? {}, message.seq, people, channel.kind === 'direct')
                  }
                  callHref={callHref}
                  search={{ query: search, clear: () => setSearch('') }}
                  after={<TypingLine people={typing} />}
                  foot={
                    channel.canWrite ? (
                      <div ref={composerRef} className="flex shrink-0 flex-col gap-1.5">
                        <ScheduledLines
                          planned={planned.data ?? []}
                          // Per call, not mutate()'s callbacks: those answer only the latest of two quick ones.
                          onSendNow={(one) =>
                            void sendNow
                              .mutateAsync(one)
                              .catch((error: Error) => ui.notify(error.message, 'danger'))
                          }
                          onEdit={editPlanned}
                          onDelete={(one) =>
                            void unplan.mutateAsync(one).then(
                              () => ui.notify('Geplante Nachricht gelöscht'),
                              (error: Error) => ui.notify(error.message, 'danger'),
                            )
                          }
                        />
                        {replying && (
                          <div className="flex items-center gap-2 rounded-lg bg-background px-1">
                            <ArrowUUpLeftIcon className="size-4 shrink-0 text-muted-foreground" />
                            <ReplyQuote quote={quoteOf(replying)} className="flex-1" />
                            <Button
                              aria-label="Nicht antworten"
                              size="icon-xs"
                              variant="ghost"
                              onPress={() => setReplyingTo(null)}
                              title="Nicht antworten"
                            >
                              <XIcon />
                            </Button>
                          </div>
                        )}
                        <Composer
                          conversationId={channelId}
                          ownEmoji
                          target={{ kind: 'conversation', workspaceId }}
                          placeholder={own ? 'Notiz an dich' : `Nachricht an ${shownName}`}
                          people={people}
                          agents={agentsToTag(
                            channel,
                            callable,
                            ui.me.id,
                            canCreateDecks(ui.workspace.role),
                          )}
                          onSend={(text, attachments) => send(text, attachments)}
                          onAsk={
                            ui.home?.aiReady
                              ? (text, attachments) => send(text, attachments, true)
                              : undefined
                          }
                          onSchedule={sendLater}
                          prefill={refill}
                          everyone
                          attach={attach}
                          onTyping={() => tellTypingInChat(channelId)}
                          onEditLast={lastOwn ? () => setEditing(lastOwn.id) : undefined}
                        />
                      </div>
                    ) : (
                      <p className="shrink-0 rounded-lg bg-background text-xs text-muted-foreground">
                        Du liest in diesem Bereich mit.
                      </p>
                    )
                  }
                />
              </div>
            </>
          )}
        </div>
      </div>
      {forwarding && <ForwardDialog {...forwarding} onClose={() => setForwarding(null)} />}
      {asking?.kind === 'message' && (
        <ConfirmDialog
          title="Nachricht löschen?"
          description="Sie verschwindet für alle in dieser Unterhaltung."
          confirmLabel="Löschen"
          onClose={() => setAsking(null)}
          onConfirm={() => {
            const { message } = asking;
            setAsking(null);
            remove.mutate(message, {
              onSuccess: () => ui.notify('Nachricht gelöscht'),
              onError: fail,
            });
          }}
        />
      )}
      {asking?.kind === 'channel' && (
        <ConfirmDialog
          title={`${shownName} löschen?`}
          description="Der Kanal und alles, was darin geschrieben wurde, verschwinden für alle."
          confirmLabel="Löschen"
          pending={deleteChannel.isPending}
          onClose={() => setAsking(null)}
          onConfirm={() =>
            deleteChannel.mutate(channelId, {
              onSuccess: () => {
                setAsking(null);
                ui.notify(`${shownName} gelöscht`);
                void navigate(ui.homePath, { replace: true });
              },
              onError: fail,
            })
          }
        />
      )}
      {asking?.kind === 'leave' && (
        <ConfirmDialog
          title="Gruppe verlassen?"
          description="Du liest dann nicht mehr mit. Jemand aus der Gruppe kann dich wieder hinzufügen."
          confirmLabel="Verlassen"
          confirmIcon={SignOutIcon}
          pending={leave.isPending}
          onClose={() => setAsking(null)}
          onConfirm={() =>
            leave.mutate(channelId, {
              onSuccess: () => {
                setAsking(null);
                void navigate(ui.homePath, { replace: true });
              },
              onError: fail,
            })
          }
        />
      )}
    </section>
  );
}

/**
 * Whom one calls here with @: the conversation's agents first (its own – `@Agent`, made when first
 * tagged – and those added), then the others one may call here (in a group or a direct
 * conversation only linked by it, not called); „Agent“ is the conversation's own, no one else's of
 * that name – to oneself there is none.
 */
function agentsToTag(
  channel: ChatChannel,
  callable: readonly CloudAgentSummary[],
  me: string,
  /** The caller may give agents work: only then a first `@Agent` makes one. */
  makes: boolean,
): TagAgent[] {
  const hasOwn = channel.kind !== 'direct' || channel.person?.id !== me;
  const may = new Set(callable.map((agent) => agent.id));
  const own = channel.agents.find((agent) => agent.own);
  const here: TagAgent[] = [
    ...(hasOwn && makes && !own ? [{ id: null, name: CONVERSATION_AGENT_TAG, here: true }] : []),
    ...channel.agents
      .filter((agent) => agent.own || may.has(agent.id))
      .map((agent) => ({ id: agent.id, name: agent.title, here: true })),
  ];
  const named = new Set(here.map((agent) => agent.id));
  return [
    ...here,
    ...callable
      .filter(
        (agent) =>
          !named.has(agent.id) &&
          !(hasOwn && agent.title.trim().toLowerCase() === CONVERSATION_AGENT_TAG.toLowerCase()),
      )
      .map((agent) => ({ id: agent.id, name: agent.title })),
  ];
}

/** The agents in the conversation, beside its call: their faces, each opening its page. */
function AgentsHere({ channel }: { channel: ChatChannel }) {
  const ui = useChat();
  if (channel.agents.length === 0) return null;
  return (
    // shadcn's avatar group; each a link, so the ring it draws round an avatar is the link's.
    <AvatarGroup className="items-center">
      {channel.agents.slice(0, 4).map((agent) => (
        <Link
          key={agent.id}
          to={ui.agentPath(agent.id)}
          title={agent.title}
          aria-label={agent.title}
          className="rounded-[25%] ring-2 ring-background focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <AgentAvatar id={agent.id} />
        </Link>
      ))}
    </AvatarGroup>
  );
}
