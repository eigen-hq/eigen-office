import { useState } from 'react';
import {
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
import { useAddTodoComment, useDeleteTodoComment, useTodoActivity } from '@/lib/api';
import { formatDay, formatRelativeTime } from '@/lib/format';
import { useCloud } from '../../hooks/useCloud';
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
 * A to-do's thread, as Linear's under an issue: who made it, every change since and what was
 * said – oldest first –, the field to say something at its foot (Enter sends, ⇧Enter a new line).
 * Whoever sees it may say something; one's own comments are deleted from their „…“.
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
        placeholder="Kommentar schreiben …"
        people={[]}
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
