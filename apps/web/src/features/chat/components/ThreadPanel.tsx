import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import type { Attachment, ChatMessage, ChatThread } from '@slider/shared';
import {
  isPending,
  newPendingId,
  useCloudAgents,
  useDeleteChatMessage,
  useDiscardFailedSend,
  useEditChatMessage,
  useFailedSends,
  usePostChatMessage,
  useReactChatMessage,
  useSeenChatThread,
  useChatThread,
} from '@/lib/api';
import { isTextTarget } from '@/lib/dom';
import { pluralize } from '@/lib/format';
import { overlayOpen } from '@/lib/overlays';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { PanelPresence } from '@/components/motion';
import { SidePanel, SidePanelClose } from '@/components/side-panel';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { FileDropHint, useAttachments, useFileDrop } from '@/features/attachments';
import { useChat } from '../hooks/useChat';
import { useShownThread } from '../hooks/useShownThread';
import { Composer } from './Composer';
import { ForwardDialog } from './ForwardDialog';
import { MessageList } from './MessageList';

/** The thread: its message, the answers under it, the field – as the conversation beside it. */
function ThreadBody({ thread, onClose }: { thread: ChatThread; onClose: () => void }) {
  const ui = useChat();
  const { channelId, root } = thread;
  const workspaceId = ui.workspace.id;
  const channel = ui.channel(channelId);
  const cloudAgents = useCloudAgents(workspaceId);
  const post = usePostChatMessage(workspaceId, channelId, ui.me);
  const edit = useEditChatMessage(workspaceId, channelId);
  const remove = useDeleteChatMessage(workspaceId, channelId);
  const react = useReactChatMessage(workspaceId, channelId, ui.me);
  const discard = useDiscardFailedSend(workspaceId, channelId);
  const failedOf = useFailedSends();
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ChatMessage | null>(null);
  const [forwarding, setForwarding] = useState<{ message: ChatMessage; text: string } | null>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const attach = useAttachments({
    workspaceId,
    keep: `chat:thread:${root.id}`,
    onError: (text, again) =>
      ui.notify(text, 'danger', again && { label: 'Erneut versuchen', run: again }),
  });
  // Come from a search's hit: at that message.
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
  const fail = (error: Error) => ui.notify(error.message, 'danger');
  const send = (text: string, attachments: Attachment[]) =>
    post.mutate({ text, attachments, pendingId: newPendingId(), threadId: root.id });
  const lastOwn = thread.messages.findLast(
    (each) => !each.deleted && !isPending(each) && each.author?.id === ui.me.id,
  );
  return (
    <div
      {...drop.props}
      // A phone's sheet as the chat under it: its messages as wide, its field as far from the edge.
      className="relative flex min-h-0 flex-1 flex-col gap-3 px-4 pb-[calc(0.5rem+var(--app-foot))] [--app-foot:0px] max-md:px-2 max-md:[--app-foot:max(var(--bottom-nav-gap),var(--keyboard))]"
    >
      {drop.over && <FileDropHint />}
      <MessageList
        conversationId={root.id}
        threadOf={root.id}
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
        onSave={(message, text) =>
          edit.mutate({ id: message.id, text, before: message }, { onError: fail })
        }
        onDelete={setDeleting}
        moderate={channel?.canManage}
        onReact={
          canWrite
            ? (message, kind) => react.mutate({ before: message, kind }, { onError: fail })
            : undefined
        }
        failed={(message) => failedOf(message.id)?.reason}
        onRetry={(message) => {
          const again = failedOf(message.id);
          if (again) post.mutate({ ...again, pendingId: message.id });
        }}
        onDiscard={(message) => discard(message.id)}
        onForward={(message, text) => setForwarding({ message, text })}
        foot={
          canWrite && (
            <div ref={composerRef} className="shrink-0">
              <Composer
                // Kept in this browser: „Entwürfe“ lists conversations.
                conversationId={`thread:${root.id}`}
                label="Im Thread antworten"
                placeholder="Im Thread antworten"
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
          title="Nachricht löschen?"
          description="Sie verschwindet für alle in dieser Unterhaltung."
          confirmLabel="Löschen"
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            setDeleting(null);
            remove.mutate(deleting, { onError: fail });
          }}
        />
      )}
    </div>
  );
}

/**
 * „Im Thread antworten“: the thread under a message in the side panel beside its conversation
 * (`?thread=`), as a call or a profile. Esc or the caret closes it.
 */
export function ThreadPanel() {
  const ui = useChat();
  const { id, close } = useShownThread();
  const thread = useChatThread(ui.workspace.id, id);
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!id || event.key !== 'Escape' || event.defaultPrevented) return;
    if (isTextTarget(event.target) || overlayOpen()) return;
    event.preventDefault();
    close();
  });
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  if (!id) return <PanelPresence />;
  const answers = thread.data?.root.thread?.count ?? 0;
  return (
    <PanelPresence>
      {/* Its messages go on to the sheet's edge, under the field. */}
      <SidePanel aria-label="Thread" onClose={close} className="pb-0">
        <header className="page-head flex shrink-0 items-center py-4 pr-4 pl-2 max-md:pt-0 max-md:pl-4">
          <SidePanelClose label="Thread schließen (Esc)" onPress={close} />
          <div className="flex min-w-0 items-baseline gap-2 text-sm md:ml-auto">
            <h2 className="font-semibold text-foreground">Thread</h2>
            {answers > 0 && (
              <p className="truncate text-muted-foreground">
                {pluralize(answers, 'Antwort', 'Antworten')}
              </p>
            )}
          </div>
        </header>
        {thread.data ? (
          <ThreadBody key={thread.data.root.id} thread={thread.data} onClose={close} />
        ) : thread.isError ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle role="heading" aria-level={2}>
                Thread nicht gefunden
              </EmptyTitle>
              <EmptyDescription>{thread.error.message}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : null}
      </SidePanel>
    </PanelPresence>
  );
}
