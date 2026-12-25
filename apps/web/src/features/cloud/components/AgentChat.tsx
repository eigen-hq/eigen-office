import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type {
  AccountAuthor,
  Attachment,
  CloudAgentChat,
  CloudAgentDetail,
  ChatMessage,
} from '@slider/shared';
import {
  tellTypingInCloudAgent,
  useDeleteChatMessage,
  useEditChatMessage,
  useMe,
  useMessageCloudAgent,
  usePinChatMessage,
  usePlaceAgentMessage,
  useReactChatMessage,
} from '@/lib/api';
import { draftKeys } from '@/lib/drafts';
import { routes } from '@/lib/routes';
import { CameraAction, FileDropHint, useFileDrop } from '@/features/attachments';
import { AnswerBody } from './chat/ChatPanel';
import {
  ForwardDialog,
  LOG_UNDER_TABS,
  MessageList,
  PinnedLines,
  pinnedOf,
  quoteOf,
  ReplyQuote,
  TypingLine,
  useChatOrNull,
} from '@/features/chat';
import { cn } from '@/lib/utils';
import { useCloudOrNull, type CloudUi } from '../hooks/useCloud';
import { withoutChoices } from '../lib/choices';
import { plainNamed, type Named } from '../lib/named';
import { useAgentAttachments } from '../hooks/useAgentAttachments';
import { AgentComposer } from './AgentComposer';
import { useShownCall } from './CallPanel';
import { WithNamed } from './Named';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ArrowUUpLeftIcon, XIcon } from '@phosphor-icons/react';

/** Opens what an answer named in Cloud: a file shows its details beside, the rest is gone to. */
function useOpenNamed(cloud: CloudUi | null) {
  const navigate = useNavigate();
  if (!cloud) return undefined;
  return (named: Named) => {
    if (named.kind === 'file') cloud.openFile(named.id);
    else if (named.kind === 'folder')
      void navigate(routes.cloudFolder(cloud.workspace.id, named.id));
    else if (named.kind === 'area')
      void navigate(routes.cloudAreaStart(cloud.workspace.id, named.id));
    // A presentation (named before they left): as a file.
    else cloud.openFile(named.id);
  };
}

/**
 * What the chat needs of the app it stands in – one chat in both: in Cloud a named file opens
 * beside and a call over the page; in the chats (an agent as a conversation) what it names opens in
 * its app (`WithNamed`'s own way) and a call on the chats' page of it.
 */
function useChatPlace(agentId: string) {
  const cloud = useCloudOrNull();
  const chatUi = useChatOrNull();
  const shownCall = useShownCall();
  const openNamed = useOpenNamed(cloud);
  const me = useMe().data?.viewer.author ?? null;
  if (cloud) {
    return {
      workspaceId: cloud.workspace.id,
      me,
      people: [] as AccountAuthor[],
      notify: cloud.notify,
      callHref: shownCall.href,
      openNamed,
    };
  }
  if (!chatUi) throw new Error('AgentChat must be used in Cloud');
  const workspaceId = chatUi.workspace.id;
  return {
    workspaceId,
    me: chatUi.me,
    people: chatUi.home?.people ?? [],
    notify: chatUi.notify,
    callHref: (callId: string) => routes.cloudAgentCall(workspaceId, agentId, callId),
    openNamed,
  };
}

/** Inline, the column follows the answer while it stands at most this far from its end. */
const FOLLOW_PX = 120;

/** The box that scrolls an inline chat (`MailAside`'s column). */
function scrollParent(element: HTMLElement) {
  for (let box = element.parentElement; box; box = box.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(box).overflowY)) return box;
  }
  return null;
}

const NO_OLDER = { more: false, loading: false, load: () => {} };

/**
 * The agent's chat – `chat` null: none yet, it starts with the first message. Everyone who may
 * write writes here, and sees the others doing it. A conversation like any (`MessageList`, the
 * field every conversation has): reacted to, answered, changed. What is written here is kept;
 * nothing answers it yet.
 */
export function AgentChat({
  agent,
  chat,
  inline = false,
  autoFocus,
  onSend,
  search,
  typeInto,
  camera = false,
}: {
  agent: CloudAgentDetail;
  chat: CloudAgentChat | null;
  /** A part of a column that scrolls as one (`MailAside`): its messages no scroll of their own. */
  inline?: boolean;
  /** The field focused as it shows – by default only in an empty chat. */
  autoFocus?: boolean;
  /** Writes to the open chat in place of the plain message (beside a mail: which one). */
  onSend?: (
    text: string,
    chatId: string,
    attachments: Attachment[],
    replyTo?: string,
  ) => Promise<boolean>;
  /** The chat's search: only the messages it finds, marked (`lib/chat-search.ts`). */
  search?: { query: string; clear: () => void };
  /** Typing with the focus on no field writes here – by default where it is not inline. */
  typeInto?: boolean;
  /** Its own page: a phone's bar has the camera for it (`CameraAction`). */
  camera?: boolean;
}) {
  const ui = useChatPlace(agent.id);
  const chatId = chat?.id ?? agent.id;
  const message = useMessageCloudAgent(ui.workspaceId, agent.id);
  const place = usePlaceAgentMessage(ui.workspaceId, agent.id);
  const edit = useEditChatMessage(ui.workspaceId, chatId, place);
  const remove = useDeleteChatMessage(ui.workspaceId, chatId, place);
  const react = useReactChatMessage(
    ui.workspaceId,
    chatId,
    ui.me ?? { id: '', name: '', type: 'owner', color: 'blue' },
    place,
  );
  const pin = usePinChatMessage(
    ui.workspaceId,
    chatId,
    ui.me ?? { id: '', name: '', type: 'owner', color: 'blue' },
    place,
  );
  // A pinned one clicked: gone to.
  const [goingTo, setGoingTo] = useState<{ id: string } | null>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [replying, setReplying] = useState<ChatMessage | null>(null);
  const [forwarding, setForwarding] = useState<{ message: ChatMessage; text: string } | null>(null);
  const [deleting, setDeleting] = useState<ChatMessage | null>(null);
  // The „Neu“ line stands before what was unread when the chat opened – an answer of the agent's
  // or another's words; not one's own, nor what comes in while one looks (its page reads it as it
  // asks).
  const [readSeq] = useState(() => {
    const news = chat?.messages.findLast((each) => each.author?.id !== ui.me?.id);
    return chat && news && chat.readSeq < news.seq ? chat.readSeq : Number.MAX_SAFE_INTEGER;
  });
  // Inline (the field stuck at the column's foot): once as one writes, then only while the
  // column stands (nearly) at its end – opened, the column stays put.
  const pinned = useRef(false);
  const shown = useRef(false);
  const counted = useRef(0);
  const messages = chat?.messages ?? [];
  const byId = new Map(messages.map((each) => [each.id, each]));
  const last = messages.at(-1);
  const canWrite = agent.canWrite;
  const fail = (error: Error) => ui.notify(error.message, 'danger');
  const send = (text: string, attachments: Attachment[] = []) => {
    pinned.current = true;
    const replyTo = replying?.id;
    setReplying(null);
    const sent =
      chat && onSend
        ? onSend(text, chat.id, attachments, replyTo)
        : message.mutateAsync({ text, attachments, chatId, replyTo }).then(
            () => true,
            (error: Error) => {
              fail(error);
              return false;
            },
          );
    // Not sent: the words stay in the field (the composer keeps them), the quote above them.
    return sent.then((ok) => {
      if (!ok && replyTo) setReplying(byId.get(replyTo) ?? null);
      return ok;
    });
  };
  const toField = () =>
    composerRef.current?.querySelector<HTMLElement>('textarea, [contenteditable="true"]')?.focus();
  const reply = (each: ChatMessage) => {
    setReplying(each);
    toField();
  };
  const agentsOwn = (each: ChatMessage) => {
    const full = byId.get(each.id);
    return full?.role === 'assistant' && !full.call ? full : null;
  };
  useEffect(() => {
    if (!inline) return;
    const arrived = messages.length !== counted.current;
    counted.current = messages.length;
    const field = composerRef.current;
    const column = field && scrollParent(field);
    const first = !shown.current;
    shown.current = true;
    if (!field || !column || first) return;
    // How far the column stands from its end: scrolled up to read, far.
    const below = column.scrollHeight - column.scrollTop - column.clientHeight;
    if (pinned.current || below < FOLLOW_PX) column.scrollTop = column.scrollHeight;
    // Written: followed until it stands there (not used up by the quote going as it is sent).
    if (arrived) pinned.current = false;
  }, [
    inline,
    last?.text,
    messages.length,
    // The quote above the field takes room: the column follows as it does for a message.
    replying?.id,
  ]);
  // The files on the message being written – also those dropped anywhere on the chat (beside a
  // mail: on the agent's, not the mail's reply).
  const attach = useAgentAttachments(
    ui.workspaceId,
    chat ? draftKeys.agent(agent.id, chat.id) : undefined,
  );
  const drop = useFileDrop(canWrite ? attach : undefined, toField);
  const lastOwn = ui.me
    ? [...messages]
        .reverse()
        .find((each) => !each.deleted && each.role === 'user' && each.author?.id === ui.me?.id)
    : undefined;
  const field = canWrite ? (
    <div
      ref={composerRef}
      // Inline: the field stays at the column's foot, on the page's colour – the column goes
      // under it.
      className={cn(
        'flex shrink-0 flex-col gap-1.5',
        inline && 'sticky bottom-0 z-10 bg-background pt-2',
      )}
    >
      {replying && (
        <div className="flex items-center gap-2 rounded-lg bg-background px-1">
          <ArrowUUpLeftIcon className="size-4 shrink-0 text-muted-foreground" />
          <ReplyQuote quote={quoteOf(replying)} className="flex-1" />
          <Button
            aria-label="Nicht antworten"
            size="icon-xs"
            variant="ghost"
            onPress={() => setReplying(null)}
            title="Nicht antworten"
          >
            <XIcon />
          </Button>
        </div>
      )}
      <AgentComposer
        placeholder={`Nachricht an ${agent.title}`}
        autoFocus={autoFocus ?? !chat}
        inline={inline}
        // Its own page: typing goes in from anywhere on it; beside a mail, letters are the mail's.
        typeInto={typeInto ?? !inline}
        keep={
          chat
            ? {
                key: draftKeys.agent(agent.id, chat.id),
                target: {
                  kind: 'agent',
                  workspaceId: ui.workspaceId,
                  agentId: agent.id,
                  chatId: chat.id,
                  name: agent.title,
                  chat: chat.id === agent.id ? null : chat.title,
                },
              }
            : undefined
        }
        workspaceId={ui.workspaceId}
        attach={attach}
        onTyping={chat ? () => tellTypingInCloudAgent(agent.id, chat.id) : undefined}
        onEditLast={lastOwn ? () => setEditing(lastOwn.id) : undefined}
        onSend={send}
      />
    </div>
  ) : (
    <p className="shrink-0 rounded-lg bg-background text-xs text-muted-foreground">
      Hier schreiben Mitglieder und Admins des Workspace. Du liest mit.
    </p>
  );
  return (
    <section
      aria-label="Chat"
      {...drop.props}
      className={cn('relative flex min-w-0 flex-col gap-3', !inline && 'min-h-0 flex-1')}
    >
      {drop.over && <FileDropHint />}
      {camera && canWrite && <CameraAction files={attach} />}
      <PinnedLines
        pins={pinnedOf(messages)}
        onShow={(each) => {
          search?.clear();
          setGoingTo({ id: each.id });
        }}
        onUnpin={canWrite ? (each) => pin.mutate(each, { onError: fail }) : undefined}
      />
      {ui.me && (
        <MessageList
          show={goingTo}
          conversationId={chatId}
          messages={messages}
          readSeq={readSeq}
          me={ui.me}
          people={ui.people}
          editing={editing}
          older={NO_OLDER}
          inline={inline}
          className={inline ? undefined : LOG_UNDER_TABS}
          onEditing={setEditing}
          onSave={(each, text) =>
            edit.mutate({ id: each.id, text, before: each }, { onError: fail })
          }
          onDelete={setDeleting}
          readOnly={!canWrite}
          onReact={
            canWrite
              ? (each, kind) => react.mutate({ before: each, kind }, { onError: fail })
              : undefined
          }
          onReply={canWrite ? reply : undefined}
          onForward={(each, text) => setForwarding({ message: each, text })}
          onPin={canWrite ? (each) => pin.mutate(each, { onError: fail }) : undefined}
          callHref={ui.callHref}
          search={search}
          copyOf={(each) => (agentsOwn(each) ? plainNamed(withoutChoices(each.text)) : each.text)}
          body={(each) => {
            const answer = agentsOwn(each);
            if (!answer) return undefined;
            return (
              <AnswerBody
                entry={{
                  text: withoutChoices(answer.text),
                  state: answer.state ?? 'done',
                  error: answer.error,
                }}
                renderText={(run) => (
                  <WithNamed text={run} workspaceId={ui.workspaceId} onOpen={ui.openNamed} />
                )}
              />
            );
          }}
          after={chat && <TypingLine people={chat.typing} />}
          foot={inline ? undefined : field}
        />
      )}
      {(inline || !ui.me) && field}
      {forwarding && <ForwardDialog {...forwarding} onClose={() => setForwarding(null)} />}
      {deleting && (
        <ConfirmDialog
          title="Nachricht löschen?"
          description="Sie verschwindet für alle in diesem Chat."
          confirmLabel="Löschen"
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            const each = deleting;
            setDeleting(null);
            remove.mutate(each, { onError: fail });
          }}
        />
      )}
    </section>
  );
}
