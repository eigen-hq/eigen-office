import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import {
  aiInSentence,
  CONVERSATION_AGENT_TAG,
  callableHere,
  MAX_SENDER_NAME,
  MAX_SENDER_TOPIC,
  type Attachment,
  type CloudAgentSummary,
  type SenderChannel,
  type SenderChannelAgent,
  type SenderMessage,
  type SenderScheduled,
} from '@slider/shared';
import {
  isPending,
  messagesOf,
  newPendingId,
  tellTypingInSender,
  useDeleteSenderChannel,
  useDeleteSenderMessage,
  useEditSenderMessage,
  useLeaveSenderGroup,
  useDiscardFailedSend,
  useFailedSends,
  usePinSenderMessage,
  usePostSenderMessage,
  useReactSenderMessage,
  useReadSenderChannel,
  useSenderMessages,
  useCloudAgents,
  useRemoveSenderAgent,
  useUpdateSenderChannel,
  useDeleteSenderScheduled,
  useScheduleSenderMessage,
  useSendSenderScheduledNow,
  useSeenSenderThread,
  useSenderScheduled,
} from '@/lib/api';
import { draftOf, setDraft, useDraftText } from '@/lib/drafts';
import { InHead } from '@/lib/head-row';
import { hereQuote, useCallHere } from '@/lib/call-here';
import { CallButtons } from '@/features/calls';
import { AgentAvatar, AreaMark } from '@/features/cloud';
import { Avatar, AvatarFallback, AvatarGroup } from '@/components/ui/avatar';
import { canCreateDecks, ViewSearch } from '@/features/workspaces';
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
import { MenuButton } from './components/MenuButton';
import { useMuteAction } from './hooks/useMuteAction';
import { useUnreadAction } from './hooks/useUnreadAction';
import { useSender } from './hooks/useSender';
import { PAGE_HEADER } from './lib/title';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/confirm-dialog';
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
export function ChatMark({ channel }: { channel: SenderChannel }) {
  const ui = useSender();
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
export function GroupMark() {
  return (
    <Avatar aria-hidden className={SQUARE_AVATAR}>
      <AvatarFallback>
        <UsersThreeIcon className="size-4" />
      </AvatarFallback>
    </Avatar>
  );
}

function Intro({ channel }: { channel: SenderChannel }) {
  const ui = useSender();
  const text =
    channel.kind === 'direct' && channel.person?.id === ui.me.id
      ? 'Dein eigener Chat: für Notizen, Links und Dateien. Was du hier schreibst, liest nur du.'
      : channel.kind === 'direct'
        ? `Der Anfang eurer Unterhaltung. Was ihr hier schreibt, lest nur ihr beide.`
        : channel.kind === 'group'
          ? 'Der Anfang der Gruppe. Was hier steht, lesen nur ihre Personen.'
          : channel.kind === 'area'
            ? `Der Anfang des Kanals. Alle, die den Bereich ${channel.name} sehen, lesen mit.`
            : `Der Anfang von #${channel.name}. Alle, die den Bereich sehen, lesen mit.`;
  // Who calls an agent with @ shows it what was said before – as said, no order. In a group or a
  // direct conversation only its own and those added are called; any other named is only linked.
  const agent =
    channel.kind === 'area' || channel.kind === 'channel'
      ? ' Mit @Agent rufst du den Agenten des Bereichs, mit @ und seinem Namen jeden Agenten des Bereichs oder einen eigenen – er liest dann mit, was zuvor hier stand. Der Agent des Bereichs kennt dazu Dateien, die alle hier sehen dürfen. Ändern kann er sie in seinem Chat unter „Agenten“.'
      : channel.kind === 'direct' && channel.person?.id === ui.me.id
        ? ' Mit @ und seinem Namen verlinkst du einen Agenten. Ist er hier dabei, rufst du ihn damit – er liest dann mit, was zuvor hier stand.'
        : ' Mit @Agent rufst du euren gemeinsamen Agenten: Er liest mit, was zuvor hier stand, und kennt nur Dateien, die ihr alle sehen dürft. Ändern kann er sie in seinem Chat unter „Agenten“ – dort macht ihr alle gemeinsam weiter.';
  return (
    <div className="flex flex-col items-start gap-3 px-3 pt-6 pb-4">
      <ChatMark channel={channel} />
      <p className="text-base font-semibold text-foreground">{channel.name}</p>
      <p className="max-w-lg text-sm text-muted-foreground">
        {text}
        {agent}
      </p>
    </div>
  );
}

type Asking = { kind: 'message'; message: SenderMessage } | { kind: 'channel' } | { kind: 'leave' };

/**
 * One conversation: its name above, the messages, who is writing, the field. What one
 * writes stands at once; changes and deletions too. `compact`: under a title of its own (an
 * area's „Chat“ in Cloud) – the head keeps only the calls, the people and the menu. `callHref`:
 * where a call over opens – in Cloud beside the chat (`CallPanel`), so one stays where one is.
 */
export function Conversation({
  channelId,
  compact = false,
  callHref,
}: {
  channelId: string;
  compact?: boolean;
  callHref: (callId: string) => string;
}) {
  const ui = useSender();
  const navigate = useNavigate();
  const workspaceId = ui.workspace.id;
  const query = useSenderMessages(workspaceId, channelId);
  const post = usePostSenderMessage(workspaceId, channelId, ui.me);
  const failedOf = useFailedSends();
  const discard = useDiscardFailedSend(workspaceId, channelId);
  // „Später senden“: one's planned messages here, above the field.
  const planned = useSenderScheduled(workspaceId, channelId);
  const schedule = useScheduleSenderMessage(workspaceId, channelId);
  const unplan = useDeleteSenderScheduled(workspaceId, channelId);
  const sendNow = useSendSenderScheduledNow(workspaceId, channelId);
  // „Bearbeiten“ on a planned one: its words back into the field (after what stands there).
  const [refill, setRefill] = useState<{ text: string } | null>(null);
  // Files put on the message being written – kept per conversation, as its words.
  const attach = useAttachments({
    workspaceId,
    keep: `sender:${channelId}`,
    onError: (text, again) =>
      ui.notify(text, 'danger', again && { label: 'Erneut versuchen', run: again }),
  });
  // The conversation open by now – an answer from the server may come after another is picked.
  const openChannel = useRef(channelId);
  useLayoutEffect(() => {
    openChannel.current = channelId;
  }, [channelId]);
  const edit = useEditSenderMessage(workspaceId, channelId);
  const remove = useDeleteSenderMessage(workspaceId, channelId);
  const react = useReactSenderMessage(workspaceId, channelId, ui.me);
  const pin = usePinSenderMessage(workspaceId, channelId, ui.me);
  const update = useUpdateSenderChannel(workspaceId, channelId);
  const removeAgent = useRemoveSenderAgent(workspaceId, channelId);
  const cloudAgents = useCloudAgents(workspaceId);
  const deleteChannel = useDeleteSenderChannel(workspaceId);
  const leave = useLeaveSenderGroup(workspaceId);
  const read = useReadSenderChannel(workspaceId);
  // „Im Thread antworten“: the message's thread beside the page (`ThreadPanel`).
  const thread = useShownThread();
  const seenThread = useSeenSenderThread(workspaceId);
  const [editing, setEditing] = useState<string | null>(null);
  // „Antworten“: the message answered, quoted above the field – of this conversation only.
  const [replyingTo, setReplyingTo] = useState<SenderMessage | null>(null);
  // „Weiterleiten …“: the message, and its words as they read.
  const [forwarding, setForwarding] = useState<{ message: SenderMessage; text: string } | null>(
    null,
  );
  // A pinned one clicked: gone to, its older messages loaded first.
  const [goingTo, setGoingTo] = useState<{ id: string } | null>(null);
  const composerRef = useRef<HTMLDivElement>(null);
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
  const { view: tab, href: viewHref } = useChatView(!compact);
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
  // Opened from the side bar's search: its words searched here, once per visit.
  const location = useLocation();
  const find = (location.state as { find?: string } | null)?.find;
  const [found, setFound] = useState<string | null>(null);
  if (find && found !== location.key) {
    setFound(location.key);
    setSearch(find);
  }

  // Searched, its older messages come in too: the search looks through the whole conversation.
  const searching = search.trim() !== '';
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const missing = Boolean(goingTo && !messages.some((each) => each.id === goingTo.id));
  const wanted = searching || missing;
  useEffect(() => {
    if (wanted && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [wanted, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const { setOpenChannel } = ui;
  useEffect(() => {
    setOpenChannel(channelId);
    return () => setOpenChannel(null);
  }, [channelId, setOpenChannel]);

  // What stands on screen is read – now, and whenever the tab comes back.
  // Its threads too (`lastSeq`): what is new in them is said above the messages.
  const lastSeq = page?.lastSeq ?? 0;
  useEffect(() => {
    const mark = () => {
      if (document.visibilityState === 'visible' && lastSeq > 0) read(channelId, lastSeq);
    };
    mark();
    document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
  }, [channelId, lastSeq, read]);

  // What the agent of one's call hears one has in front: the conversation and what one writes into
  // it – never the others' messages (it reads the conversation by its id, with one's rights).
  const written = useDraftText(channelId).trim();
  useCallHere(
    'sender',
    channel
      ? [
          `Sender: Unterhaltung ${channel.kind === 'channel' ? `#${channel.name}` : channel.name} (Unterhaltungs-ID ${channelId})`,
          written ? `Nachricht, die ${ui.me.name} gerade schreibt: ${hereQuote(written, 600)}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      : null,
  );

  const toField = () =>
    composerRef.current?.querySelector<HTMLElement>('textarea, [contenteditable="true"]')?.focus();
  // Files dropped anywhere on the conversation (not its „Dateien“): on the message being written.
  const drop = useFileDrop(channel?.canWrite && tab !== 'files' ? attach : undefined, toField);

  if (query.isError && !query.data) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <MenuButton />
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
  const dropAgent = (agent: SenderChannelAgent) => removeAgent.mutate(agent.id, { onError: fail });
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
  const editPlanned = (one: SenderScheduled) =>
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
  const reply = (message: SenderMessage) => {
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

  return (
    <section aria-label={shownName} className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Under a title of its own (an area's chat): in that page's head. */}
      <InHead>
        <header className={cn(PAGE_HEADER, 'max-sm:flex-wrap', compact && 'min-h-8')}>
          <MenuButton />
          {!compact && <ChatMark channel={channel} />}
          <div className="flex min-w-0 flex-1 flex-col">
            {compact && renaming !== 'name' ? null : renaming === 'name' ? (
              <InlineField
                label="Name"
                value={channel.name}
                max={MAX_SENDER_NAME}
                className="h-8"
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
                max={MAX_SENDER_TOPIC}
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
          <ViewSearch
            label={tab === 'files' ? 'Dateien durchsuchen' : 'Chat durchsuchen'}
            value={search}
            onChange={setSearch}
            // On a phone on a line of its own, under the name.
            className="max-sm:order-last"
          />
          {!own && <CallButtons channel={channel} />}
          <AgentsHere channel={channel} />
          {channel.kind !== 'direct' && channel.members.length > 0 && (
            <AvatarStack authors={channel.members} max={4} size="sm" interactive />
          )}
          {actions.length > 0 && (
            <ActionMenu
              label={`Aktionen für ${shownName}`}
              actions={actions}
              triggerClassName="text-muted-foreground"
            />
          )}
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
                aiName={ui.workspace.aiName}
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
                  aiName={ui.workspace.aiName}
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
                  intro={<Intro channel={channel} />}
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
                />
              </div>
              <TypingLine people={typing} />
              {channel.canWrite ? (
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
                    <div className="flex items-center gap-2 px-1">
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
                    askLabel={`Senden und ${aiInSentence(ui.workspace.aiName)} fragen`}
                    onSchedule={sendLater}
                    prefill={refill}
                    everyone
                    attach={attach}
                    onTyping={() => tellTypingInSender(channelId)}
                    onEditLast={lastOwn ? () => setEditing(lastOwn.id) : undefined}
                  />
                </div>
              ) : (
                <p className="shrink-0 text-xs text-muted-foreground">
                  Du liest in diesem Bereich mit.
                </p>
              )}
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
  channel: SenderChannel,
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
function AgentsHere({ channel }: { channel: SenderChannel }) {
  const ui = useSender();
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
