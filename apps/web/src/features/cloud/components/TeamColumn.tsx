import { useState } from 'react';
import { useNavigate } from 'react-router';
import { searchFold, type ChatChannel } from '@slider/shared';
import { Unread } from '@/features/chat';
import { ActionContextMenu } from '@/components/action-menu';
import { GridList } from '@/components/ui/grid-list';
import { MovingGridListItem, useCameIn } from '@/components/motion';
import { ROW_MENU_CLASS, useRowMenu } from '@/hooks/use-row-menu';
import { pageRowClass, pageRowsClass } from '@/lib/page-row';
import { openRowClass } from '@/lib/selection-classes';
import { cn } from '@/lib/utils';
import { CheckIcon, RowsPlusBottomIcon, XIcon } from '@phosphor-icons/react';
import { useTeam } from '../hooks/useTeam';
import { ChatLines, chatName, chatRowClass, useChatActions, useChatPath } from './ChatActions';
import { COLUMN_WIDTH, ColumnFrame, NewRow, NoHits } from './ColumnFrame';
import { ColumnSearch } from './ColumnSearch';
import { GroupDraftList, useGroupDraft } from './GroupDraft';
import { PeopleWithoutChat, personRowId, useChatWithPerson } from './PeopleWithoutChat';
import { t } from '@/lib/i18n';

/** A chat's row: held or by a right click its menu, as on „Team“'s page (`TeamPage`). */
function ChatItem({ chat, open, appear }: { chat: ChatChannel; open: boolean; appear: boolean }) {
  const menu = useRowMenu();
  const actions = useChatActions(chat);
  const name = chatName(chat);
  return (
    <MovingGridListItem
      id={chat.id}
      appear={appear}
      textValue={name}
      {...menu.props}
      className={cn(pageRowClass, chatRowClass, ROW_MENU_CLASS, open && openRowClass)}
    >
      <ChatLines chat={chat} open={open}>
        <Unread count={chat.muted ? 0 : chat.unread} mentioned={Boolean(chat.mentioned)} />
      </ChatLines>
      {menu.at && (
        <ActionContextMenu
          label={t('Aktionen für „{{name}}“', { name })}
          actions={actions}
          at={menu.at}
          onClose={menu.close}
        />
      )}
    </MovingGridListItem>
  );
}

/** „Team“'s column: the chats with people and groups, under a line everyone else. */
export function TeamColumn({
  chatId,
}: {
  /** The chat open beside it. */
  chatId: string | null;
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
      title={t('Team')}
      width={COLUMN_WIDTH}
      // While a group is drafted its own field to find people stands there (`GroupDraftList`).
      search={
        !draft && (
          <ColumnSearch
            value={query}
            onChange={setQuery}
            label={t('Team durchsuchen')}
            placeholder={t('Team durchsuchen …')}
          />
        )
      }
      foot={
        draft ? (
          <div className={cn('shrink-0', pageRowsClass)}>
            <NewRow label={t('Abbrechen')} icon={XIcon} onAction={draft.end} />
            <NewRow
              label={t('Erstellen')}
              icon={CheckIcon}
              isDisabled={!draft.ready}
              onAction={draft.save}
            />
          </div>
        ) : (
          <NewRow
            label={t('Neue Gruppe')}
            icon={RowsPlusBottomIcon}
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
          aria-label={t('Team')}
          renderEmptyState={() => (fold ? <NoHits /> : null)}
          onAction={(id) => {
            if (chatWith(id)) return;
            const chat = all.chats.find((each) => each.id === String(id));
            if (chat) void navigate(chatPath(chat));
          }}
          className={cn('w-full', pageRowsClass)}
        >
          {shown.chats.map((chat) => (
            <ChatItem
              key={chat.id}
              chat={chat}
              open={chat.id === chatId}
              appear={came.has(chat.id)}
            />
          ))}
          <PeopleWithoutChat people={shown.people} openChatId={chatId} came={came} />
        </GridList>
      )}
    </ColumnFrame>
  );
}
