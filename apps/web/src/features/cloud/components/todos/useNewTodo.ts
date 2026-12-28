import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { Attachment, Todo, TodoChange, TodoInput } from '@slider/shared';
import { changedTodo, draftTodo, useCloudAgents, useCreateTodo, useUpdateTodo } from '@/lib/api';
import { useCloud } from '../../hooks/useCloud';
import { t } from '@/lib/i18n';

/**
 * A new to-do in the panel beside the page before it is one: it stands on the page as what is set
 * and typed for it changes (the user, 2026-12-28), and is made with its title – under the id it has
 * here, so panel and row stay the same ones. `typed`: a title being typed, not kept yet – its row
 * says it at once.
 */
interface Writing {
  draft: Todo | null;
  /** Its panel shown before the address says so: the keyboard comes only within the press. */
  opening: boolean;
  /** Made, its panel still open: it goes once the lists have it. */
  made: boolean;
  typed: { id: string; title: string } | null;
}

const NONE = { draft: null, opening: false, made: false };
let writing: Writing = { ...NONE, typed: null };
const listeners = new Set<() => void>();
const set = (next: Partial<Writing>) => {
  writing = { ...writing, ...next };
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const useWriting = () => useSyncExternalStore(subscribe, () => writing);

/** The draft, and whether its panel comes ahead of the address. */
export const useTodoDraft = (): Omit<Writing, 'typed'> => useWriting();

/** One not made yet: what is set for it stays with it. */
export const isTodoDraft = (id: string) => writing.draft?.id === id && !writing.made;

/** The address names it. */
export const todoDraftOpened = () => set({ opening: false });

/** The lists have it: no draft any more. */
export const todoDraftListed = () => set(NONE);

/** A title as it is typed; `null`: kept, or left. */
export function typeTodoTitle(id: string, title: string | null) {
  if (writing.draft?.id === id && title !== null) set({ draft: { ...writing.draft, title } });
  else if (title !== null) set({ typed: { id, title } });
  else if (writing.typed?.id === id) set({ typed: null });
}

/** The lists' to-dos with what is being written: the draft on top, a title as typed. */
export function useTodosAsWritten(todos: Todo[] | undefined): Todo[] | undefined {
  const ui = useCloud();
  const { draft, typed } = useWriting();
  if (!todos) return todos;
  const said =
    typed && typed.title.trim()
      ? todos.map((todo) => (todo.id === typed.id ? { ...todo, title: typed.title } : todo))
      : todos;
  if (!draft || draft.workspaceId !== ui.workspace.id || todos.some((one) => one.id === draft.id))
    return said;
  // Set in its panel alone: no menu, no drag, nothing the server does not know yet.
  return [{ ...draft, title: draft.title.trim() || t('Neue Aufgabe'), canEdit: false }, ...said];
}

/** What a new one starts with, sets and becomes. */
export function useNewTodo() {
  const ui = useCloud();
  const queryClient = useQueryClient();
  const create = useCreateTodo(ui.workspace.id);
  const update = useUpdateTodo(ui.workspace.id);
  const agents = useCloudAgents(ui.workspace.id).data ?? [];
  const onError = (error: Error) => ui.notify(error.message, 'danger');
  /** Made, with a title; without one it stays a draft. */
  const make = () => {
    const { draft, made } = writing;
    const title = draft?.title.trim();
    if (!draft || !title || made) return;
    set({ made: true });
    create.mutate(
      {
        id: draft.id,
        title,
        description: draft.description,
        areaId: draft.areaId,
        projectId: draft.project?.id ?? null,
        milestoneId: draft.milestone?.id ?? null,
        status: draft.status,
        priority: draft.priority,
        assigneeIds: draft.assignees.map((each) => each.id),
        startOn: draft.startOn,
        dueOn: draft.dueOn,
        ...(draft.assigneeAgent && { assigneeAgentId: draft.assigneeAgent.id }),
      },
      { onError },
    );
    // What a new one cannot be given at once follows it.
    const files = draft.attachments ?? [];
    if (draft.blockedBy.length > 0 || files.length > 0)
      update.mutate(
        {
          id: draft.id,
          change: {
            ...(draft.blockedBy.length > 0 && { blockedBy: draft.blockedBy }),
            ...(files.length > 0 && { attachments: files.map((each) => each.id) }),
          },
          ...(files.length > 0 && { files }),
        },
        { onError },
      );
  };
  return {
    /** Another one begun: the one before is made if it has a title. Its id. */
    start: (input: Omit<TodoInput, 'title'>): string => {
      make();
      const draft = draftTodo(queryClient, ui.workspace.id, input);
      // Within the press: a phone opens its keyboard for the title only then.
      flushSync(() => set({ draft, opening: true, made: false }));
      return draft.id;
    },
    make,
    change: (change: TodoChange, files?: Attachment[]) => {
      const { draft, made } = writing;
      if (!draft || made) return;
      const agent = agents.find((each) => each.id === change.assigneeAgentId);
      set({
        draft: {
          ...changedTodo(queryClient, draft, change, files),
          ...(agent && { assigneeAgent: { id: agent.id, title: agent.title } }),
        },
      });
      if (change.title) make();
    },
    /** Its panel left: made with a title – the lists have it at once –, no draft either way. */
    leave: (id: string) => {
      if (writing.draft?.id !== id) return;
      make();
      set(NONE);
    },
    drop: () => set(NONE),
  };
}
