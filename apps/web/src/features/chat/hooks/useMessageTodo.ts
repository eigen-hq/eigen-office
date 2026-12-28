import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { messageLine, type ChatMessage } from '@slider/shared';
import { draftTodo, useMessageToTodo, useTodos } from '@/lib/api';
import { CLOUD_TODO_PARAM, SIDE_PANEL_PARAMS } from '@/lib/routes';
import { useChat } from './useChat';
import { t } from '@/lib/i18n';

/** What a message's menu does with to-dos: makes it one, or opens the one made of it. */
export interface MessageTodo {
  /** The to-do made of a message, if there is one. */
  of: (messageId: string) => string | undefined;
  make: (message: ChatMessage) => void;
  open: (todoId: string) => void;
}

/** A to-do beside the page, in place of the panel open there. */
export function useOpenTodo() {
  const [, setParams] = useSearchParams();
  return (todoId: string) =>
    setParams((current) => {
      const after = new URLSearchParams(current);
      for (const each of SIDE_PANEL_PARAMS) after.delete(each);
      after.set(CLOUD_TODO_PARAM, todoId);
      return after;
    });
}

/**
 * „Als Aufgabe festlegen“: the message becomes a to-do in one's „Eingang“, its sender the author, title
 * and sub-tasks by the AI (`services/message-todo.ts`). There already – not dropped –, the menu opens
 * it beside the page instead. `threadId`: for the messages of that thread.
 */
export function useMessageTodo(channelId: string, threadId?: string): MessageTodo {
  const ui = useChat();
  const workspaceId = ui.workspace.id;
  const todos = useTodos(workspaceId).data;
  const { mutate } = useMessageToTodo(workspaceId);
  const queryClient = useQueryClient();
  const open = useOpenTodo();
  const made = useMemo(
    () =>
      new Map(
        (todos ?? []).flatMap((todo) =>
          todo.source?.kind === 'message' && todo.status !== 'canceled'
            ? [[todo.source.messageId, todo.id]]
            : [],
        ),
      ),
    [todos],
  );
  return {
    of: (messageId) => made.get(messageId),
    make: (message) => {
      const todo = {
        ...draftTodo(queryClient, workspaceId, {}),
        title: messageLine(message) || t('Nachricht'),
        createdBy: message.author,
        agent: message.agent,
        triage: true,
        source: {
          kind: 'message' as const,
          channelId,
          messageId: message.id,
          // The thread's first message stands in the conversation itself.
          ...(threadId && threadId !== message.id && { threadId }),
        },
      };
      mutate(
        { todo, messageId: message.id },
        {
          onError: (error) =>
            ui.notify(
              t('Nicht als Aufgabe festgelegt: {{message}}', { message: error.message }),
              'danger',
            ),
        },
      );
    },
    open,
  };
}
