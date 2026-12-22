import { use, useEffect, useState } from 'react';
import { hasAreaAccess } from './components/AreaDialog';
import { AreaNameInput } from './components/NewAreaRow';
import { Navigate, parsePath, useNavigate, useSearchParams } from 'react-router';
import { searchFold, type CloudArea } from '@slider/shared';
import { useMailThreads } from '@/lib/api';
import { formatRelativeTime, pluralize } from '@/lib/format';
import { routes } from '@/lib/routes';
import { useMediaQuery } from '@/hooks/use-media-query';
import { COMMUNITY_QUERY } from './CommunityLayout';
import {
  chatsOf,
  peopleWithoutChat,
  Unread,
  useSenderOrNull,
  withMailChats,
} from '@/features/sender';
import { ROW_MENU_CLASS, useRowMenu } from '@/hooks/use-row-menu';
import { pageRowsClass } from '@/lib/page-row';
import { GridList, GridListItem, itemControlProps } from '@/components/ui/grid-list';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item';
import { ViewSearch } from '@/features/workspaces';
import { SegmentedControl } from '@/components/segmented-control';
import { cn } from '@/lib/utils';
import { NewAreaField } from './components/NewAreaField';
import { AreaMark } from './components/AreaMark';
import {
  ChatSign,
  chatName,
  conversationOf,
  useChatActions,
  useChatPath,
  withoutAgents,
  type Chat,
} from './components/ChatActions';
import { CloudPage } from './components/CloudPage';
import { Empty } from './components/Empty';
import { MovingGridListItem } from '@/components/motion';
import { PeopleWithoutChat, unwritten, useChatWithPerson } from './components/PeopleWithoutChat';
import { useCloud } from './hooks/useCloud';
import { useLastInCommunity } from './hooks/useCommunity';
import { lastPageState } from './hooks/useLastPages';
import { PageBefore } from './hooks/useOpenedFrom';
import { canHaveAreasUnder, isWorkspaceOwn, listedAreas, openToWorkspace } from './lib/areas';
import { Button } from '@/components/ui/button';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { Skeleton } from '@/components/ui/skeleton';
import {
  ChatsCircleIcon,
  LockSimpleIcon,
  PencilSimpleIcon,
  PlusIcon,
  UsersFourIcon,
  TrashIcon,
  UsersIcon,
} from '@phosphor-icons/react';

/** The page's tabs, as Post's folders: the areas, beside them the chats outside them. */
const TABS = [
  { value: 'areas', label: 'Bereiche', icon: UsersFourIcon },
  // „Team“ (the user, 2026-12-21): the workspace's people and groups – not „Kontakte“.
  { value: 'chats', label: 'Team', icon: ChatsCircleIcon },
] as const;
type Tab = (typeof TABS)[number]['value'];

/** What can be done with an area, for whoever manages it – the same in both views. */
function areaActions(
  ui: ReturnType<typeof useCloud>,
  area: CloudArea,
  areas: readonly CloudArea[],
): MenuAction[] {
  return area.access === 'manage'
    ? [
        ...(canHaveAreasUnder(areas, area)
          ? [
              {
                label: 'Neuer Unterbereich',
                icon: <UsersFourIcon />,
                onSelect: () => ui.newArea(area),
              } satisfies MenuAction,
            ]
          : []),
        // The workspace's own: its people are the workspace's, and it stays.
        ...(area.root
          ? []
          : [
              {
                label: 'Personen …',
                icon: <UsersIcon />,
                onSelect: () => ui.areaPeople(area),
              } satisfies MenuAction,
            ]),
        { label: 'Umbenennen', icon: <PencilSimpleIcon />, onSelect: () => ui.renameArea(area) },
        // Who sees it (the user, 2026-12-21) – not for the workspace's own two nor one's own.
        ...(hasAreaAccess(area)
          ? [
              {
                label: 'Zugriff …',
                icon: <LockSimpleIcon />,
                onSelect: () => ui.editArea(area),
              } satisfies MenuAction,
            ]
          : []),
        ...(isWorkspaceOwn(area)
          ? []
          : [
              {
                label: 'Löschen',
                icon: <TrashIcon />,
                tone: 'danger',
                onSelect: () => ui.deleteArea(area),
              } satisfies MenuAction,
            ]),
      ]
    : [];
}

/**
 * An area in the list, two lines as a mail's in Sender: its mark and name, under them what it is
 * for (its description) or who and what is in it; the last it was worked in and its menu at the
 * end. A click opens it; its menu also at the pointer.
 */
function AreaItem({ area, areas }: { area: CloudArea; areas: readonly CloudArea[] }) {
  const ui = useCloud();
  const menu = useRowMenu();
  const actions = areaActions(ui, area, areas);
  const label = `Aktionen für den Bereich ${area.name}`;
  return (
    <GridListItem
      id={area.id}
      textValue={area.name}
      {...menu.props}
      className={cn(
        'group/area cursor-pointer data-focus-visible:ring-0',
        actions.length > 0 && ROW_MENU_CLASS,
      )}
    >
      <Item
        size="sm"
        className="flex-nowrap group-data-focus-visible/area:bg-muted group-data-hovered/area:bg-muted"
      >
        <ItemMedia>
          <AreaMark area={area} size="head" />
        </ItemMedia>
        <ItemContent className="min-w-0">
          <ItemTitle className="max-w-full min-w-0">
            {ui.areaNaming === area.id ? (
              // „Umbenennen“: its name typed where it stands, as in the column (`AreaNameInput`).
              <AreaNameInput area={area} />
            ) : (
              <span className="truncate">{area.name}</span>
            )}
            {!openToWorkspace(areas, area) && (
              <LockSimpleIcon
                className="size-3.5 shrink-0 text-muted-foreground"
                aria-label="Nur für seine Personen"
                role="img"
              />
            )}
          </ItemTitle>
          <ItemDescription className="line-clamp-none truncate">
            {area.description ||
              [
                pluralize(area.members.length, 'Person', 'Personen'),
                pluralize(area.fileCount, 'Datei', 'Dateien'),
              ].join(' | ')}
          </ItemDescription>
        </ItemContent>
        <ItemActions {...itemControlProps}>
          {area.activeAt && (
            <span className="text-xs whitespace-nowrap text-muted-foreground">
              {formatRelativeTime(area.activeAt)}
            </span>
          )}
          {actions.length > 0 && <ActionMenu label={label} actions={actions} />}
        </ItemActions>
      </Item>
      {menu.at && actions.length > 0 && (
        <ActionContextMenu label={label} actions={actions} at={menu.at} onClose={menu.close} />
      )}
    </GridListItem>
  );
}

/**
 * A chat in „Chats“, as an area's row: its sign and name, under them its topic or latest words;
 * when it was last written and its menu at the end – the side bar's menu.
 */
function ChatItem({ chat, to }: { chat: Chat; to: string }) {
  const menu = useRowMenu();
  const actions = useChatActions(chat, to);
  const name = chatName(chat);
  const conversation = conversationOf(chat);
  const label = `Aktionen für „${name}“`;
  const about =
    'snippet' in chat
      ? chat.snippet
      : chat.topic ||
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
          <Unread
            count={conversation?.muted ? 0 : chat.unread}
            mentioned={Boolean(conversation?.mentioned)}
          />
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

/** The areas named so, with those they lie under – the tree stays in one piece. */
function areasNamed(areas: readonly CloudArea[], fold: string): CloudArea[] {
  const byId = new Map(areas.map((area) => [area.id, area]));
  const keep = new Set<string>();
  for (const area of areas) {
    if (!searchFold(area.name).includes(fold)) continue;
    for (
      let at: CloudArea | undefined = area;
      at && !keep.has(at.id);
      at = at.parentId ? byId.get(at.parentId) : undefined
    ) {
      keep.add(at.id);
    }
  }
  return areas.filter((area) => keep.has(area.id));
}

/** „Bereiche“: every area open to the caller, with its people – who works where. */
export function Component() {
  const ui = useCloud();
  const navigate = useNavigate();
  // Left, the draft goes: back here it is a new area at the top again. Here, not in its field –
  // the field comes and goes with the draft (`Neuer Bereich`).
  const { endAreaDraft } = ui;
  const areas = ui.home?.areas ?? [];
  // Typed where it stands, in the bar beside the views: lights up the net's people, or leaves
  // the tree the areas named so.
  const [query, setQuery] = useState('');
  const words = query.trim().toLowerCase();
  const fold = searchFold(query.trim());
  // The tab in the address: back and a reload keep it (`?tab=chats`).
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'chats' ? 'chats' : 'areas';
  const setTab = (next: Tab) => {
    setQuery('');
    setParams(next === 'areas' ? {} : { tab: next }, { replace: true });
  };
  // The chats outside the areas, as the side bar lists them – the search keeps those named so.
  const sender = useSenderOrNull();
  const threads = useMailThreads(ui.workspace.id).data;
  const chatPath = useChatPath();
  const chats = withoutAgents(withMailChats(chatsOf(sender?.home), threads)).filter(
    (chat) => !unwritten(chat) && (!fold || searchFold(chatName(chat)).includes(fold)),
  );
  // Everyone of the workspace (the user, 2026-12-21): those not written with yet under a line.
  const people = peopleWithoutChat(sender?.home, { written: true }).filter(
    (person) => !fold || searchFold(person.name).includes(fold),
  );
  const chatWith = useChatWithPerson();
  const named = fold ? areasNamed(areas, fold) : areas;
  const shows = Boolean(ui.home) && areas.length > 0;
  // Wide: the column beside the page lists them (`CommunityLayout`) – one is always open, at
  // first the workspace's own (the user, 2026-12-21), in Sender too (2026-12-22). Narrow: this list alone.
  const wide = useMediaQuery(COMMUNITY_QUERY);
  const first = listedAreas(areas)[0];
  // On to where one was last (the user, 2026-12-22) – not back to what was just left for here (a
  // group one is no longer in), nor to a chat with a new area to type: its column shows no areas.
  const lastPage = useLastInCommunity();
  const left = use(PageBefore)?.pathname;
  const last =
    lastPage &&
    parsePath(lastPage.to).pathname !== left &&
    !(ui.areaDraft && !/\/bereich\//.test(lastPage.to))
      ? lastPage
      : null;
  const passing = wide && Boolean(first);
  // Passed on to an area (the column beside it lists the areas): the draft goes with it, typed there.
  useEffect(() => (passing ? undefined : endAreaDraft), [passing, endAreaDraft]);
  if (passing && first)
    return last ? (
      <Navigate to={last.to} state={lastPageState(last)} replace />
    ) : (
      <Navigate to={routes.cloudArea(ui.workspace.id, first.id)} replace />
    );
  return (
    <CloudPage
      docTitle="Gemeinschaft"
      // Its own name as the title, as Post's – the tabs under it say what (the user, 2026-12-21).
      title="Gemeinschaft"
      crumbs={[{ label: 'Gemeinschaft' }]}
      barRow={routes.cloudAreas(ui.workspace.id)}
      nodes={[]}
      // The list scrolls in itself, as Post's (the user, 2026-12-21); the net takes the room too.
      fill
      // As Post's head (the user, 2026-12-21): the tabs – „Bereiche“, „Chats“ – on the left as its
      // folders, the search and what is made here on the right; „Neuer Bereich“'s field over them
      // while one is typed.
      toolbar={
        <div className="flex flex-col gap-3">
          {tab === 'areas' && ui.areaDraft && ui.home?.canCreateAreas && <NewAreaField />}
          <div className="flex min-w-0 shrink-0 items-center gap-2 max-sm:flex-wrap">
            <SegmentedControl
              label="Bereiche oder Team"
              segments={TABS}
              value={tab}
              onChange={setTab}
            />
            <div className="flex flex-1 items-center justify-end gap-2 pl-8 max-sm:contents">
              {words !== '' && (
                <span className="text-xs whitespace-nowrap text-muted-foreground" role="status">
                  {tab === 'chats'
                    ? chats.length === 0 && people.length === 0
                      ? 'Kein Chat gefunden'
                      : pluralize(chats.length + people.length, 'Chat', 'Chats')
                    : named.length === 0
                      ? 'Kein Bereich gefunden'
                      : pluralize(named.length, 'Bereich', 'Bereiche')}
                </span>
              )}
              <ViewSearch
                label={tab === 'chats' ? 'Team durchsuchen' : 'Bereiche durchsuchen'}
                value={query}
                onChange={setQuery}
                fill
                className="max-sm:order-last"
              />
              {tab === 'areas' && ui.home?.canCreateAreas && (
                <Button className="shrink-0" onPress={() => ui.newArea()}>
                  <span className="max-sm:sr-only">Neuer Bereich</span>
                  <PlusIcon data-icon="inline-end" />
                </Button>
              )}
              {tab === 'chats' && sender && (
                <Button
                  className="shrink-0"
                  onPress={() => void navigate(sender.newPath('gruppe'))}
                >
                  <span className="max-sm:sr-only">Neue Gruppe</span>
                  <PlusIcon data-icon="inline-end" />
                </Button>
              )}
            </div>
          </div>
        </div>
      }
    >
      {() => (
        <>
          {tab === 'chats' ? (
            chats.length === 0 && people.length === 0 ? (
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
                aria-label="Chats"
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
          ) : !ui.home ? (
            <div aria-hidden className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
              {[0, 1, 2].map((card) => (
                <Skeleton key={card} className="h-56" />
              ))}
            </div>
          ) : !shows ? (
            <Empty
              icon={UsersFourIcon}
              title="Noch kein Bereich"
              message="Ein Bereich ist der Ort eines Teams: mit Farbe, Leuten und allem, woran es arbeitet."
              action={
                ui.home.canCreateAreas && (
                  <Button onPress={() => ui.newArea()} size="lg">
                    Neuer Bereich
                    <PlusIcon data-icon="inline-end" />
                  </Button>
                )
              }
            />
          ) : (
            // The ones there from the start first, then the areas one under the other as they nest.
            <GridList
              aria-label="Bereiche"
              onAction={(id) => void navigate(routes.cloudArea(ui.workspace.id, String(id)))}
              className={cn('w-full overflow-y-auto', pageRowsClass)}
            >
              {listedAreas(named).map((area) => (
                <AreaItem key={area.id} area={area} areas={ui.home!.areas} />
              ))}
            </GridList>
          )}
        </>
      )}
    </CloudPage>
  );
}
