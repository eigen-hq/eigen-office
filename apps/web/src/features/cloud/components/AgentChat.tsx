import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type {
  AccountAuthor,
  Attachment,
  ChatMessage,
  CloudAgentChat,
  CloudAgentDetail,
} from '@slider/shared';
import {
  tellTypingInCloudAgent,
  useDeleteAgentMessage,
  useEditAgentMessage,
  useMe,
  useMessageCloudAgent,
  usePinAgentMessage,
  usePlaceAgentMessage,
  useReactAgentMessage,
} from '@/lib/api';
import { draftKeys } from '@/lib/drafts';
import { routes } from '@/lib/routes';
import { BarFiles, FileDropHint, useFileDrop } from '@/features/attachments';
import { AnswerBody } from './chat/ChatPanel';
import {
  ForwardDialog,
  LOG_UNDER_TABS,
  MessageList,
  PinnedLines,
  pinnedOf,
  ReplyBar,
  TypingLine,
} from '@/features/chat';
import { useCloud, type CloudUi } from '../hooks/useCloud';
import { withoutChoices } from '../lib/choices';
import { plainNamed, type Named } from '../lib/named';
import { useAgentAttachments } from '../hooks/useAgentAttachments';
import { AgentComposer } from './AgentComposer';
import { useShownCall } from './CallPanel';
import { WithNamed } from './Named';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { said, t } from '@/lib/i18n';

/** Opens what an answer named in Cloud: a file shows its details beside, the rest is gone to. */
function useOpenNamed(cloud: CloudUi) {
  const navigate = useNavigate();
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

/** What the chat needs of Cloud: a named file opens beside, a call over the page. */
function useChatPlace() {
  const cloud = useCloud();
  const shownCall = useShownCall();
  const openNamed = useOpenNamed(cloud);
  const me = useMe().data?.viewer.author ?? null;
  return {
    workspaceId: cloud.workspace.id,
    me,
    notify: cloud.notify,
    callHref: shownCall.href,
    openNamed,
  };
}

/** An agent's chat names nobody. */
const NO_PEOPLE: [] = [];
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
  autoFocus,
  search,
}: {
  agent: CloudAgentDetail;
  chat: CloudAgentChat | null;
  /** The field focused as it shows – by default only in an empty chat. */
  autoFocus?: boolean;
  /** The chat's search: only the messages it finds, marked (`lib/chat-search.ts`). */
  search?: { query: string; clear: () => void };
}) {
  const ui = useChatPlace();
  const chatId = chat?.id ?? agent.id;
  const message = useMessageCloudAgent(ui.workspaceId, agent.id);
  const place = usePlaceAgentMessage(ui.workspaceId, agent.id);
  const edit = useEditAgentMessage(chatId, place);
  const remove = useDeleteAgentMessage(chatId, place);
  // Not loaded yet: nobody, so the hooks have an author.
  const author: AccountAuthor = ui.me ?? { id: '', name: '', type: 'owner', color: 'blue' };
  const react = useReactAgentMessage(chatId, author, place);
  const pin = usePinAgentMessage(chatId, author, place);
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
  const messages = chat?.messages ?? [];
  const byId = new Map(messages.map((each) => [each.id, each]));
  const canWrite = agent.canWrite;
  const fail = (error: Error) => ui.notify(error.message, 'danger');
  const send = (text: string, attachments: Attachment[] = []) => {
    const replyTo = replying?.id;
    setReplying(null);
    const sent = message.mutateAsync({ text, attachments, chatId, replyTo }).then(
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
  // The files on the message being written – also those dropped anywhere on the chat.
  const attach = useAgentAttachments(
    ui.workspaceId,
    chat ? draftKeys.agent(agent.id, chat.id) : undefined,
  );
  const drop = useFileDrop(canWrite ? attach : undefined, toField);
  const lastOwn = ui.me
    ? messages.findLast(
        (each) => !each.deleted && each.role === 'user' && each.author?.id === ui.me?.id,
      )
    : undefined;
  const field = canWrite ? (
    <div ref={composerRef} className="flex shrink-0 flex-col gap-1.5">
      {replying && <ReplyBar message={replying} onCancel={() => setReplying(null)} />}
      <AgentComposer
        placeholder={t('Nachricht an {{title}}', { title: agent.title })}
        autoFocus={autoFocus ?? !chat}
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
        filesInBar
        onTyping={chat ? () => tellTypingInCloudAgent(agent.id, chat.id) : undefined}
        onEditLast={lastOwn ? () => setEditing(lastOwn.id) : undefined}
        onSend={send}
      />
    </div>
  ) : (
    <p className="shrink-0 rounded-lg bg-background text-xs text-muted-foreground">
      {t('Hier schreiben Mitglieder und Admins des Workspace. Du liest mit.')}
    </p>
  );
  return (
    <section
      aria-label={t('Chat')}
      {...drop.props}
      className="relative flex min-h-0 min-w-0 flex-1 flex-col gap-3"
    >
      {drop.over && <FileDropHint />}
      {canWrite && <BarFiles files={attach} />}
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
          // Shared, several write in it: there it says who.
          twoOnly={agent.shared ? undefined : 'agent'}
          messages={messages}
          readSeq={readSeq}
          me={ui.me}
          people={NO_PEOPLE}
          editing={editing}
          older={NO_OLDER}
          className={LOG_UNDER_TABS}
          onEditing={setEditing}
          onSave={(each, text) =>
            edit.mutate({ id: each.id, text, before: each }, { onError: fail })
          }
          onDelete={setDeleting}
          readOnly={!canWrite}
          onReact={
            canWrite
              ? (each, kind, on) => react.mutate({ before: each, kind, on }, { onError: fail })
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
                  error: answer.error && said(answer.error),
                }}
                renderText={(run) => (
                  <WithNamed text={run} workspaceId={ui.workspaceId} onOpen={ui.openNamed} />
                )}
              />
            );
          }}
          after={chat && <TypingLine people={chat.typing} />}
          foot={field}
        />
      )}
      {!ui.me && field}
      {forwarding && <ForwardDialog {...forwarding} onClose={() => setForwarding(null)} />}
      {deleting && (
        <ConfirmDialog
          title={t('Nachricht löschen?')}
          description={t('Sie verschwindet für alle in diesem Chat.')}
          confirmLabel={t('Löschen')}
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
