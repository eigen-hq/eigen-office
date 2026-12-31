import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  MAX_TODO_COMMENT,
  type Author,
  type Todo,
  type TodoActivity,
  type TodoPriority,
  type TodoStatus,
} from '@slider/shared';
import { PersonSimpleTaiChiIcon, TrashIcon } from '@phosphor-icons/react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { PanelBody } from '@/components/panel';
import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/components/user-avatar';
import { Composer } from '@/features/chat';
import { useAddTodoComment, useDeleteTodoComment, useTodoActivity } from '@/lib/api';
import { formatDateTime, formatDay, formatRelativeTime } from '@/lib/format';
import { PAGE_ROW_INSET, rowMarkClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';
import { useCloud } from '../../hooks/useCloud';
import { AgentAvatar } from '../AgentAvatar';
import { AnswerBody } from '../chat/ChatPanel';
import { WithNamed } from '../Named';
import { t } from '@/lib/i18n';
import { TODO_STATUS_LABELS, TODO_PRIORITY_LABELS } from '@/lib/labels';

/** What a change did, as a sentence after the one who did it. */
function changed(event: Extract<TodoActivity, { kind: 'event' }>, ownName: string) {
  const { from, to } = event;
  switch (event.field) {
    case 'status':
      return t('hat den Status auf „{{todoStatusLabels}}“ gesetzt', {
        todoStatusLabels: TODO_STATUS_LABELS[to as TodoStatus] ?? to,
      });
    case 'priority':
      return t('hat die Priorität auf „{{todoPriorityLabels}}“ gesetzt', {
        todoPriorityLabels: TODO_PRIORITY_LABELS[Number(to) as TodoPriority] ?? to,
      });
    case 'assignee':
      return to
        ? t('hat sie {{to}} zugeteilt', { to })
        : t('hat die Zuteilung an {{from}} aufgehoben', { from: from ?? t('jemanden') });
    case 'due':
      return to
        ? t('hat sie fällig am {{day}} gesetzt', { day: formatDay(`${to}T12:00:00`) })
        : t('hat das Fälligkeitsdatum entfernt');
    case 'project':
      return to
        ? t('hat sie ins Projekt „{{to}}“ verschoben', { to })
        : t('hat sie aus dem Projekt genommen');
    case 'area':
      return t('hat sie nach „{{to}}“ verschoben', { to: to ?? ownName });
    case 'parent':
      return to
        ? t('hat sie zur Unteraufgabe von {{to}} gemacht', { to })
        : t('hat sie von {{from}} gelöst', { from: from ?? t('ihrer Aufgabe') });
    case 'triage':
      if (to === 'returned') return t('hat sie abgelehnt und zurückgegeben');
      if (to === 'triage') return t('hat sie zurück in den Eingang gelegt');
      return to === 'declined' ? t('hat sie abgelehnt') : t('hat sie angenommen');
  }
}

/** One line of it: whose face, what is said, when – a row each, a long one goes on in the next. */
function ThreadRow({
  face,
  at,
  end,
  children,
}: {
  face: ReactNode;
  at: string;
  /** After the time. */
  end?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li
      className={cn(
        'flex gap-3 text-sm leading-9 text-muted-foreground pointer-coarse:leading-10',
        PAGE_ROW_INSET,
      )}
    >
      <span className={cn(rowMarkClass, 'my-0.5')}>{face}</span>
      <div className="min-w-0 flex-1 wrap-anywhere">{children}</div>
      <time
        dateTime={at}
        title={formatDateTime(at)}
        className="shrink-0 text-xs leading-[inherit] tabular-nums"
      >
        {formatRelativeTime(at)}
      </time>
      {end}
    </li>
  );
}

/**
 * „Aktivität“ of a to-do, as Linear's under an issue: who made it, every change since and what was
 * said – oldest first, open at its end as a chat –, under it the field to say something (Enter sends,
 * ⇧Enter a new line). Whoever sees it may say something; one's own comments one may delete.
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
  const body = useRef<HTMLDivElement>(null);
  // Opened, and with each one that comes: at its end.
  useLayoutEffect(() => {
    body.current?.scrollTo({ top: body.current.scrollHeight });
  }, [thread.length]);
  const faceOf = (who: Author | null, agent: { id: string } | null) =>
    agent ? (
      <AgentAvatar id={agent.id} />
    ) : who ? (
      <UserAvatar author={who} size="sm" />
    ) : (
      <PersonSimpleTaiChiIcon className="size-5" />
    );
  /** „Du hast …“, „Anna hat …“. */
  const sentence = (who: Author | null, agent: { title: string } | null, what: string) => {
    const you = !agent && who?.id === ui.userId;
    return (
      <>
        <span className="text-foreground">
          {you ? t('Du') : (agent?.title ?? who?.name ?? t('Jemand'))}
        </span>{' '}
        {you ? what.replace(/^hat /, 'hast ') : what}
      </>
    );
  };
  return (
    <>
      <PanelBody ref={body}>
        {/* A row and half the room around it each (`-my-0.5`), as a file's. */}
        <ol aria-label={t('Aktivität')} className="-my-0.5 flex flex-col">
          <ThreadRow face={faceOf(todo.createdBy, todo.agent)} at={todo.createdAt}>
            {sentence(todo.createdBy, todo.agent, t('hat die Aufgabe angelegt'))}
          </ThreadRow>
          {thread.map((item) =>
            item.kind === 'event' ? (
              <ThreadRow key={item.id} face={faceOf(item.actor, item.agent)} at={item.createdAt}>
                {sentence(item.actor, item.agent, changed(item, ui.ownFiles.name))}
              </ThreadRow>
            ) : (
              <ThreadRow
                key={item.id}
                face={faceOf(item.author, item.agent)}
                at={item.createdAt}
                end={
                  item.mine && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t('Kommentar löschen')}
                      title={t('Kommentar löschen')}
                      className="my-1 -ml-2"
                      onPress={() => setDeleting(item.id)}
                    >
                      <TrashIcon />
                    </Button>
                  )
                }
              >
                {sentence(item.author, item.agent, t('hat geschrieben'))}
                <div className="pb-2 text-sm text-foreground">
                  {/* An agent writes markdown and names files, as in its chat. */}
                  {item.agent ? (
                    <div className="flex flex-col gap-2">
                      <AnswerBody
                        entry={{ text: item.body, state: 'done' }}
                        renderText={(run) => <WithNamed text={run} workspaceId={ui.workspace.id} />}
                      />
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap">{item.body}</p>
                  )}
                </div>
              </ThreadRow>
            ),
          )}
        </ol>
      </PanelBody>
      <div className="shrink-0 px-3 pb-2">
        <Composer
          conversationId={`todo:${todo.id}`}
          keepDraft={false}
          rich={false}
          variant="inline"
          label={t('Kommentar')}
          placeholder={t('Kommentar schreiben …')}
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
      </div>
      {deleting && (
        <ConfirmDialog
          title={t('Kommentar löschen?')}
          description={t('Er verschwindet für alle, die die Aufgabe sehen.')}
          confirmLabel={t('Löschen')}
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            const id = deleting;
            setDeleting(null);
            remove.mutate(id, { onError: fail });
          }}
        />
      )}
    </>
  );
}
