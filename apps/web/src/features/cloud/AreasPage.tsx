import { useEffect, useId, useState } from 'react';
import { useNavigate } from 'react-router';
import { searchFold, type CloudArea, type CloudAreaColor } from '@slider/shared';
import { useCreateCloudArea } from '@/lib/api';
import { formatRelativeTime, pluralize } from '@/lib/format';
import { routes } from '@/lib/routes';
import { Composer } from '@/features/sender';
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
  IconBoxMultiple,
  IconChevronDown,
  IconList,
  IconLock,
  IconPencil,
  IconPlus,
  IconTrash,
  IconUsers,
} from '@tabler/icons-react';

/** The two ways to look at the areas: one under the other as a list, or who works in them. */
const VIEWS = [
  { value: 'list', label: 'Liste', icon: IconList },
  { value: 'people', label: 'Personen', icon: IconUsers },
] as const;
type View = (typeof VIEWS)[number]['value'];
const VIEW_KEY = 'slider.cloud.areasView';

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
                icon: <IconBoxMultiple />,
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
                icon: <IconUsers />,
                onSelect: () => ui.areaPeople(area),
              } satisfies MenuAction,
            ]),
        { label: 'Bereich bearbeiten', icon: <IconPencil />, onSelect: () => ui.editArea(area) },
        ...(isWorkspaceOwn(area)
          ? []
          : [
              {
                label: 'Löschen',
                icon: <IconTrash />,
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
              <IconLock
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
  // Left, the draft goes: back here it is a new area at the top again.
  const { endAreaDraft } = ui;
  useEffect(() => endAreaDraft, [endAreaDraft]);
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
            <IconChevronDown data-icon="inline-end" />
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
      // The net takes the room the page has and moves in itself; the tree scrolls with the page.
      fill={view === 'people' && areas.length > 0}
      // The page's toolbar, on its picture: „Neuer Bereich“'s field at the start, as wide as the
      // row leaves (as „Aufgaben“'s and „Agenten“'s), the search and the views at the end – Ordner | Personen switch the view, as Liste | Kacheln do on the files'
      // pages (the user, 2026-12-16).
      toolbar={
        shows || ui.areaDraft ? (
          <div className="flex flex-wrap items-center gap-3">
            {ui.home?.canCreateAreas && (
              <div className="min-w-48 flex-1">
                <NewAreaField />
              </div>
            )}
            <div className="ml-auto flex items-center gap-3">
              {words !== '' && (
                <span className="text-xs text-muted-foreground" role="status">
                  {view === 'people'
                    ? found === 0
                      ? 'Niemand gefunden'
                      : pluralize(found, 'Person', 'Personen')
                    : named.length === 0
                      ? 'Kein Bereich gefunden'
                      : pluralize(named.length, 'Bereich', 'Bereiche')}
                </span>
              )}
              <ViewSearch
                label={view === 'people' ? 'Person suchen' : 'Bereiche durchsuchen'}
                value={query}
                onChange={setQuery}
              />
              <SegmentedControl label="Ansicht" segments={VIEWS} value={view} onChange={setView} />
            </div>
          </div>
        ) : undefined
      }
    >
      {() => (
        <>
          {!ui.home ? (
            <div aria-hidden className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
              {[0, 1, 2].map((card) => (
                <Skeleton key={card} className="h-56" />
              ))}
            </div>
          ) : !shows ? (
            <Empty
              icon={IconBoxMultiple}
              title="Noch kein Bereich"
              message="Ein Bereich ist der Ort eines Teams: mit Farbe, Leuten und allem, woran es arbeitet."
              action={
                ui.home.canCreateAreas && (
                  <Button onPress={() => ui.newArea()} size="lg">
                    <IconPlus data-icon="inline-start" />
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
                  className={cn('w-full', pageRowsClass)}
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
