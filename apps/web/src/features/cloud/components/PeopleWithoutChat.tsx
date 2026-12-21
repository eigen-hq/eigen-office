import type { Key } from 'react-aria-components';
import { useNavigate } from 'react-router';
import type { AccountAuthor } from '@slider/shared';
import { PersonFace, useSenderOrNull } from '@/features/sender';
import { FieldSeparator } from '@/components/ui/field';
import { GridListHeader, GridListSection } from '@/components/ui/grid-list';
import { useOpenSenderDirect } from '@/lib/api';
import { pageRowClass, pageRowsClass, rowMarkClass } from '@/lib/page-row';
import { openRowClass } from '@/lib/selection-classes';
import { cn } from '@/lib/utils';
import { useCloud } from '../hooks/useCloud';
import { motion } from 'motion/react';
import { MovingGridListItem, useSlide } from '@/components/motion';
import { conversationOf, type Chat } from './ChatActions';

/** A person's row among the chats' (no chat has such an id). */
const PERSON_ROW = 'person:';
export const personRowId = (userId: string) => `${PERSON_ROW}${userId}`;

/**
 * A direct chat nobody wrote in yet: no chat to list (the user, 2026-12-21) – its person stands
 * under the line instead.
 */
export const unwritten = (chat: Chat) => {
  const conversation = conversationOf(chat);
  return conversation?.kind === 'direct' && conversation.written === false;
};

/**
 * The people of the workspace one has not written with yet (the user, 2026-12-21): under the chats,
 * below a line that says so – one row high, as a row. A click starts the chat, which then stands
 * among the others. In the chats' `GridList` (Gemeinschaft's column, „Bereiche › Chats“).
 */
export function PeopleWithoutChat({
  people,
  openChatId,
  came,
}: {
  people: readonly AccountAuthor[];
  /** The chat open beside the list: its person's row is lit, its chat not written in yet. */
  openChatId?: string | null;
  /** The list's rows that just came (`useCameIn`, by `personRowId`): they grow in. */
  came?: ReadonlySet<string>;
}) {
  const ui = useCloud();
  const line = useSlide();
  const sender = useSenderOrNull();
  const open = sender?.home?.direct.find((each) => each.id === openChatId)?.person?.id;
  if (people.length === 0) return null;
  return (
    <GridListSection aria-label="Weitere Personen" className={pageRowsClass}>
      <GridListHeader className="flex h-8 items-center">
        <motion.div {...line} className="w-full">
          <FieldSeparator className="w-full">Weitere Personen</FieldSeparator>
        </motion.div>
      </GridListHeader>
      {people.map((person) => (
        <MovingGridListItem
          key={person.id}
          id={personRowId(person.id)}
          appear={came?.has(personRowId(person.id))}
          textValue={person.name}
          className={cn(
            pageRowClass,
            'flex cursor-pointer gap-3',
            person.id === open && openRowClass,
          )}
        >
          {/* No chat yet: as a read mail in Post – its picture faded, its name muted; the open one
              as it is (the user, 2026-12-21). */}
          <span className={cn(rowMarkClass, person.id !== open && 'opacity-50')}>
            <PersonFace person={person} size="sm" workspaceId={ui.workspace.id} />
          </span>
          <span
            className={cn(
              'min-w-0 flex-1 truncate text-sm',
              person.id !== open && 'text-muted-foreground',
            )}
          >
            {person.name}
            {/* Oneself, as among the members (`MembersSection`). */}
            {person.id === ui.userId && <span className="text-muted-foreground"> (du)</span>}
          </span>
        </MovingGridListItem>
      ))}
    </GridListSection>
  );
}

/**
 * The list's `onAction` for a person's row: their chat, made at the click (as the search starts
 * it). `false` for any other row – the list opens that itself.
 */
export function useChatWithPerson(): (key: Key) => boolean {
  const ui = useCloud();
  const sender = useSenderOrNull();
  const navigate = useNavigate();
  const open = useOpenSenderDirect(ui.workspace.id);
  return (key) => {
    const id = String(key);
    if (!id.startsWith(PERSON_ROW)) return false;
    if (!sender || open.isPending) return true;
    open.mutate(id.slice(PERSON_ROW.length), {
      onSuccess: (channel) => void navigate(sender.pathOf(channel)),
      onError: (error) => sender.notify(error.message, 'danger'),
    });
    return true;
  };
}
