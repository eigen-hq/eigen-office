import { use, useState } from 'react';
import { Navigate, parsePath, useNavigate } from 'react-router';
import { searchFold, type SenderChannel } from '@slider/shared';
import { Unread, useSenderOrNull } from '@/features/sender';
import { ViewSearch } from '@/features/workspaces';
import { ActionContextMenu, ActionMenu } from '@/components/action-menu';
import { MovingGridListItem } from '@/components/motion';
import { Button } from '@/components/ui/button';
import { GridList, itemControlProps } from '@/components/ui/grid-list';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item';
import { useMediaQuery } from '@/hooks/use-media-query';
import { ROW_MENU_CLASS, useRowMenu } from '@/hooks/use-row-menu';
import { formatRelativeTime, pluralize } from '@/lib/format';
import { pageRowsClass } from '@/lib/page-row';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { ChatsCircleIcon, PlusIcon } from '@phosphor-icons/react';
import { ChatSign, chatName, useChatActions, useChatPath } from './components/ChatActions';
import { CloudPage } from './components/CloudPage';
import { Empty } from './components/Empty';
import { PeopleWithoutChat, useChatWithPerson } from './components/PeopleWithoutChat';
import { useCloud } from './hooks/useCloud';
import { useLastChat } from './hooks/useCommunity';
import { lastPageState } from './hooks/useLastPages';
import { PageBefore } from './hooks/useOpenedFrom';
import { useTeam } from './hooks/useTeam';
import { COMMUNITY_QUERY } from './lib/areas';

/**
 * A chat, as an area's row in „Bereiche“: its sign and name, under them its topic or its people;
 * when it was last written and its menu at the end – the side bar's menu.
 */
function ChatItem({ chat, to }: { chat: SenderChannel; to: string }) {
  const menu = useRowMenu();
  const actions = useChatActions(chat, to);
  const name = chatName(chat);
  const label = `Aktionen für „${name}“`;
  const about =
    chat.topic ||
    (chat.person ? '' : chat.members.map((member) => member.name.split(/\s+/)[0]).join(', '));
  return (
    // Written in, it goes to the top: it slides there, as Post's rows (the user, 2026-12-21).
    <MovingGridListItem
      id={chat.id}
      textValue={name}
      {...menu.props}
      className={cn('group/chat cursor-pointer data-focus-visible:ring-0', ROW_MENU_CLASS)}
    >
      <Item
        size="sm"
        className="flex-nowrap group-data-focus-visible/chat:bg-muted group-data-hovered/chat:bg-muted"
      >
        <ItemMedia>
          <ChatSign chat={chat} className="size-4 shrink-0" />
        </ItemMedia>
        <ItemContent className="min-w-0">
          <ItemTitle className="max-w-full min-w-0">
            <span className="truncate">{name}</span>
          </ItemTitle>
          {about && <ItemDescription className="line-clamp-none truncate">{about}</ItemDescription>}
        </ItemContent>
        <ItemActions {...itemControlProps}>
          <Unread count={chat.muted ? 0 : chat.unread} mentioned={Boolean(chat.mentioned)} />
          <span className="text-xs whitespace-nowrap text-muted-foreground">
            {formatRelativeTime(chat.updatedAt)}
          </span>
          <ActionMenu label={label} actions={actions} />
        </ItemActions>
      </Item>
      {menu.at && (
        <ActionContextMenu label={label} actions={actions} at={menu.at} onClose={menu.close} />
      )}
    </MovingGridListItem>
  );
}

/**
 * „Team“ (the user, 2026-12-22: a page of its own, no longer a tab beside the areas): the chats with
 * the workspace's people and groups. Wide, the column beside the page lists them (`TeamColumn`) and
 * one is always open – where one was last, at first the latest. Narrow: this list alone.
 */
export function Component() {
  const ui = useCloud();
  const navigate = useNavigate();
  const sender = useSenderOrNull();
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
      docTitle="Team"
      title="Team"
      crumbs={[{ label: 'Team' }]}
      barRow={routes.cloudTeam(ui.workspace.id)}
      nodes={[]}
      fill
      // Wide, the column has the search and „Neue Gruppe“.
      toolbar={
        wide ? undefined : (
          <div className="flex min-w-0 shrink-0 items-center justify-end gap-2 max-sm:flex-wrap">
            {fold !== '' && (
              <span className="text-xs whitespace-nowrap text-muted-foreground" role="status">
                {none
                  ? 'Kein Chat gefunden'
                  : pluralize(chats.length + people.length, 'Chat', 'Chats')}
              </span>
            )}
            <ViewSearch
              label="Team durchsuchen"
              value={query}
              onChange={setQuery}
              fill
              className="max-sm:order-last"
            />
            {sender && (
              <Button className="shrink-0" onPress={() => void navigate(sender.newPath('gruppe'))}>
                <span className="max-sm:sr-only">Neue Gruppe</span>
                <PlusIcon data-icon="inline-end" />
              </Button>
            )}
          </div>
        )
      }
    >
      {() =>
        !sender?.home ? null : wide || none ? (
          <Empty
            icon={ChatsCircleIcon}
            title={fold ? 'Kein Chat gefunden' : 'Noch kein Chat'}
            message={
              fold
                ? 'Kein Chat heißt so.'
                : 'Hier stehen die Chats mit Personen und Gruppen außerhalb der Bereiche.'
            }
          />
        ) : (
          <GridList
            aria-label="Team"
            onAction={(id) => {
              if (chatWith(id)) return;
              const chat = chats.find((each) => each.id === String(id));
              if (chat) void navigate(chatPath(chat));
            }}
            className={cn('w-full overflow-y-auto', pageRowsClass)}
          >
            {chats.map((chat) => (
              <ChatItem key={chat.id} chat={chat} to={chatPath(chat)} />
            ))}
            <PeopleWithoutChat people={people} />
          </GridList>
        )
      }
    </CloudPage>
  );
}
