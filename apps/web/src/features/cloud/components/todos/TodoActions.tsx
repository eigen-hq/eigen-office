import { useState, type ReactNode } from 'react';
import type { Todo } from '@slider/shared';
import { useDeleteTodos } from '@/lib/api';
import { withCount } from '@/lib/format';
import { useCloud } from '../../hooks/useCloud';
import type { CloudPicks } from '../CloudPage';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { TrashIcon } from '@phosphor-icons/react';

/**
 * „Aufgabe löschen?“ – asked the same for one (its menu) and for several picked together. Their
 * rows are gone at once: the toast says how it went.
 */
function DeleteTodosDialog({ todos, onClose }: { todos: readonly Todo[]; onClose: () => void }) {
  const ui = useCloud();
  const remove = useDeleteTodos(ui.workspace.id);
  const [first] = todos;
  const single = todos.length === 1 && first;
  return (
    <ConfirmDialog
      onClose={onClose}
      title={single ? `„${first.title}“ löschen?` : `${todos.length} Aufgaben löschen?`}
      description={
        single ? (
          'Die Aufgabe ist dann für alle weg.'
        ) : (
          <div className="flex flex-col gap-2">
            <ul className="flex flex-col gap-0.5 text-foreground">
              {todos.map((todo) => (
                <li key={todo.id} className="truncate">
                  „{todo.title}“
                </li>
              ))}
            </ul>
            <span>Sie sind dann für alle weg.</span>
          </div>
        )
      }
      confirmLabel="Löschen"
      confirmIcon={TrashIcon}
      onConfirm={() => {
        onClose();
        remove.mutateAsync(todos.map((todo) => todo.id)).then(
          () =>
            ui.notify(single ? `„${first.title}“ gelöscht` : `${todos.length} Aufgaben gelöscht`),
          (error: Error) => ui.notify(error.message, 'danger'),
        );
      }}
    />
  );
}

/**
 * A to-do's actions, as an agent's (`AgentActions`): „Löschen“ for who may change it. As the ⋯ of
 * its open panel (`button`) and at `contextAt` for a right click on its tile or row. Nothing for
 * who may not – the browser's own menu then.
 */
export function TodoActions({
  todo,
  button = false,
  contextAt = null,
  onContextClose,
}: {
  todo: Todo;
  button?: boolean;
  contextAt?: { x: number; y: number } | null;
  onContextClose?: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  if (!todo.canEdit) return null;
  const actions: MenuAction[] = [
    { label: 'Löschen', icon: <TrashIcon />, tone: 'danger', onSelect: () => setDeleting(true) },
  ];
  return (
    <>
      {button && <ActionMenu label="Mehr zur Aufgabe" actions={actions} />}
      {contextAt && onContextClose && (
        <ActionContextMenu
          label={`Aktionen für „${todo.title}“`}
          actions={actions}
          at={contextAt}
          onClose={onContextClose}
        />
      )}
      {deleting && <DeleteTodosDialog todos={[todo]} onClose={() => setDeleting(false)} />}
    </>
  );
}

/**
 * To-dos picked together on a list of them, as agents are (`useAgentPicks`): what the page picks
 * (`usePagePicks`) and what can be done with them – „Löschen“, for those one may change.
 * `todos`: those shown, in their order. Show `dialog` on the page.
 */
export function useTodoPicks(todos: readonly Todo[]): { picks: CloudPicks; dialog: ReactNode } {
  const [deleting, setDeleting] = useState<readonly Todo[] | null>(null);
  const pickedOf = (ids: readonly string[]) => todos.filter((todo) => ids.includes(todo.id));
  return {
    picks: {
      ids: todos.map((todo) => todo.id),
      label: 'Ausgewählte Aufgaben',
      // One picked is open beside the page: what can be done with it stands there.
      beside: true,
      actions: (ids) => {
        const picked = pickedOf(ids);
        const deletable = picked.filter((todo) => todo.canEdit);
        return [
          {
            label: withCount('Löschen', deletable.length, picked.length),
            icon: <TrashIcon />,
            tone: 'danger',
            disabled: deletable.length === 0,
            onSelect: () => setDeleting(deletable),
          },
        ];
      },
      // As for files: ⌫ only when all of them are one's to delete.
      remove: (ids) => {
        const picked = pickedOf(ids);
        return picked.length > 0 && picked.every((todo) => todo.canEdit)
          ? () => setDeleting(picked)
          : undefined;
      },
    },
    dialog: deleting && <DeleteTodosDialog todos={deleting} onClose={() => setDeleting(null)} />,
  };
}
