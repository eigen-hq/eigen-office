import { use, useEffect, useState } from 'react';
import { hasAreaAccess } from './components/AreaDialog';
import { AreaNameInput } from './components/NewAreaRow';
import { Navigate, parsePath, useNavigate, useSearchParams } from 'react-router';
import { searchFold, type CloudArea } from '@slider/shared';
import { formatRelativeTime, pluralize } from '@/lib/format';
import { routes } from '@/lib/routes';
import { useMediaQuery } from '@/hooks/use-media-query';
import { COMMUNITY_QUERY } from './CommunityLayout';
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
import { cn } from '@/lib/utils';
import { NewAreaField } from './components/NewAreaField';
import { AreaMark } from './components/AreaMark';
import { CloudPage } from './components/CloudPage';
import { Empty } from './components/Empty';
import { useCloud } from './hooks/useCloud';
import { useLastArea } from './hooks/useCommunity';
import { lastPageState } from './hooks/useLastPages';
import { PageBefore } from './hooks/useOpenedFrom';
import {
  canHaveAreasUnder,
  isWorkspaceOwn,
  listedAreas,
  openToWorkspace,
  withOwnArea,
} from './lib/areas';
import { Button } from '@/components/ui/button';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { Skeleton } from '@/components/ui/skeleton';
import {
  LockSimpleIcon,
  PencilSimpleIcon,
  PlusIcon,
  UsersFourIcon,
  TrashIcon,
  UsersIcon,
} from '@phosphor-icons/react';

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
        // The workspace's own: its people are the workspace's, and it stays. One's own: no one else's.
        ...(area.root || area.personal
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
        ...(isWorkspaceOwn(area) || area.personal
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
  const areas = withOwnArea(ui.home) ?? [];
  // Typed where it stands, in the bar beside the views: lights up the net's people, or leaves
  // the tree the areas named so.
  const [query, setQuery] = useState('');
  const words = query.trim().toLowerCase();
  const fold = searchFold(query.trim());
  const named = fold ? areasNamed(areas, fold) : areas;
  const shows = Boolean(ui.home) && areas.length > 0;
  // Wide: the column beside the page lists them (`CommunityLayout`) – one is always open, at
  // first the workspace's own (the user, 2026-12-21), in Sender too (2026-12-22). Narrow: this list alone.
  const wide = useMediaQuery(COMMUNITY_QUERY);
  const first = listedAreas(areas)[0];
  // On to where one was last (the user, 2026-12-22) – not back to what was just left for here.
  const lastPage = useLastArea();
  const left = use(PageBefore)?.pathname;
  const last = lastPage && parsePath(lastPage.to).pathname !== left ? lastPage : null;
  const passing = wide && Boolean(first);
  // Passed on to an area (the column beside it lists the areas): the draft goes with it, typed there.
  useEffect(() => (passing ? undefined : endAreaDraft), [passing, endAreaDraft]);
  // „Team“ was a tab here until 2026-12-22: old links to it.
  const [params] = useSearchParams();
  if (params.get('tab') === 'chats')
    return <Navigate to={routes.cloudTeam(ui.workspace.id)} replace />;
  if (passing && first)
    return last ? (
      <Navigate to={last.to} state={lastPageState(last)} replace />
    ) : (
      <Navigate to={routes.cloudArea(ui.workspace.id, first.id)} replace />
    );
  return (
    <CloudPage
      docTitle="Bereiche"
      title="Bereiche"
      crumbs={[{ label: 'Bereiche' }]}
      barRow={routes.cloudAreas(ui.workspace.id)}
      nodes={[]}
      // The list scrolls in itself, as Post's (the user, 2026-12-21); the net takes the room too.
      fill
      // The search and what is made here on the right; „Neuer Bereich“'s field over them while one
      // is typed.
      toolbar={
        <div className="flex flex-col gap-3">
          {ui.areaDraft && ui.home?.canCreateAreas && <NewAreaField />}
          <div className="flex min-w-0 shrink-0 items-center gap-2 max-sm:flex-wrap">
            <div className="flex flex-1 items-center justify-end gap-2 max-sm:contents">
              {words !== '' && (
                <span className="text-xs whitespace-nowrap text-muted-foreground" role="status">
                  {named.length === 0
                    ? 'Kein Bereich gefunden'
                    : pluralize(named.length, 'Bereich', 'Bereiche')}
                </span>
              )}
              <ViewSearch
                label="Bereiche durchsuchen"
                value={query}
                onChange={setQuery}
                fill
                className="max-sm:order-last"
              />
              {ui.home?.canCreateAreas && (
                <Button className="shrink-0" onPress={() => ui.newArea()}>
                  <span className="max-sm:sr-only">Neuer Bereich</span>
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
          {!ui.home ? (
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
                <AreaItem key={area.id} area={area} areas={areas} />
              ))}
            </GridList>
          )}
        </>
      )}
    </CloudPage>
  );
}
