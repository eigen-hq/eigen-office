import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { declinedTo, TAKEN_IN, type Todo } from '@slider/shared';
import { XCircleIcon } from '@phosphor-icons/react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useDeclineTodo, useUpdateTodo } from '@/lib/api';
import { useCloud } from '../../hooks/useCloud';

/** Why one declines, said politely: a press puts it into the field, to be sent or gone on with. */
const REASONS: readonly [string, string][] = [
  ['Keine Zeit', 'Das schaffe ich zurzeit leider nicht.'],
  ['Nicht zuständig', 'Dafür bin ich leider nicht die richtige Person.'],
  ['Angaben fehlen', 'Mir fehlen noch Angaben, um damit anfangen zu können.'],
  ['Nicht nötig', 'Aus meiner Sicht ist das im Moment nicht nötig.'],
];

/** The reason for those that go back to who wrote them – they read it, so there must be one. */
function DeclineDialog({
  todos,
  onDecline,
  onClose,
}: {
  /** At least one that goes back. */
  todos: readonly Todo[];
  onDecline: (reason: string) => void;
  onClose: () => void;
}) {
  const ui = useCloud();
  const formId = useId();
  const [reason, setReason] = useState('');
  const [first] = todos;
  const writers = new Set(
    todos.flatMap((todo) => {
      const writer = declinedTo(todo, ui.userId);
      return writer ? [writer.name] : [];
    }),
  );
  const to = [...writers].join(', ');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (reason.trim()) onDecline(reason.trim());
  };
  return (
    <ConfirmDialog
      onClose={onClose}
      title={
        todos.length === 1 && first
          ? `„${first.title}“ ablehnen?`
          : `${todos.length} Aufgaben ablehnen?`
      }
      description={
        writers.size > 1
          ? `Sie gehen mit deiner Begründung zurück in den Eingang von ${to}.`
          : `Mit deiner Begründung geht sie zurück in den Eingang von ${to}.`
      }
      tone="primary"
      confirmLabel="Ablehnen"
      confirmIcon={XCircleIcon}
      form={formId}
      confirmDisabled={!reason.trim()}
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          {REASONS.map(([label, words]) => (
            <Button key={label} variant="outline" size="sm" onPress={() => setReason(words)}>
              {label}
            </Button>
          ))}
        </div>
        <Textarea
          aria-label="Begründung"
          placeholder="Begründung …"
          value={reason}
          maxLength={2000}
          onChange={(event) => setReason(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }}
        />
      </form>
    </ConfirmDialog>
  );
}

/**
 * Out of the „Eingang“ (the user, 2026-12-24), the same by a swipe, the menu, the panel and for
 * several picked: „Annehmen“ puts it into the backlog; „Ablehnen“ gives what a person wrote back to
 * them with a reason (asked for), anything else is „Verworfen“ at once. Show `dialog` where it is used.
 */
export function useTodoTriage(): {
  accept: (todos: readonly Todo[]) => void;
  decline: (todos: readonly Todo[]) => void;
  /** Declining it asks for the reason first. */
  asks: (todo: Todo) => boolean;
  dialog: ReactNode;
} {
  const ui = useCloud();
  const update = useUpdateTodo(ui.workspace.id);
  const refuse = useDeclineTodo(ui.workspace.id);
  const [asking, setAsking] = useState<readonly Todo[] | null>(null);
  const fail = (error: Error) => ui.notify(error.message, 'danger');
  const asks = (todo: Todo) => declinedTo(todo, ui.userId) !== null;
  const send = async (todos: readonly Todo[], reason?: string) => {
    const done = await Promise.all(
      todos.map((todo) =>
        refuse
          .mutateAsync({ id: todo.id, userId: ui.userId, ...(asks(todo) && { reason }) })
          .then((now) => ({ was: todo, now }))
          .catch((error: Error) => fail(error)),
      ),
    );
    const went = done.filter((each) => !!each);
    // Where it went does not show here: the filter hides „Verworfen“, another's Eingang is theirs.
    const dropped = went.filter(({ now }) => !now.triage);
    const back = went.length - dropped.length;
    const [one] = went;
    if (!one) return;
    const text =
      went.length > 1
        ? `${went.length} Aufgaben abgelehnt`
        : back
          ? `Zurück an ${one.now.assignee?.name ?? 'den Autor'}`
          : 'Verworfen';
    if (!dropped.length) return ui.notify(text);
    ui.notify(text, 'neutral', {
      label: 'Rückgängig',
      run: () => {
        for (const { was } of dropped)
          update
            .mutateAsync({ id: was.id, change: { triage: true, status: was.status } })
            .catch(fail);
      },
    });
  };
  return {
    accept: (todos) => {
      for (const todo of todos) update.mutateAsync({ id: todo.id, change: TAKEN_IN }).catch(fail);
    },
    decline: (todos) => {
      if (todos.some(asks)) setAsking(todos);
      else void send(todos);
    },
    asks,
    dialog: asking && (
      <DeclineDialog
        todos={asking}
        onClose={() => setAsking(null)}
        onDecline={(reason) => {
          setAsking(null);
          void send(asking, reason);
        }}
      />
    ),
  };
}
