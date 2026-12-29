import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import type { Attachment, ChatMessage, ChatThread } from '@slider/shared';
import { ListChecksIcon } from '@phosphor-icons/react';
import {
  isPending,
  newPendingId,
  useCloudAgents,
  useChangeChatMessage,
  useDiscardFailedSend,
  useFailedSends,
  usePostChatMessage,
  useSeenChatThread,
  useChatThread,
} from '@/lib/api';
import { pluralize } from '@/lib/format';
import { useEscapeToClose } from '@/hooks/use-escape-to-close';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { PanelPresence } from '@/components/motion';
import { PanelBody, PanelHead, PanelNote, PanelTool } from '@/components/panel';
import { SidePanel } from '@/components/side-panel';
import { FileDropHint, useAttachments, useFileDrop } from '@/features/attachments';
import { useChat } from '../hooks/useChat';
import { useMessageTodo, useOpenTodo } from '../hooks/useMessageTodo';
import { useShownThread } from '../hooks/useShownThread';
import { Composer } from './Composer';
import { ForwardDialog } from './ForwardDialog';
import { MessageList } from './MessageList';
import { t } from '@/lib/i18n';

/** The thread: its message, the answers under it, the field – as the conversation beside it. */
function ThreadBody({ thread, onClose }: { thread: ChatThread; onClose: () => void }) {
  const ui = useChat();
  const { channelId, root } = thread;
  const workspaceId = ui.workspace.id;
  const channel = ui.channel(channelId);
  const cloudAgents = useCloudAgents(workspaceId);
  const post = usePostChatMessage(workspaceId, channelId, ui.me);
  const change = useChangeChatMessage(workspaceId, channelId, ui.me);
  const discard = useDiscardFailedSend(workspaceId, channelId);
  const todo = useMessageTodo(channelId, root.id);
  const failedOf = useFailedSends();
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ChatMessage | null>(null);
  const [forwarding, setForwarding] = useState<{ message: ChatMessage; text: string } | null>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const attach = useAttachments({
    workspaceId,
    keep: `chat:thread:${root.id}`,
    onError: (text, again) =>
      ui.notify(text, 'danger', again && { label: t('Erneut versuchen'), run: again }),
  });
  // Come from a to-do made of an answer here: at that message.
  const found = (useLocation().state as { message?: string } | null)?.message;
  const messages = useMemo(() => [root, ...thread.messages], [root, thread.messages]);
  const { agentPath } = ui;
  const named = useMemo(
    () =>
      (cloudAgents.data ?? []).map((agent) => ({ title: agent.title, to: agentPath(agent.id) })),
    [cloudAgents.data, agentPath],
  );
  // Open, its answers are no news any more – those that come while it is, too.
  const seen = useSeenChatThread(workspaceId);
  useEffect(() => seen(channelId, root.id), [seen, channelId, root.id, thread.messages.length]);

  const canWrite = Boolean(channel?.canWrite) && !root.deleted;
  const drop = useFileDrop(canWrite ? attach : undefined, () =>
    composerRef.current?.querySelector<HTMLElement>('[contenteditable="true"]')?.focus(),
  );
  const send = (text: string, attachments: Attachment[]) =>
    post.mutate({ text, attachments, pendingId: newPendingId(), threadId: root.id });
  const lastOwn = thread.messages.findLast(
    (each) => !each.deleted && !isPending(each) && each.author?.id === ui.me.id,
  );
  return (
    <div
      {...drop.props}
      // Messages and field level with the head's words, on a phone's sheet too.
      className="relative mt-1 flex min-h-0 flex-1 flex-col gap-3 px-4 pb-[calc(0.5rem+var(--app-foot))] [--app-foot:0px] max-md:[--app-foot:max(var(--bottom-nav-gap),var(--keyboard))]"
    >
      {drop.over && <FileDropHint />}
      <MessageList
        conversationId={root.id}
        threadOf={root.id}
        twoOnly={channel?.kind === 'direct' ? 'person' : undefined}
        focusId={found}
        messages={messages}
        // No „Neu“ line: what is new here is said in the conversation.
        readSeq={Number.MAX_SAFE_INTEGER}
        me={ui.me}
        people={ui.home?.people ?? []}
        agents={named}
        editing={editing}
        older={{ more: false, loading: false, load: () => {} }}
        onEditing={setEditing}
        onSave={change.edit}
        unsentToo
        onDelete={setDeleting}
        moderate={channel?.canManage}
        onReact={canWrite ? change.react : undefined}
        failed={(message) => failedOf(message.id)?.reason}
        onRetry={(message) => {
          const again = failedOf(message.id);
          if (again) post.mutate({ ...again, pendingId: message.id });
        }}
        onDiscard={(message) => discard(message.id)}
        onForward={(message, text) => setForwarding({ message, text })}
        todo={todo}
        foot={
          canWrite && (
            <div ref={composerRef} className="flex shrink-0 flex-col gap-1.5">
              <Composer
                // Kept in this browser: „Entwürfe“ lists conversations.
                conversationId={`thread:${root.id}`}
                label={t('Im Thread antworten')}
                placeholder={t('Im Thread antworten')}
                people={(ui.home?.people ?? []).filter((person) => person.id !== ui.me.id)}
                onSend={send}
                everyone
                ownEmoji
                attach={attach}
                onEditLast={lastOwn ? () => setEditing(lastOwn.id) : undefined}
                onEscape={onClose}
              />
            </div>
          )
        }
      />
      {forwarding && <ForwardDialog {...forwarding} onClose={() => setForwarding(null)} />}
      {deleting && (
        <ConfirmDialog
          title={t('Nachricht löschen?')}
          description={t('Sie verschwindet für alle in dieser Unterhaltung.')}
          confirmLabel={t('Löschen')}
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            setDeleting(null);
            change.remove(deleting);
          }}
        />
      )}
    </div>
  );
}

/**
 * „Im Thread antworten“: the thread under a message in the side panel beside its conversation
 * (`?thread=`), as a call or a profile. Esc or ✕ closes it.
 */
export function ThreadPanel() {
  const ui = useChat();
  const { id, close } = useShownThread();
  const thread = useChatThread(ui.workspace.id, id);
  // Come from a to-do made of an answer here, whose place it took: back to it.
  const from = (useLocation().state as { todo?: string } | null)?.todo;
  const openTodo = useOpenTodo();
  useEscapeToClose(!!id, close);
  // It slides in once what it shows is there, as a file's.
  if (!id || thread.isPending) return <PanelPresence loading={!!id} />;
  const answers = thread.data?.root.thread?.count ?? 0;
  return (
    <PanelPresence>
      {/* Its messages go on to the sheet's edge, under the field. */}
      <SidePanel aria-label={t('Thread')} onClose={close} className="pb-0">
        <PanelHead
          title={
            answers > 0
              ? t('Thread | {{amount}}', {
                  amount: pluralize(answers, t('Antwort'), t('Antworten')),
                })
              : t('Thread')
          }
          closeLabel={t('Thread schließen (Esc)')}
          onClose={close}
        >
          {from && (
            <PanelTool label={t('Zurück zur Aufgabe')} apart onPress={() => openTodo(from)}>
              <ListChecksIcon />
            </PanelTool>
          )}
        </PanelHead>
        {thread.data ? (
          <ThreadBody key={thread.data.root.id} thread={thread.data} onClose={close} />
        ) : thread.isError ? (
          <PanelBody>
            <PanelNote>{thread.error.message}</PanelNote>
          </PanelBody>
        ) : null}
      </SidePanel>
    </PanelPresence>
  );
}
