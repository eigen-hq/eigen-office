import { useState } from 'react';
import { Link } from 'react-router';
import {
  CONVERSATION_AGENT_TAG,
  MAX_TODO_COMMENT,
  TODO_PRIORITY_LABELS,
  TODO_STATUS_LABELS,
  type Todo,
  type TodoActivity,
  type TodoPriority,
  type TodoStatus,
} from '@slider/shared';
import { RobotIcon, TrashIcon } from '@phosphor-icons/react';
import { ActionMenu } from '@/components/action-menu';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { UserAvatar } from '@/components/user-avatar';
import { Composer } from '@/features/chat';
import { canCreateDecks } from '@/features/workspaces';
import {
  useAddTodoComment,
  useCloudAgents,
  useDeleteTodoComment,
  useTodoActivity,
} from '@/lib/api';
import { formatDay, formatRelativeTime } from '@/lib/format';
import { routes } from '@/lib/routes';
import { useCloud } from '../../hooks/useCloud';
import { OWN_AGENT } from '../../lib/agents';
import { AgentAvatar } from '../AgentAvatar';
import { AnswerBody } from '../chat/ChatPanel';
import { WithNamed } from '../Named';

/** What a change did, as a sentence after the one who did it. */
function changed(event: Extract<TodoActivity, { kind: 'event' }>, ownName: string) {
  const { from, to } = event;
  switch (event.field) {
    case 'status':
      return `hat den Status auf „${TODO_STATUS_LABELS[to as TodoStatus] ?? to}“ gesetzt`;
    case 'priority':
      return `hat die Priorität auf „${TODO_PRIORITY_LABELS[Number(to) as TodoPriority] ?? to}“ gesetzt`;
    case 'assignee':
      return to
        ? `hat sie ${to} zugeteilt`
        : `hat die Zuteilung an ${from ?? 'jemanden'} aufgehoben`;
    case 'due':
      return to
        ? `hat sie fällig am ${formatDay(`${to}T12:00:00`)} gesetzt`
        : 'hat das Fälligkeitsdatum entfernt';
    case 'project':
      return to ? `hat sie ins Projekt „${to}“ verschoben` : 'hat sie aus dem Projekt genommen';
    case 'area':
      return `hat sie nach „${to ?? ownName}“ verschoben`;
    case 'parent':
      return to
        ? `hat sie zur Unteraufgabe von ${to} gemacht`
        : `hat sie von ${from ?? 'ihrer Aufgabe'} gelöst`;
    case 'triage':
      if (to === 'returned') return 'hat sie abgelehnt und zurückgegeben';
      if (to === 'triage') return 'hat sie zurück in den Eingang gelegt';
      return to === 'declined' ? 'hat sie abgelehnt' : 'hat sie angenommen';
  }
}

/**
 * The agents one may call here with `@` – as the server's `callableOn`: an area's those shared in
 * it (all who see the to-do read the answer), one's own one's private ones. „Agent“ first: the one
 * given it, else its area's or one's own (made when first called).
 */
function useCallable(todo: Todo) {
  const ui = useCloud();
  const agents = useCloudAgents(ui.workspace.id).data ?? [];
  if (!todo.canEdit || !canCreateDecks(ui.workspace.role)) return [];
  const callable = agents.filter(
    (agent) =>
      !agent.conversation &&
      (todo.areaId ? agent.shared && agent.areaId === todo.areaId : agent.mine && !agent.shared),
  );
  const given = callable.find((agent) => agent.id === todo.assigneeAgent?.id);
  const standingId = given?.id ?? ui.home?.agentIds?.[todo.areaId ?? OWN_AGENT] ?? null;
  // One's own shared with others is not called on one's own to-dos.
  const standing =
    given || !agents.some((agent) => agent.id === standingId && !callable.includes(agent));
  return [
    ...(standing ? [{ id: standingId, name: CONVERSATION_AGENT_TAG, here: true }] : []),
    ...callable
      .filter(
        (agent) =>
          agent.id !== standingId &&
          agent.named &&
          agent.title.trim().toLowerCase() !== CONVERSATION_AGENT_TAG.toLowerCase(),
      )
      .map((agent) => ({ id: agent.id, name: agent.title })),
  ];
}

/** The agents at this to-do right now, those that wait for one's yes and those that failed. */
function AgentsAtWork({ todo }: { todo: Todo }) {
  const ui = useCloud();
  const agents = useCloudAgents(ui.workspace.id).data ?? [];
  return agents.map((agent) => {
    const order = agent.orders.find(
      (each) => each.from?.kind === 'todo' && each.from.todoId === todo.id,
    );
    const does =
      order?.state === 'working'
        ? `arbeitet${order.doing ? ` | ${order.doing}` : ' …'}`
        : order?.state === 'waiting'
          ? 'wartet auf deine Bestätigung'
          : order?.state === 'failed' || order?.state === 'interrupted'
            ? 'konnte nicht fertig arbeiten'
            : null;
    if (!order || !does) return null;
    return (
      <li key={agent.id} className="text-xs text-muted-foreground" aria-live="polite">
        {/* Its chat for this to-do: what it does, why it failed, what it asks. */}
        <Link
          to={routes.cloudAgent(ui.workspace.id, agent.id, order.id)}
          className="flex items-center gap-2"
        >
          <AgentAvatar id={agent.id} />
          <span className="min-w-0 truncate">
            <span className="font-medium text-foreground">{agent.title}</span> {does}
          </span>
        </Link>
      </li>
    );
  });
}

/**
 * A to-do's thread, as Linear's under an issue: who made it, every change since and what was
 * said – oldest first –, the field to say something at its foot (Enter sends, ⇧Enter a new line).
 * Whoever sees it may say something; one's own comments are deleted from their „…“. An agent called
 * with `@` answers in it.
 */
export function TodoThread({
  todo,
  onClose,
}: {
  todo: Todo;
  /** Esc in the field closes the panel, as from its others (the field keeps its keys). */
  onClose: () => void;
}) {
  const ui = useCloud();
  const thread = useTodoActivity(ui.workspace.id, todo.id).data ?? [];
  const add = useAddTodoComment(ui.workspace.id, todo.id);
  const remove = useDeleteTodoComment(ui.workspace.id, todo.id);
  const agents = useCallable(todo);
  const [deleting, setDeleting] = useState<string | null>(null);
  const fail = (error: Error) => ui.notify(error.message, 'danger');
  const maker = todo.agent?.title ?? todo.createdBy?.name ?? 'Jemand';
  return (
    <section aria-label="Aktivität" className="flex flex-col gap-3 border-t border-border pt-3">
      <ol className="flex flex-col gap-3">
        <li className="flex items-center gap-2 text-xs text-muted-foreground">
          {todo.createdBy ? (
            <UserAvatar author={todo.createdBy} size="sm" nativeTitle={false} />
          ) : (
            <RobotIcon className="size-4 shrink-0" />
          )}
          <span className="min-w-0">
            <span className="font-medium text-foreground">{maker}</span> hat die Aufgabe angelegt |{' '}
            {formatRelativeTime(todo.createdAt)}
          </span>
        </li>
        {thread.map((item) => {
          const who = item.kind === 'event' ? item.actor : item.author;
          const name = item.agent?.title ?? who?.name ?? 'Jemand';
          const face = item.agent ? (
            <AgentAvatar id={item.agent.id} />
          ) : !who ? (
            <RobotIcon className="size-4 shrink-0" />
          ) : (
            <UserAvatar author={who} size="sm" nativeTitle={false} />
          );
          if (item.kind === 'event')
            return (
              <li key={item.id} className="flex items-center gap-2 text-xs text-muted-foreground">
                {face}
                <span className="min-w-0">
                  <span className="font-medium text-foreground">{name}</span>{' '}
                  {changed(item, ui.ownFiles.name)} | {formatRelativeTime(item.createdAt)}
                </span>
              </li>
            );
          return (
            <li key={item.id} className="flex flex-col gap-1">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                {face}
                <span className="font-medium text-foreground">{name}</span>
                <span>{formatRelativeTime(item.createdAt)}</span>
                {item.mine && (
                  <ActionMenu
                    className="ml-auto"
                    label="Mehr zum Kommentar"
                    triggerSize="icon-xs"
                    actions={[
                      {
                        label: 'Löschen',
                        icon: <TrashIcon />,
                        tone: 'danger',
                        onSelect: () => setDeleting(item.id),
                      },
                    ]}
                  />
                )}
              </div>
              {/* An agent writes markdown and names files, as in its chat. */}
              {item.agent ? (
                <div className="flex flex-col gap-2 pl-8">
                  <AnswerBody
                    entry={{ text: item.body, state: 'done' }}
                    renderText={(run) => <WithNamed text={run} workspaceId={ui.workspace.id} />}
                  />
                </div>
              ) : (
                <p className="pl-8 text-sm whitespace-pre-wrap">{item.body}</p>
              )}
            </li>
          );
        })}
        <AgentsAtWork todo={todo} />
      </ol>
      {deleting && (
        <ConfirmDialog
          title="Kommentar löschen?"
          description="Er verschwindet für alle, die die Aufgabe sehen."
          confirmLabel="Löschen"
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            const id = deleting;
            setDeleting(null);
            remove.mutate(id, { onError: fail });
          }}
        />
      )}
      <Composer
        conversationId={`todo:${todo.id}`}
        keepDraft={false}
        rich={false}
        variant="inline"
        label="Kommentar"
        placeholder={
          agents.length > 0
            ? 'Kommentar schreiben, @ ruft einen Agenten …'
            : 'Kommentar schreiben …'
        }
        people={[]}
        agents={agents}
        maxLength={MAX_TODO_COMMENT}
        focusOnOpen={false}
        typeInto={false}
        onEscape={onClose}
        onSend={(body) =>
          add.mutateAsync(body).then(
            () => true,
            (error: Error) => {
              fail(error);
              return false;
            },
          )
        }
      />
    </section>
  );
}
