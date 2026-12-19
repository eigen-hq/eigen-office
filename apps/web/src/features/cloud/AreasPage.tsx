import { useId, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { searchFold, type CloudArea, type CloudAreaColor } from '@slider/shared';
import { useCreateCloudArea } from '@/lib/api';
import { formatFileSize, formatRelativeTime, pluralize } from '@/lib/format';
import { routes } from '@/lib/routes';
import { Composer } from '@/features/sender';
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
import { canHaveAreasUnder, isWorkspaceOwn } from './lib/areas';
import { peopleFound } from './lib/people-graph';
import { Button } from '@/components/ui/button';
import { Popover } from '@/components/ui/popover';
import { usePopover } from '@/hooks/use-popover';
import { ActionMenu, type MenuAction } from '@/components/action-menu';
import { UserAvatar } from '@/components/user-avatar';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  IconBoxMultiple,
  IconChevronDown,
  IconFolder,
  IconLock,
  IconPencil,
  IconPlus,
  IconTrash,
  IconUsers,
} from '@tabler/icons-react';

/** How many of an area's people its card names before „+ n weitere“. */
const SHOWN_PEOPLE = 5;

/** The two ways to look at the same tree: what lies in the areas, or who works in them. */
const VIEWS = [
  { value: 'folders', label: 'Ordner', icon: IconFolder },
  { value: 'people', label: 'Personen', icon: IconUsers },
] as const;
type View = (typeof VIEWS)[number]['value'];
const VIEW_KEY = 'slider.cloud.areasView';

/** The lines of the tree, as wide and as light as a hairline. */
const LINE = 'bg-border';
/** A branch: its tile, a stub up to the line of its siblings, and that line's two halves. */
const BRANCH = cn(
  'relative flex flex-col items-center px-2 pt-6 max-sm:items-stretch max-sm:px-0 max-sm:pt-3 max-sm:before:hidden max-sm:after:hidden',
  'before:absolute before:top-0 before:right-1/2 before:left-0 before:h-px before:bg-border first-of-type:before:hidden',
  'after:absolute after:top-0 after:right-0 after:left-1/2 after:h-px after:bg-border last:after:hidden',
);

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

function AreaCard({
  area,
  areas,
  view,
}: {
  area: CloudArea;
  areas: readonly CloudArea[];
  view: View;
}) {
  const ui = useCloud();
  const actions = areaActions(ui, area, areas);
  const shown = area.members.slice(0, SHOWN_PEOPLE);
  return (
    // Its name's link covers the card: the card shows where the keys are.
    <Card className="group relative w-60 max-sm:w-full has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50">
      <CardContent className="flex flex-col gap-(--card-spacing)">
        {/* Mark, name and menu on one middle line. */}
        <div className="flex items-center gap-3">
          <AreaMark area={area} size="lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex min-w-0 items-center gap-2">
              <Link
                to={routes.cloudArea(ui.workspace.id, area.id)}
                className="truncate text-base font-semibold text-foreground outline-none after:absolute after:inset-0"
              >
                {area.name}
              </Link>
              {area.visibility === 'members' && (
                <IconLock
                  className="size-3.5 shrink-0 text-muted-foreground"
                  aria-label="Nur für seine Personen"
                  role="img"
                />
              )}
            </span>
            <span className="truncate text-xs text-muted-foreground">
              {view === 'people' ? (
                pluralize(area.members.length, 'Person', 'Personen')
              ) : (
                <>
                  {pluralize(area.fileCount, 'Datei', 'Dateien')}
                  {area.sizeBytes > 0 && ` | ${formatFileSize(area.sizeBytes)}`}
                </>
              )}
            </span>
          </div>
          {actions.length > 0 && (
            <span className="relative z-10 flex shrink-0">
              <ActionMenu label={`Aktionen für den Bereich ${area.name}`} actions={actions} />
            </span>
          )}
        </div>
        {view === 'folders' && (area.description || area.activeAt) && (
          <p className="line-clamp-3 text-xs text-muted-foreground">
            {area.description}
            {area.description && area.activeAt && ' | '}
            {area.activeAt && `zuletzt ${formatRelativeTime(area.activeAt)}`}
          </p>
        )}
        {view === 'people' && (
          <ul className="flex flex-col gap-0.5 border-t border-border pt-3">
            {shown.map((member) => (
              <li key={member.id} className="flex h-10 items-center gap-3">
                <UserAvatar author={member} size="default" nativeTitle={false} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium text-foreground">
                    {member.id === ui.userId ? 'Du' : member.name}
                  </span>
                  {member.title && (
                    <span className="truncate text-xs text-muted-foreground">{member.title}</span>
                  )}
                </span>
                {member.role === 'viewer' && <Badge variant="secondary">Betrachter</Badge>}
              </li>
            ))}
            {area.members.length > shown.length && (
              <li className="pt-1 text-xs text-muted-foreground">
                und {area.members.length - shown.length} weitere
              </li>
            )}
            {area.members.length === 0 && (
              <li className="py-1 text-xs text-muted-foreground">Noch niemand benannt.</li>
            )}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/** The areas under one (`null`: at the top), each with its own under it, joined by lines. */
function Branches({
  parentId,
  areas,
  view,
}: {
  parentId: string | null;
  areas: readonly CloudArea[];
  view: View;
}) {
  const known = new Set(areas.map((area) => area.id));
  // As `areaTree` has it: under one that is not in the list, an area stands at the top.
  const under = areas.filter(
    (area) =>
      (area.parentId !== null && known.has(area.parentId) ? area.parentId : null) === parentId,
  );
  if (under.length === 0) return null;
  return (
    // On a phone a list down the page instead: each area under its own, set in by a line.
    <ul
      className={cn(
        'relative flex justify-center pt-6 max-sm:flex-col max-sm:justify-start max-sm:pt-0',
        parentId !== null && 'max-sm:ml-4 max-sm:border-l max-sm:border-border max-sm:pl-3',
      )}
    >
      <span aria-hidden className={cn('absolute top-0 left-1/2 h-6 w-px max-sm:hidden', LINE)} />
      {under.map((area) => (
        <li key={area.id} className={BRANCH}>
          <span
            aria-hidden
            className={cn('absolute top-0 left-1/2 h-6 w-px max-sm:hidden', LINE)}
          />
          <AreaCard area={area} areas={areas} view={view} />
          <Branches parentId={area.id} areas={areas} view={view} />
        </li>
      ))}
    </ul>
  );
}

/**
 * „Neuer Bereich“: the field on the page's picture a new area's name is typed into – as „Aufgaben“'s
 * and „Agenten“'s. Its colour is picked in front, as a to-do's status there; Enter makes it at the
 * top and opens it. Under another one it is made from that one's ⋯, where it then stands.
 */
function NewAreaField() {
  const ui = useCloud();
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
      conversationId={`areas:${ui.workspace.id}`}
      keepDraft={false}
      rich={false}
      variant="top"
      label="Name des neuen Bereichs"
      placeholder="Neuer Bereich …"
      people={[]}
      maxLength={60}
      focusOnOpen={false}
      busy={create.isPending}
      onSend={(text) => {
        const name = text.trim().split('\n')[0]?.trim() ?? '';
        if (!name) return Promise.resolve(false);
        return create
          .mutateAsync({ name, description: '', color, visibility: 'workspace', parentId: null })
          .then(
            (area) => {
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
  // The workspace's own area is the tree's top, not one of these.
  const root = ui.home?.areas.find((area) => area.root);
  const areas = (ui.home?.areas ?? []).filter((area) => !isWorkspaceOwn(area));
  const people = new Set(areas.flatMap((area) => area.members.map((member) => member.id)));
  const [view, setView] = useStoredChoice<View>(
    VIEW_KEY,
    VIEWS.map((each) => each.value),
    'folders',
  );
  // Typed where it stands, in the bar beside the views: lights up the net's people, or leaves
  // the tree the areas named so.
  const [query, setQuery] = useState('');
  const words = query.trim().toLowerCase();
  const fold = searchFold(query.trim());
  const named = view === 'folders' && fold ? areasNamed(areas, fold) : areas;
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
      barRow={root ? routes.cloudArea(ui.workspace.id, root.id) : undefined}
      lead={root ? <AreaMark area={root} size="head" /> : null}
      nodes={[]}
      // The net takes the room the page has and moves in itself; the tree scrolls with the page.
      fill={view === 'people' && areas.length > 0}
      // The page's toolbar, on its picture: „Neuer Bereich“'s field at the start, as wide as the
      // row leaves (as „Aufgaben“'s and „Agenten“'s), the search and the views at the end – Ordner | Personen switch the view, as Liste | Kacheln do on the files'
      // pages (the user, 2026-12-16).
      toolbar={
        shows ? (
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
              {/* Wider than the page it scrolls sideways; `w-max` keeps the tree in one piece. */}
              <div className={cn('-mx-3 overflow-x-auto px-3 pb-4', view === 'people' && 'hidden')}>
                <div className="mx-auto flex w-max flex-col items-center max-sm:w-full max-sm:items-stretch">
                  {/* The workspace itself: an area as those under it, to open as they are. */}
                  {root ? (
                    <AreaCard area={root} areas={ui.home.areas} view={view} />
                  ) : (
                    <Card size="sm">
                      <CardContent className="flex items-center gap-(--card-spacing)">
                        <IconBoxMultiple className="size-4 shrink-0 text-muted-foreground" />
                        <span className="flex flex-col">
                          <span className="text-base font-semibold text-foreground">
                            {ui.workspace.name}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {view === 'people'
                              ? pluralize(people.size, 'Person', 'Personen')
                              : pluralize(areas.length, 'Bereich', 'Bereiche')}
                          </span>
                        </span>
                      </CardContent>
                    </Card>
                  )}
                  <Branches parentId={null} areas={named} view={view} />
                </div>
              </div>
            </>
          )}
        </>
      )}
    </CloudPage>
  );
}
