import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { cloudExtension, type CloudArea, type CloudNodeDetail } from '@slider/shared';
import { useCloudNode, useCloudPeople } from '@/lib/api';
import { formatDateTime, formatFileSize, formatRelativeTime, pluralize } from '@/lib/format';
import { PAGE_ROW_INSET, pageRowsClass, rowHeightClass, rowMarkClass } from '@/lib/page-row';
import { CLOUD_FILE_PARAM } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { SegmentedControl } from '@/components/segmented-control';
import { PanelPresence } from '@/components/motion';
import { SidePanel, SidePanelClose } from '@/components/side-panel';
import { Separator } from '@/components/ui/separator';
import { useCloud } from '../hooks/useCloud';
import { shownName, useShowExtensions } from '../hooks/useShowExtensions';
import {
  AREA_KEY,
  areaAsFolder,
  areaPeople,
  areasAbove,
  areasUnder,
  FILES_NAME,
  withOwnArea,
} from '../lib/areas';
import { useOnThisComputer } from '../lib/computer';
import { FILE_KINDS } from '../lib/kinds';
import { ActivityFeed } from './ActivityFeed';
import { AreaMark } from './AreaMark';
import { VersionList } from './VersionList';
import { NodeNameInput } from './NodeNameInput';
import { hasPagePreview, PagePreview, usePreviewShape } from './PagePreview';
import { useEscapeToClose } from '@/hooks/use-escape-to-close';
import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/components/user-avatar';
import { GlobeIcon, LockSimpleIcon, StarIcon, UsersIcon } from '@phosphor-icons/react';

const TABS = [
  { value: 'details', label: 'Details' },
  { value: 'activity', label: 'Aktivität' },
  { value: 'versions', label: 'Versionen' },
] as const;
type Tab = (typeof TABS)[number]['value'];

/** A row of the grid: what it is, and beside it, all in one column, what this one has. */
function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={cn('flex items-center gap-3 text-sm', rowHeightClass, PAGE_ROW_INSET)}>
      <dt className="w-28 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 flex-1 truncate text-foreground">{children}</dd>
    </div>
  );
}

const SEEN_BY = cn(
  'flex items-center gap-3 text-sm text-foreground',
  rowHeightClass,
  PAGE_ROW_INSET,
);

/** Who sees it, under a line that says so – one row high, as over „Weitere Personen“. */
function SeenBy({ children }: { children: React.ReactNode }) {
  return (
    <section aria-label="Wer es sieht" className={pageRowsClass}>
      <div className={cn('flex items-center gap-2', rowHeightClass, PAGE_ROW_INSET)}>
        <Separator className="flex-1" />
        <h3 className="text-sm text-muted-foreground">Wer es sieht</h3>
        <Separator className="flex-1" />
      </div>
      {children}
    </section>
  );
}

function SeenRow({
  mark,
  children,
  more,
}: {
  mark: React.ReactNode;
  children: React.ReactNode;
  more?: string | null | undefined;
}) {
  return (
    <p className={SEEN_BY}>
      <span className={rowMarkClass}>{mark}</span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {more && <span className="text-xs text-muted-foreground">{more}</span>}
    </p>
  );
}

const EVERYONE = <UsersIcon className="size-5 text-muted-foreground" />;
const ALONE = <LockSimpleIcon className="size-5 text-muted-foreground" />;
const everyone = (count: number) => `Alle im Workspace | ${pluralize(count, 'Person', 'Personen')}`;

/** How much lies in a folder: „12 Dateien“, in an area's the areas under it before them. */
const inside = (files: number, areas = 0) =>
  [
    ...(areas > 0 ? [pluralize(areas, 'Bereich', 'Bereiche')] : []),
    ...(files > 0 || areas === 0 ? [pluralize(files, 'Datei', 'Dateien')] : []),
  ].join(' | ');

/**
 * An area among the files, or their top, as the folder it is there: what is known of it with the
 * areas, nothing asked for.
 */
function AreaDetails({ area }: { area: CloudArea }) {
  const { workspace, home } = useCloud();
  const people = useCloudPeople(workspace.id).data;
  const areas = withOwnArea(home) ?? [];
  const whole = areaAsFolder(areas, area);
  const sees = areaPeople(areas, area);
  const titles = new Map(area.members.map((member) => [member.id, member.title]));
  return (
    <div className={pageRowsClass}>
      <dl className={pageRowsClass}>
        <Fact label="Art">{area.top ? 'Ordner' : 'Bereich'}</Fact>
        <Fact label="Inhalt">{inside(whole.fileCount, areasUnder(areas, area).length)}</Fact>
        <Fact label="Größe">{formatFileSize(whole.sizeBytes)}</Fact>
        {!area.top && (
          <Fact label="Ort">
            {areasAbove(areas, area)
              .map((each) => each.name)
              .join(' › ') || FILES_NAME}
          </Fact>
        )}
        {whole.activeAt && (
          <Fact label="Geändert">
            <span title={formatDateTime(whole.activeAt)}>{formatRelativeTime(whole.activeAt)}</span>
          </Fact>
        )}
        {!area.top && (
          <Fact label="Angelegt">
            <span title={formatDateTime(area.createdAt)}>{formatRelativeTime(area.createdAt)}</span>
          </Fact>
        )}
      </dl>
      <SeenBy>
        {area.personal ? (
          <SeenRow mark={ALONE}>Nur {area.members[0]?.name ?? 'du'}</SeenRow>
        ) : !sees ? (
          <SeenRow mark={EVERYONE}>
            {people ? everyone(people.length) : 'Alle im Workspace'}
          </SeenRow>
        ) : (
          people?.filter(sees).map((person) => (
            <SeenRow
              key={person.id}
              mark={<UserAvatar author={person} size="sm" />}
              more={titles.get(person.id)}
            >
              {person.name}
            </SeenRow>
          ))
        )}
      </SeenBy>
    </div>
  );
}

function Details({ detail }: { detail: CloudNodeDetail }) {
  const { node, area, path, audience, shares } = detail;
  const people = shares.filter((share) => share.kind === 'user');
  const link = shares.find((share) => share.kind === 'link');
  const here = useOnThisComputer(node.workspaceId).has(node.id);
  const { userId } = useCloud();
  const folder = node.kind === 'folder';
  // Said here even where names go without it („Dateiendungen“); a note's is said nowhere.
  const ending = folder || node.app ? '' : cloudExtension(node.name);
  // One's own files: by one's name and picture, as an area by its mark (the side bar's).
  const own = !area && node.areaId === null && node.owner.id === userId;
  // Reached only through a share: where it lies is its owner's business.
  const top = (area?.top ? FILES_NAME : area?.name) ?? (own ? node.owner.name : 'Geteilt');
  return (
    <div className={pageRowsClass}>
      <dl className={pageRowsClass}>
        <Fact label="Art">
          {folder ? 'Ordner' : FILE_KINDS[node.fileType ?? 'other'].label}
          {ending && ` | .${ending}`}
        </Fact>
        {folder && <Fact label="Inhalt">{inside(node.fileCount ?? 0)}</Fact>}
        <Fact label="Größe">{formatFileSize(node.sizeBytes)}</Fact>
        <Fact label="Ort">
          <span className="flex items-center gap-2">
            {area ? (
              <AreaMark area={area} size="md" />
            ) : (
              own && <UserAvatar author={node.owner} size="sm" />
            )}
            <span className="truncate">{[top, ...path.map((each) => each.name)].join(' › ')}</span>
          </span>
        </Fact>
        <Fact label="Geändert">
          <span title={formatDateTime(node.updatedAt)}>
            {formatRelativeTime(node.updatedAt)} | {node.updatedBy.name}
          </span>
        </Fact>
        <Fact label={folder ? 'Angelegt' : 'Hochgeladen'}>
          <span title={formatDateTime(node.createdAt)}>
            {formatRelativeTime(node.createdAt)} | {node.owner.name}
          </span>
        </Fact>
        {!folder && <Fact label="Versionen">{node.versionCount}</Fact>}
        {here && <Fact label="Auf diesem Computer">Ja</Fact>}
      </dl>
      <SeenBy>
        <SeenRow mark={audience.kind === 'owner' ? ALONE : EVERYONE}>
          {audience.kind === 'owner'
            ? `Nur ${node.owner.name}`
            : audience.kind === 'workspace'
              ? everyone(audience.count)
              : `Bereich ${area?.name ?? ''} | ${pluralize(audience.count, 'Person', 'Personen')}`}
        </SeenRow>
        {people.map(
          (share) =>
            share.user && (
              <SeenRow
                key={share.id}
                mark={<UserAvatar author={share.user} size="sm" />}
                more={share.role === 'edit' ? 'Kann bearbeiten' : 'Kann ansehen'}
              >
                {share.user.name}
              </SeenRow>
            ),
        )}
        {link && (
          <SeenRow mark={<GlobeIcon className="size-5 text-muted-foreground" />}>
            Jede Person mit dem Link
          </SeenRow>
        )}
      </SeenBy>
    </div>
  );
}

function Versions({ detail }: { detail: CloudNodeDetail }) {
  const ui = useCloud();
  const { node, versions } = detail;
  return (
    <VersionList
      node={node}
      versions={versions}
      notify={ui.notify}
      onDownload={(version) => ui.download([{ ...node, versionId: version.id }])}
    />
  );
}

/**
 * The panel's foot (the user, 2026-12-16 and 27): what one does with the file, as icons in this order,
 * what deletes it apart at the right edge. What else there is stands in the file's own menu.
 */
const TOOLS = [
  'Wiederherstellen',
  'Herunterladen',
  'Im Finder zeigen',
  'Umbenennen',
  'Verschieben …',
  'Teilen …',
  'Zu Favoriten',
  'Aus Favoriten entfernen',
];
const DELETING = ['Löschen', 'Endgültig löschen'];

/**
 * „Details“: what there is to know about a file or folder, in a panel beside the list – facts and
 * who sees it, what happened to it, its versions, its pages to leaf through. On the row grid (the
 * user, 2026-12-27): the name with the way out, the tabs; at the foot the tools, the pages right over
 * them. What a tab shows has the room between and scrolls in it.
 */
export function Preview() {
  const ui = useCloud();
  const extensions = useShowExtensions();
  const [params, setParams] = useSearchParams();
  const asked = params.get(CLOUD_FILE_PARAM);
  // An area among the files, or their top: known already, with the areas.
  const areaId = asked?.startsWith(AREA_KEY) ? asked.slice(AREA_KEY.length) : null;
  const area =
    areaId === null
      ? undefined
      : [...(withOwnArea(ui.home) ?? []), ui.home?.top].find((each) => each?.id === areaId);
  // Deleted here (⌫ right after the click came before the details did): nothing to ask for.
  const gone = asked !== null && ui.gone.has(asked);
  const nodeId = gone || areaId !== null ? null : asked;
  const detail = useCloudNode(ui.workspace.id, nodeId);
  // As a to-do's panel: it slides in once all it shows is there – its facts and its picture's
  // shape – never a skeleton that jumps while it moves. Another file picked while it is open: the
  // one shown stays till the next is ready.
  const fresh = detail.data?.node.id === nodeId ? detail.data : undefined;
  const shape = usePreviewShape(fresh?.node ?? null);
  const [held, setHeld] = useState<{ detail: CloudNodeDetail; shape: number | null } | null>(null);
  if (!nodeId) {
    if (held) setHeld(null);
  } else if (fresh && shape !== undefined && held?.detail !== fresh) {
    setHeld({ detail: fresh, shape });
  }
  const [tab, setTab] = useState<Tab>('details');

  const close = (replace?: boolean) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete(CLOUD_FILE_PARAM);
        return next;
      },
      { replace },
    );
  useEffect(() => {
    if (gone) close(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once it is gone
  }, [gone]);
  useEscapeToClose(!!nodeId || areaId !== null, close);

  const waits = areaId === null ? !!nodeId && !held && !detail.isError : !ui.home;
  if (waits || (!nodeId && areaId === null)) return <PanelPresence loading={waits} />;
  const data = detail.isError ? undefined : held?.detail;
  const node = data?.node;
  const name = node ? shownName(node, extensions) : area?.top ? FILES_NAME : area?.name;
  const folder = node?.kind === 'folder';
  const shownTab = tab === 'versions' && node?.kind !== 'file' ? 'details' : tab;
  const actions = node ? ui.actionsFor([node]) : [];
  const tools = [...TOOLS, ...DELETING].flatMap(
    (label) => actions.find((action) => action.label === label) ?? [],
  );

  return (
    <PanelPresence>
      <SidePanel
        aria-label={name ? `Details zu „${node?.name ?? name}“` : 'Details'}
        onClose={() => close()}
      >
        <header
          className={cn('page-head flex shrink-0 items-center gap-2 pr-3 pl-4', rowHeightClass)}
        >
          {/* A long name scrolls sideways (the user, 2026-12-27); another one starts at its start.
            „…“ only there: scrolled, the browsers leave out what it stood for. */}
          <h2
            key={asked}
            title={node?.name ?? name}
            onScroll={({ currentTarget }) =>
              currentTarget.toggleAttribute('data-scrolled', currentTarget.scrollLeft > 0)
            }
            className="no-scrollbar min-w-0 flex-1 overflow-x-auto overflow-y-hidden text-lg font-semibold whitespace-nowrap text-foreground not-data-scrolled:text-ellipsis"
          >
            {node && ui.renaming?.where === 'preview' && ui.renaming.id === node.id ? (
              <NodeNameInput node={node} />
            ) : (
              name
            )}
          </h2>
          <SidePanelClose label="Details schließen (Esc)" onPress={() => close()} />
        </header>
        {node && (
          <div className="mt-1 shrink-0 px-3">
            <SegmentedControl
              label={folder ? 'Zum Ordner' : 'Zur Datei'}
              fill
              segments={TABS.filter((each) => each.value !== 'versions' || node.kind === 'file')}
              value={shownTab}
              onChange={setTab}
            />
          </div>
        )}
        <div
          // Another tab or file starts at its top.
          key={`${asked}-${shownTab}`}
          className="mt-1 min-h-0 flex-1 overflow-y-auto px-3 pb-3"
        >
          {area ? (
            <AreaDetails area={area} />
          ) : areaId !== null ? (
            <p className="text-sm text-muted-foreground">Diesen Bereich gibt es nicht (mehr).</p>
          ) : !data || !node ? (
            <p className="text-sm text-muted-foreground">
              {detail.error?.message ?? 'Diese Datei gibt es nicht (mehr).'}
            </p>
          ) : shownTab === 'details' ? (
            <Details detail={data} />
          ) : shownTab === 'activity' ? (
            <ActivityFeed
              events={data.events}
              empty={`Mit ${folder ? 'diesem Ordner' : 'dieser Datei'} ist noch nichts passiert.`}
            />
          ) : (
            <Versions detail={data} />
          )}
        </div>
        {node && hasPagePreview(node) && (
          <div className="shrink-0 px-3 pb-3">
            <PagePreview
              key={`${node.id}-${node.versionId}`}
              node={node}
              shape={held?.shape ?? null}
            />
          </div>
        )}
        {node && tools.length > 0 && (
          <footer className="flex shrink-0 items-center gap-1 px-3 pb-2">
            {tools.map((action) => {
              const name = action.label.replace(' …', '');
              const deletes = DELETING.includes(action.label);
              return (
                <Button
                  key={action.label}
                  aria-label={name}
                  size="icon"
                  onPress={() => {
                    action.onSelect();
                    if (action.label === 'Löschen') close();
                  }}
                  variant="ghost"
                  title={name}
                  className={deletes ? 'ml-auto' : undefined}
                >
                  {action.label === 'Aus Favoriten entfernen' ? (
                    <StarIcon weight="fill" />
                  ) : (
                    action.icon
                  )}
                </Button>
              );
            })}
          </footer>
        )}
      </SidePanel>
    </PanelPresence>
  );
}
