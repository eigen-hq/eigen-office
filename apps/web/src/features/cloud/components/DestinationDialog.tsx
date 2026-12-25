import { useState } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import type { CloudArea, CloudNode } from '@slider/shared';
import { cloudAccessAtLeast } from '@slider/shared';
import {
  CaretRightIcon,
  CopyIcon,
  FolderIcon,
  FolderUserIcon,
  LockSimpleIcon,
  XIcon,
} from '@phosphor-icons/react';
import type { Landing } from '@/components/motion';
import { SegmentedControl } from '@/components/segmented-control';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { GridList, GridListItem } from '@/components/ui/grid-list';
import { Spinner } from '@/components/ui/spinner';
import { areaColor } from '@/lib/accent';
import { cloudListQuery, prefetchCloudList, useCloudHome, type CloudPlace } from '@/lib/api';
import {
  PLAIN_ROW_INSET,
  pageRowClass,
  pageRowsClass,
  rowHeightClass,
  rowMarkClass,
} from '@/lib/page-row';
import { pluralize } from '@/lib/format';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { useViewChoice } from '@/lib/view-choice';
import { areaInFiles, FILES_NAME, openToWorkspace, withOwnArea } from '../lib/areas';
import { CLOUD_VIEWS, sortAreas, sortNodes } from '../lib/kinds';
import { AreaMark } from './AreaMark';
import { Columns, ColumnSkeleton } from './ColumnBrowser';
import {
  AREA_KEY,
  FileBrowserSkeleton,
  FolderBack,
  RowIcon,
  TILE_CAPTION,
  TILE_GRID,
  TILE_ITEM,
  TILE_LAYOUT,
  TILE_PICTURE,
} from './FileBrowser';
import { FileName } from './FileName';
import { VIEW_SEGMENTS } from './ListToolbar';

/** A folder, an area's top, or one's own files' top. */
export interface Destination {
  parentId?: string;
  areaId?: string;
  name: string;
}

/** Gone into: an area, or a folder. */
type Place = { area: CloudArea; folder?: undefined } | { folder: CloudNode; area?: undefined };

/** What is done, with its menu entry's icon. */
const VERBS = {
  verschieben: { title: 'Verschieben', button: 'Hierher verschieben', icon: FolderIcon },
  kopieren: { title: 'Kopieren', button: 'Hierher kopieren', icon: CopyIcon },
  ablegen: { title: 'Ablegen', button: 'Hier ablegen', icon: FolderUserIcon },
} as const;

/**
 * „Verschieben …“, „Kopieren nach …“ and „In Cloud ablegen …“: walk to where it should go and say
 * „Hierher“. It is „Dateien“ in small (the user, 2026-12-25): its top with the areas as folders, an
 * Unterbereich in its area alone, before its folders, their marks and the path as there. Places one may only look at are not offered, and a folder is never offered
 * itself or anything inside it.
 */
export function DestinationDialog({
  workspaceId,
  nodes,
  heading,
  verb,
  pending,
  error,
  onPick,
  onClose,
}: {
  workspaceId: string;
  nodes: readonly CloudNode[];
  /** For what is no file here yet (a presentation getting its place): its name. */
  heading?: string;
  /** „verschieben“, „kopieren“, or „ablegen“ (something new filed there: an export). */
  verb: 'verschieben' | 'kopieren' | 'ablegen';
  pending: boolean;
  error?: string | null;
  /** … and the way there from inside out, up to „Dateien“: what of it the page shows (`flyAway`). */
  onPick: (destination: Destination, way: readonly Landing[]) => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  // Its own: picked here, „Dateien“ stays as it is.
  const [view, setView] = useViewChoice('slider.cloud.destination-view', CLOUD_VIEWS, 'list');
  /** The way from the top to where one is. */
  const [trail, setTrail] = useState<readonly Place[]>([]);
  const home = useCloudHome(workspaceId);
  const top = home.data?.top;
  const areas = (withOwnArea(home.data) ?? []).filter((area) =>
    cloudAccessAtLeast(area.access, 'edit'),
  );
  // Under one that is not offered it stands at the top: else there would be no way to it.
  const above = (area: CloudArea) => areas.find((each) => each.id === area.parentId);

  const placeOf = (at: Place | undefined): CloudPlace =>
    at?.folder
      ? { scope: 'folder', folder: at.folder.id }
      : at?.area.personal
        ? { scope: 'folder' }
        : { scope: 'folder', area: at ? at.area.id : top?.id };
  // The top and every place gone into: as columns they stand side by side.
  const listings = useQueries({
    queries: [undefined, ...trail].map((at) => ({
      ...cloudListQuery(workspaceId, placeOf(at)),
      // Asked for by no area the server lists one's own files: the top waits for its place's id.
      enabled: !!at || !!top,
    })),
  });
  const moving = new Set(nodes.map((node) => node.id));

  /** What one can go into there, as „Dateien“ shows it: the areas that lie there, then the folders. */
  const choicesAt = (depth: number): Place[] => {
    const at = trail[depth - 1];
    const { data } = listings[depth] ?? {};
    const folders = cloudAccessAtLeast(data?.access ?? null, 'edit') ? (data?.nodes ?? []) : [];
    return [
      ...(at?.folder
        ? []
        : sortAreas(
            areas.filter((each) => above(each)?.id === at?.area.id),
            'name',
          ).map((area) => ({ area }))),
      ...sortNodes(
        folders.filter((node) => node.kind === 'folder' && !moving.has(node.id)),
        'name',
      ).map((folder) => ({ folder })),
    ];
  };

  const last = trail[trail.length - 1];
  const way: Landing[] = [
    ...trail
      .map(({ folder, area }) =>
        folder
          ? { key: folder.id, href: routes.cloudFolder(workspaceId, folder.id) }
          : { key: `${AREA_KEY}${area.id}`, href: areaInFiles(area) },
      )
      .reverse(),
    { href: routes.cloudFiles(workspaceId) },
  ];
  const name = last ? thingAt(last).name : FILES_NAME;
  const here: Destination | null = last?.folder
    ? { parentId: last.folder.id, name }
    : last?.area.personal
      ? { name }
      : last || top
        ? { areaId: last?.area.id ?? top?.id, name }
        : null;
  // Already there: moving would change nothing.
  const same =
    verb === 'verschieben' &&
    here !== null &&
    nodes.length > 0 &&
    nodes.every(
      (node) =>
        (node.parentId ?? null) === (here.parentId ?? null) &&
        (here.parentId
          ? true
          : (node.areaId ?? null) === (here.areaId ?? null) && node.parentId === null),
    );
  const mayPut = cloudAccessAtLeast(listings[trail.length]?.data?.access ?? null, 'edit');

  /** The places in the one at `depth`: a click or Enter goes in. */
  const choices = (depth: number) => {
    const listing = listings[depth];
    if (depth === 0 && !top ? home.isPending : listing?.isPending) {
      return view === 'tiles' ? <FileBrowserSkeleton view="tiles" /> : <ColumnSkeleton />;
    }
    if (listing?.isError) {
      return (
        <p className={cn('flex items-center gap-2 text-sm text-muted-foreground', rowHeightClass)}>
          Die Ordner ließen sich nicht laden.
          <Button variant="ghost" onPress={() => void listing.refetch()}>
            Erneut versuchen
          </Button>
        </p>
      );
    }
    const places = choicesAt(depth);
    if (places.length === 0) {
      return (
        <p className={cn('flex items-center px-1 text-sm text-muted-foreground', rowHeightClass)}>
          Keine weiteren Ordner
        </p>
      );
    }
    const open = trail[depth];
    const Choice = view === 'tiles' ? PlaceTile : PlaceRow;
    return (
      <GridList
        aria-label={depth === 0 ? FILES_NAME : name}
        layout={view === 'tiles' ? 'grid' : 'stack'}
        className={view === 'tiles' ? TILE_GRID : pageRowsClass}
      >
        {places.map((place) => (
          <Choice
            key={thingAt(place).id}
            place={place}
            closed={!!place.area && !openToWorkspace(areas, place.area)}
            open={view === 'columns' ? !!open && thingAt(open).id === thingAt(place).id : null}
            onNear={() => prefetchCloudList(queryClient, workspaceId, placeOf(place))}
            onOpen={() => setTrail([...trail.slice(0, depth), place])}
          />
        ))}
      </GridList>
    );
  };
  const first = nodes[0];
  const { title, button, icon: VerbIcon } = VERBS[verb];

  return (
    <Dialog
      isOpen
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      // On the row grid as a page: what is moved, the path with the views, nine rows – two of tiles.
      // As wide as three columns, or four tiles.
      showCloseButton={false}
      className="gap-1 sm:max-w-[min(56rem,calc(100%-2rem))]"
    >
      <DialogHeader className={cn('min-w-0 flex-row items-center', rowHeightClass)}>
        {/* `leading-normal`: cut to one line, its „g“ and „y“ stay whole. */}
        <DialogTitle className="flex min-w-0 flex-1 items-center gap-2 leading-normal">
          <VerbIcon aria-hidden className="size-4 shrink-0" />
          <span className="sr-only">{title}</span>
          {heading ? (
            <FileName node={{ name: heading, kind: 'file' }} ending />
          ) : nodes.length === 1 && first ? (
            <FileName node={first} ending />
          ) : (
            `${nodes.length} Elemente`
          )}
        </DialogTitle>
        <DialogClose variant="ghost" size="icon">
          <XIcon />
          <span className="sr-only">Schließen</span>
        </DialogClose>
      </DialogHeader>
      <div className="flex min-w-0 flex-col gap-1">
        <div className={cn('flex min-w-0 items-center justify-between gap-2', rowHeightClass)}>
          {/* Where one is, each place over it a step back – as the path of „Dateien“. */}
          <Breadcrumb aria-label="Wohin" className="min-w-0">
            <BreadcrumbList className="flex-nowrap">
              {[undefined, ...trail].map((at, depth) => {
                const label = at ? thingAt(at).name : FILES_NAME;
                return (
                  <BreadcrumbItem key={depth} id={depth} className="min-w-0">
                    {depth < trail.length ? (
                      <BreadcrumbLink
                        onPress={() => setTrail(trail.slice(0, depth))}
                        className="cursor-pointer truncate"
                      >
                        {label}
                      </BreadcrumbLink>
                    ) : (
                      <BreadcrumbPage className="truncate">{label}</BreadcrumbPage>
                    )}
                  </BreadcrumbItem>
                );
              })}
            </BreadcrumbList>
          </Breadcrumb>
          <SegmentedControl
            label="Ansicht"
            iconOnly
            value={view}
            onChange={setView}
            segments={VIEW_SEGMENTS}
            className="shrink-0"
          />
        </div>
        {view === 'columns' ? (
          <Columns
            ids={['top', ...trail.map((at) => thingAt(at).id)]}
            column={choices}
            className={ROOM}
          />
        ) : (
          <div key={trail.length} className={cn('overflow-y-auto', ROOM)}>
            {choices(trail.length)}
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onPress={onClose}>
          <XIcon data-icon="inline-start" />
          Abbrechen
        </Button>
        <Button
          isPending={pending}
          isDisabled={!here || !mayPut || same}
          title={same ? 'Liegt schon hier' : undefined}
          onPress={() => here && onPick(here, way)}
        >
          {pending ? <Spinner data-icon="inline-start" /> : <VerbIcon data-icon="inline-start" />}
          {button}
        </Button>
      </div>
    </Dialog>
  );
}

const thingAt = (place: Place): CloudArea | CloudNode => place.folder ?? place.area;

/** Nine rows of the grid, two of tiles; less on a low screen. */
const ROOM = 'h-80 max-h-[calc(100dvh-18rem)] pointer-coarse:h-89';

interface PlaceProps {
  place: Place;
  /** An area for its people alone. */
  closed: boolean;
  /** As columns: its content stands in the next one. `null`: not as columns. */
  open: boolean | null;
  /** Pointed at: about to be gone into. */
  onNear: () => void;
  onOpen: () => void;
}

const lock = (
  <LockSimpleIcon
    className="size-3.5 shrink-0 text-muted-foreground"
    aria-label="Nur für seine Personen"
    role="img"
  />
);

/** A place as a row of „Dateien“, in the list and in a column. */
function PlaceRow({ place, closed, open, onNear, onOpen }: PlaceProps) {
  const { id, name } = thingAt(place);
  return (
    <GridListItem
      id={id}
      textValue={name}
      onMouseEnter={onNear}
      onAction={onOpen}
      className={cn(pageRowClass, 'flex shrink-0 gap-3', open && 'bg-muted!')}
    >
      <span className={rowMarkClass}>
        {place.area ? <AreaMark area={place.area} /> : <RowIcon node={place.folder} size={20} />}
      </span>
      <span title={name} className="min-w-0 truncate text-sm text-foreground">
        {name}
      </span>
      {closed && lock}
      {open === null ? (
        <span className="ml-auto shrink-0 pr-1 text-sm text-muted-foreground tabular-nums">
          {pluralize(thingAt(place).fileCount ?? 0, 'Datei', 'Dateien')}
        </span>
      ) : (
        <CaretRightIcon className="ml-auto size-4 shrink-0 text-muted-foreground" />
      )}
    </GridListItem>
  );
}

/** A place as a folder's tile of „Dateien“, an area's with its mark. */
function PlaceTile({ place, closed, onNear, onOpen }: PlaceProps) {
  const { id, name, peek } = thingAt(place);
  const color = place.folder?.color;
  return (
    <GridListItem
      id={id}
      textValue={name}
      onMouseEnter={onNear}
      onAction={onOpen}
      className={TILE_ITEM}
    >
      <div className={TILE_LAYOUT}>
        <span aria-hidden className={TILE_PICTURE} />
        <span aria-hidden className={TILE_CAPTION} />
        <div className="absolute inset-0 isolate flex flex-col justify-end rounded-lg group-data-focus-visible:ring-2 group-data-focus-visible:ring-ring/50 group-data-focus-visible:ring-inset">
          {/* Not the page's folder of that name: nothing flies into or out of it. */}
          <FolderBack
            of={`ziel:${id}`}
            peek={peek ?? []}
            tint={color ? areaColor(color) : null}
            picked={false}
            over={false}
          />
          <div
            className={cn(TILE_CAPTION, 'gap-1.5', place.area ? 'pr-2.5 pl-1' : PLAIN_ROW_INSET)}
          >
            {place.area && <AreaMark area={place.area} />}
            <span
              title={name}
              className="min-w-0 flex-1 truncate text-sm font-medium text-foreground"
            >
              {name}
            </span>
            {closed && lock}
          </div>
        </div>
      </div>
    </GridListItem>
  );
}
