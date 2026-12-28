import { use, useState } from 'react';
import { Navigate, parsePath, useNavigate } from 'react-router';
import { searchFold, type ChatChannel } from '@slider/shared';
import { Unread, useChatOrNull } from '@/features/chat';
import { PageTools, ViewSearch } from '@/features/workspaces';
import { BarMake } from '@/components/bar-actions';
import { HeadButton } from '@/components/head-button';
import { ActionContextMenu } from '@/components/action-menu';
import { MovingGridListItem } from '@/components/motion';
import { GridList } from '@/components/ui/grid-list';
import { useMediaQuery } from '@/hooks/use-media-query';
import { ROW_MENU_CLASS, useRowMenu } from '@/hooks/use-row-menu';
import { formatRelativeTime, pluralize } from '@/lib/format';
import { PAGE_COVERS } from '@/lib/page-covers';
import { pageRowClass, pageRowsClass } from '@/lib/page-row';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { ChatsCircleIcon, PlusIcon } from '@phosphor-icons/react';
import {
  ChatLines,
  chatName,
  chatRowClass,
  useChatActions,
  useChatPath,
} from './components/ChatActions';
import { CloudPage, LIST_AT_FOOT, LIST_FOOT_ROOM } from './components/CloudPage';
import { Empty } from './components/Empty';
import { PeopleWithoutChat, useChatWithPerson } from './components/PeopleWithoutChat';
import { useCloud } from './hooks/useCloud';
import { useLastChat } from './hooks/useCommunity';
import { lastPageState } from './hooks/useLastPages';
import { PageBefore } from './hooks/useOpenedFrom';
import { useTeam } from './hooks/useTeam';
import { COMMUNITY_QUERY } from './lib/areas';
import { t } from '@/lib/i18n';

/**
 * A chat: its sign, its name and last message (`ChatLines`); when that was at the end. Held or by
 * a right click its menu, the side bar's – no „…“ in the row, as a mail's (the user, 2026-12-23).
 */
function ChatItem({ chat }: { chat: ChatChannel }) {
  const menu = useRowMenu();
  const actions = useChatActions(chat);
  const name = chatName(chat);
  const label = t('Aktionen für „{{name}}“', { name });
  return (
    // Written in, it goes to the top: it slides there, as Post's rows (the user, 2026-12-21).
    <MovingGridListItem
      id={chat.id}
      textValue={name}
      {...menu.props}
      className={cn(pageRowClass, chatRowClass, ROW_MENU_CLASS)}
    >
      <ChatLines chat={chat}>
        <Unread count={chat.muted ? 0 : chat.unread} mentioned={Boolean(chat.mentioned)} />
        <span className="text-xs whitespace-nowrap text-muted-foreground">
          {formatRelativeTime(chat.updatedAt)}
        </span>
      </ChatLines>
      {menu.at && (
        <ActionContextMenu label={label} actions={actions} at={menu.at} onClose={menu.close} />
      )}
    </MovingGridListItem>
  );
}

/**
 * „Team“ (the user, 2026-12-22: a page of its own): the chats with the workspace's people
 * and groups. Wide, the column beside the page lists them (`TeamColumn`) and
 * one is always open – where one was last, at first the latest. Narrow: this list alone.
 */
export function Component() {
  const ui = useCloud();
  const navigate = useNavigate();
  const chatUi = useChatOrNull();
  const wide = useMediaQuery(COMMUNITY_QUERY);
  const [query, setQuery] = useState('');
  const fold = searchFold(query.trim());
  const { chats, people } = useTeam(fold);
  const chatPath = useChatPath();
  const chatWith = useChatWithPerson();
  // Not back to what was just left for here (a group one is no longer in).
  const lastPage = useLastChat();
  const left = use(PageBefore)?.pathname;
  const last = lastPage && parsePath(lastPage.to).pathname !== left ? lastPage : null;
  if (wide && last) return <Navigate to={last.to} state={lastPageState(last)} replace />;
  if (wide && chats[0]) return <Navigate to={chatPath(chats[0])} replace />;
  const none = chats.length === 0 && people.length === 0;
  return (
    <CloudPage
      docTitle={t('Team')}
      title={t('Team')}
      cover={PAGE_COVERS.team}
      searchRow
      crumbs={[{ label: t('Team') }]}
      barRow={routes.cloudTeam(ui.workspace.id)}
      nodes={[]}
      fill
      // Wide, the column has the search and „Neue Gruppe“.
      toolbar={
        wide ? undefined : (
          <PageTools className="min-w-0 shrink-0">
            {fold !== '' && (
              <span
                className="text-xs whitespace-nowrap text-muted-foreground max-sm:sr-only"
                role="status"
              >
                {none
                  ? t('Kein Chat gefunden')
                  : pluralize(chats.length + people.length, t('Chat'), t('Chats'))}
              </span>
            )}
            <ViewSearch label={t('Team durchsuchen')} value={query} onChange={setQuery} fill />
            {chatUi && (
              <BarMake>
                <HeadButton
                  label={t('Neue Gruppe')}
                  icon={PlusIcon}
                  onPress={() => void navigate(routes.cloudNewGroup(ui.workspace.id))}
                />
              </BarMake>
            )}
          </PageTools>
        )
      }
    >
      {() =>
        !chatUi?.home ? null : wide || none ? (
          <Empty
            icon={ChatsCircleIcon}
            title={fold ? t('Kein Chat gefunden') : t('Noch kein Chat')}
            message={
              fold
                ? t('Kein Chat heißt so.')
                : t('Hier stehen die Chats mit Personen und Gruppen außerhalb der Bereiche.')
            }
          />
        ) : (
          <GridList
            aria-label={t('Team')}
            onAction={(id) => {
              if (chatWith(id)) return;
              const chat = chats.find((each) => each.id === String(id));
              if (chat) void navigate(chatPath(chat));
            }}
            className={cn(
              'head-list head-room w-full overflow-y-auto *:shrink-0',
              pageRowsClass,
              LIST_AT_FOOT,
              LIST_FOOT_ROOM,
            )}
          >
            {chats.map((chat) => (
              <ChatItem key={chat.id} chat={chat} />
            ))}
            <PeopleWithoutChat people={people} />
          </GridList>
        )
      }
    </CloudPage>
  );
}
