import { useEffect, useId, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { searchFold, type CloudArea, type CloudAreaColor } from '@slider/shared';
import { useCreateCloudArea, useMailThreads } from '@/lib/api';
import { formatRelativeTime, pluralize } from '@/lib/format';
import { routes } from '@/lib/routes';
import { chatsOf, Composer, Unread, useSenderOrNull, withMailChats } from '@/features/sender';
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
import { AREA_COLORS, AreaColorPicker, freeAreaColor } from './components/AreaColorPicker';
import { AreaDot } from './components/AreaDot';
import { AreaMark } from './components/AreaMark';
import { AreaViews } from './components/AreaViews';
import {
  ChatSign,
  chatName,
  conversationOf,
  useChatActions,
  useChatPath,
  type Chat,
} from './components/ChatActions';
import { CloudPage } from './components/CloudPage';
import { Empty } from './components/Empty';
import { PeopleGraph } from './components/PeopleGraph';
import { useCloud } from './hooks/useCloud';
import { useStoredChoice } from './hooks/useStoredChoice';
import { areaTree, canHaveAreasUnder, isWorkspaceOwn } from './lib/areas';
import { peopleFound } from './lib/people-graph';
import { Button } from '@/components/ui/button';
import { Popover } from '@/components/ui/popover';
import { usePopover } from '@/hooks/use-popover';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { Skeleton } from '@/components/ui/skeleton';
import {
  CaretDownIcon,
  ChatsCircleIcon,
  ListBulletsIcon,
  LockSimpleIcon,
  PencilSimpleIcon,
  PlusIcon,
  UsersFourIcon,
  TrashIcon,
  UsersIcon,
} from '@phosphor-icons/react';

/** The two ways to look at the areas: one under the other as a list, or who works in them. */
const VIEWS = [
  { value: 'list', label: 'Liste', icon: ListBulletsIcon },
  { value: 'people', label: 'Personen', icon: UsersIcon },
] as const;
type View = (typeof VIEWS)[number]['value'];
const VIEW_KEY = 'slider.cloud.areasView';

/** The page's tabs, as Post's folders: the areas, beside them the chats outside them. */
const TABS = [
  { value: 'areas', label: 'Bereiche', icon: UsersFourIcon },
  { value: 'chats', label: 'Chats', icon: ChatsCircleIcon },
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
        { label: 'Bereich bearbeiten', icon: <PencilSimpleIcon />, onSelect: () => ui.editArea(area) },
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
            <span className="truncate">{area.name}</span>
            {area.visibility === 'members' && (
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
  const { actions, dialog } = useChatActions(chat, to);
  const name = chatName(chat);
  const conversation = conversationOf(chat);
  const label = `Aktionen für „${name}“`;
  const about =
    'snippet' in chat
      ? chat.snippet
      : 'title' in chat
        ? chat.owner.name
        : chat.topic ||
          (chat.person
            ? ''
            : chat.members.map((member) => member.name.split(/\s+/)[0]).join(', '));
  return (
    <GridListItem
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
          {about && (
            <ItemDescription className="line-clamp-none truncate">{about}</ItemDescription>
          )}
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
      {dialog}
    </GridListItem>
  );
}

/**
 * „Neuer Bereich“: the field on the page's picture a new area's name is typed into – as „Aufgaben“'s
 * and „Agenten“'s. Its colour is picked in front, as a to-do's status there; Enter makes it at the
 * top and opens it. Under another one it is made from that one's ⋯, where it then stands.
 */
function NewAreaField() {
  const ui = useCloud();
  // „Neuer Unterbereich“ (an area's menu) or „Neuer Bereich“ (`ui.newArea`): typed here, under it.
  const parentId = ui.areaDraft?.parentId ?? null;
  const parent = parentId ? ui.home?.areas.find((area) => area.id === parentId) : undefined;
  const navigate = useNavigate();
  const create = useCreateCloudArea(ui.workspace.id);
  const [color, setColor] = useState<CloudAreaColor>(() =>
    freeAreaColor((ui.home?.areas ?? []).map((area) => area.color)),
  );
  const colorLabel = useId();
  // Its colours in `<body>` (as the side bar's new area): inside the field and the head's
  // layer they turned with the field and took no click.
  const { open, close, wrapperRef, triggerProps, triggerRef, popoverProps } = usePopover({
    hasPopup: 'dialog',
  });
  const colorName = AREA_COLORS.find((each) => each.color === color)?.name ?? 'Eigene';
  return (
    <Composer
      // Anew for each draft: asked for one, the field takes the keys.
      conversationId={`areas:${ui.workspace.id}:${parentId ?? ''}`}
      keepDraft={false}
      rich={false}
      variant="top"
      label={parent ? `Name des Unterbereichs von ${parent.name}` : 'Name des neuen Bereichs'}
      placeholder={parent ? `Neuer Unterbereich von ${parent.name} …` : 'Neuer Bereich …'}
      people={[]}
      maxLength={60}
      focusOnOpen={!!ui.areaDraft}
      // Esc: no new area – the field goes, as it came with „Neuer Bereich“.
      onEscape={ui.endAreaDraft}
      busy={create.isPending}
      onSend={(text) => {
        const name = text.trim().split('\n')[0]?.trim() ?? '';
        if (!name) return Promise.resolve(false);
        return create
          .mutateAsync({ name, description: '', color, visibility: 'workspace', parentId })
          .then(
            (area) => {
              ui.endAreaDraft();
              void navigate(routes.cloudArea(ui.workspace.id, area.id));
              return true;
            },
            (error: Error) => {
              ui.notify(error.message, 'danger');
              return false;
            },
          );
      }}
      leading={
        // Its wrapper counts as inside: a click on the open trigger closes it, not reopens.
        <div ref={wrapperRef} className="relative flex shrink-0">
          <Button
            variant="ghost"
            {...triggerProps}
            aria-label={`Farbe des neuen Bereichs: ${colorName}`}
            title="Farbe"
          >
            <AreaDot color={color} size="md" />
            <span className="text-muted-foreground">{colorName}</span>
            <CaretDownIcon data-icon="inline-end" />
          </Button>
          {open && (
            <Popover
              {...popoverProps}
              placement="bottom start"
              offset={8}
              aria-labelledby={colorLabel}
              className="w-64 overflow-y-auto"
            >
              <span id={colorLabel} className="text-xs text-muted-foreground">
                Farbe
              </span>
              <AreaColorPicker
                value={color}
                onChange={(next) => next && setColor(next)}
                // Closed on a colour on offer; one's own is mixed first, then taken by its check.
                onDone={() => {
                  close();
                  triggerRef.current?.focus();
                }}
                labelledBy={colorLabel}
              />
            </Popover>
          )}
        </div>
      }
    />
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
  useEffect(() => endAreaDraft, [endAreaDraft]);
  // The workspace's own area is the tree's top, not one of these.
  const root = ui.home?.areas.find((area) => area.root);
  const areas = (ui.home?.areas ?? []).filter((area) => !isWorkspaceOwn(area));
  const [view, setView] = useStoredChoice<View>(
    VIEW_KEY,
    VIEWS.map((each) => each.value),
    'list',
  );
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
  const chats = withMailChats(chatsOf(sender?.home), threads).filter(
    (chat) => !fold || searchFold(chatName(chat)).includes(fold),
  );
  const named = view === 'list' && fold ? areasNamed(areas, fold) : areas;
  // Only the workspace's own: it alone, to open as any – „Noch kein Bereich“ only without it.
  const shows = Boolean(ui.home) && (areas.length > 0 || Boolean(root));
  // Who is in none of the areas is found too: the workspace's own area holds everyone.
  const found = peopleFound(root ? [...areas, root] : areas, query);
  return (
    <CloudPage
      docTitle={root ? `${root.name} | Bereiche` : 'Bereiche'}
      // A tab of the workspace's own area, beside its files and its chat: its name above, as there.
      title={root ? <AreaViews area={root} current="areas" /> : 'Bereiche'}
      crumbs={root ? [{ label: root.name }] : undefined}
      barRow={routes.cloudAreas(ui.workspace.id)}
      lead={root ? <AreaMark area={root} size="head" /> : null}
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
            <SegmentedControl label="Bereiche oder Chats" segments={TABS} value={tab} onChange={setTab} />
            <div className="flex flex-1 items-center justify-end gap-2 pl-8 max-sm:contents">
              {words !== '' && (
                <span className="text-xs whitespace-nowrap text-muted-foreground" role="status">
                  {tab === 'chats'
                    ? chats.length === 0
                      ? 'Kein Chat gefunden'
                      : pluralize(chats.length, 'Chat', 'Chats')
                    : view === 'people'
                      ? found === 0
                        ? 'Niemand gefunden'
                        : pluralize(found, 'Person', 'Personen')
                      : named.length === 0
                        ? 'Kein Bereich gefunden'
                        : pluralize(named.length, 'Bereich', 'Bereiche')}
                </span>
              )}
              <ViewSearch
                label={
                  tab === 'chats'
                    ? 'Chats durchsuchen'
                    : view === 'people'
                      ? 'Person suchen'
                      : 'Bereiche durchsuchen'
                }
                value={query}
                onChange={setQuery}
                fill
                className="max-sm:order-last"
              />
              {tab === 'areas' && shows && (
                <SegmentedControl
                  label="Ansicht"
                  segments={VIEWS}
                  value={view}
                  onChange={setView}
                  iconOnly
                />
              )}
              {tab === 'areas' && ui.home?.canCreateAreas && (
                <Button className="shrink-0" onPress={() => ui.newArea()}>
                  <PlusIcon data-icon="inline-start" />
                  <span className="max-sm:sr-only">Neuer Bereich</span>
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
            chats.length === 0 ? (
              <Empty
                icon={ChatsCircleIcon}
                title={fold ? 'Kein Chat gefunden' : 'Noch kein Chat'}
                message={
                  fold
                    ? 'Kein Chat heißt so.'
                    : 'Hier stehen die Chats mit Personen, Gruppen und Agenten außerhalb der Bereiche.'
                }
              />
            ) : (
              <GridList
                aria-label="Chats"
                onAction={(id) => {
                  const chat = chats.find((each) => each.id === String(id));
                  if (chat) void navigate(chatPath(chat));
                }}
                className={cn('w-full overflow-y-auto', pageRowsClass)}
              >
                {chats.map((chat) => (
                  <ChatItem key={chat.id} chat={chat} to={chatPath(chat)} />
                ))}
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
                    <PlusIcon data-icon="inline-start" />
                    Neuer Bereich
                  </Button>
                )
              }
            />
          ) : (
            <>
              {/* People: a net to move and zoom in – an area can have hundreds of them. */}
              {view === 'people' && (
                <PeopleGraph
                  areas={areas}
                  everyone={root?.members ?? []}
                  query={query}
                  workspace={ui.workspace}
                  userId={ui.userId}
                  areaTo={(area) => routes.cloudArea(ui.workspace.id, area.id)}
                  actionsFor={(area) => areaActions(ui, area, areas)}
                />
              )}
              {/* The workspace's own first, then the areas one under the other as they nest. */}
              {view === 'list' && (
                <GridList
                  aria-label="Bereiche"
                  onAction={(id) => void navigate(routes.cloudArea(ui.workspace.id, String(id)))}
                  className={cn('w-full overflow-y-auto', pageRowsClass)}
                >
                  {[...(root && !fold ? [root] : []), ...areaTree(named).map(({ area }) => area)].map(
                    (area) => (
                      <AreaItem key={area.id} area={area} areas={ui.home!.areas} />
                    ),
                  )}
                </GridList>
              )}
            </>
          )}
        </>
      )}
    </CloudPage>
  );
}
