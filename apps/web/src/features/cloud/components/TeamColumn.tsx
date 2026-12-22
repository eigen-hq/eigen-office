import { useState, type Ref } from 'react';
import { useNavigate } from 'react-router';
import { searchFold } from '@slider/shared';
import { Unread } from '@/features/sender';
import { GridList } from '@/components/ui/grid-list';
import { MovingGridListItem, useCameIn } from '@/components/motion';
import { pageRowClass, pageRowsClass, rowMarkClass } from '@/lib/page-row';
import { openRowClass } from '@/lib/selection-classes';
import { cn } from '@/lib/utils';
import { PlusIcon } from '@phosphor-icons/react';
import { useTeam } from '../hooks/useTeam';
import { ChatSign, chatName, useChatPath } from './ChatActions';
import { ColumnFrame, NewRow, NoHits } from './ColumnFrame';
import { ColumnSearch } from './ColumnSearch';
import { GroupDraftList, useGroupDraft } from './GroupDraft';
import { PeopleWithoutChat, personRowId, useChatWithPerson } from './PeopleWithoutChat';

/** „Team“'s column: the chats with people and groups, under a line everyone else. */
export function TeamColumn({
  ref,
  width,
  chatId,
  appear,
}: {
  ref?: Ref<HTMLElement>;
  width: number;
  /** The chat open beside it. */
  chatId: string | null;
  appear?: boolean;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const fold = searchFold(query.trim());
  const all = useTeam();
  const shown = useTeam(fold);
  const chatPath = useChatPath();
  const chatWith = useChatWithPerson();
  const { draft, start } = useGroupDraft();
  // Written in, a chat goes to the top; a person's first chat leaves them for it – the rows slide
  // and grow there, as Post's (the user, 2026-12-21).
  const came = useCameIn([
    ...all.chats.map((chat) => chat.id),
    ...all.people.map((person) => personRowId(person.id)),
  ]);
  return (
    <ColumnFrame
      ref={ref}
      title="Team"
      width={width}
      appear={appear ?? false}
      // While a group is drafted its own field to find people stands there (`GroupDraftList`).
      search={
        !draft && (
          <ColumnSearch
            value={query}
            onChange={setQuery}
            label="Team durchsuchen"
            placeholder="Team durchsuchen …"
          />
        )
      }
      foot={
        !draft && (
          <NewRow
            label="Neue Gruppe"
            icon={PlusIcon}
            onAction={() => {
              setQuery('');
              start();
            }}
          />
        )
      }
    >
      {draft ? (
        <GroupDraftList draft={draft} />
      ) : (
        <GridList
          aria-label="Team"
          renderEmptyState={() => (fold ? <NoHits /> : null)}
          onAction={(id) => {
            if (chatWith(id)) return;
            const chat = all.chats.find((each) => each.id === String(id));
            if (chat) void navigate(chatPath(chat));
          }}
          className={cn('w-full', pageRowsClass)}
        >
          {shown.chats.map((chat) => (
            <MovingGridListItem
              key={chat.id}
              id={chat.id}
              appear={came.has(chat.id)}
              textValue={chatName(chat)}
              className={cn(
                pageRowClass,
                'flex cursor-pointer gap-3',
                chat.id === chatId && openRowClass,
              )}
            >
              <span className={rowMarkClass}>
                <ChatSign chat={chat} className="size-4 shrink-0" />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm">{chatName(chat)}</span>
              <Unread count={chat.muted ? 0 : chat.unread} mentioned={Boolean(chat.mentioned)} />
            </MovingGridListItem>
          ))}
          <PeopleWithoutChat people={shown.people} openChatId={chatId} came={came} />
        </GridList>
      )}
    </ColumnFrame>
  );
}
