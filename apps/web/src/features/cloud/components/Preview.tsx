import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { cloudExtension, type CloudNodeDetail } from '@slider/shared';
import { useCloudNode } from '@/lib/api';
import { formatDateTime, formatFileSize, formatRelativeTime, pluralize } from '@/lib/format';
import { pageRowsClass, rowHeightClass, twoRowsClass } from '@/lib/page-row';
import { CLOUD_FILE_PARAM } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { SegmentedControl } from '@/components/segmented-control';
import { PanelPresence } from '@/components/motion';
import { SidePanel, SidePanelClose } from '@/components/side-panel';
import { useCloud } from '../hooks/useCloud';
import { shownName, useShowExtensions } from '../hooks/useShowExtensions';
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
  { value: 'versions', label: 'Fassungen' },
] as const;
type Tab = (typeof TABS)[number]['value'];

/**
 * A row of the grid and the room to the next, its line in the middle of that room (`-my-0.5` around
 * them): the words level with the side bar's.
 */
function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-4 pointer-coarse:min-h-10">
      <dt className="shrink-0 text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right text-sm text-foreground">{children}</dd>
    </div>
  );
}

const SEEN_BY = cn('flex items-center gap-2.5 text-sm text-muted-foreground', rowHeightClass);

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
  const top = area?.name ?? (own ? node.owner.name : 'Geteilt');
  return (
    <div className={pageRowsClass}>
      <dl className="-my-0.5 flex flex-col divide-y divide-border">
        <Fact label="Art">
          {folder ? 'Ordner' : FILE_KINDS[node.fileType ?? 'other'].label}
          {ending && ` | .${ending}`}
        </Fact>
        {!folder && <Fact label="Größe">{formatFileSize(node.sizeBytes)}</Fact>}
        <Fact label="Ort">
          <span className="flex items-center justify-end gap-2">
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
        {!folder && <Fact label="Fassungen">{node.versionCount}</Fact>}
        {here && <Fact label="Auf diesem Computer">Ja</Fact>}
      </dl>
      <section aria-label="Wer es sieht" className={pageRowsClass}>
        <h3
          className={cn(
            'flex items-center text-xs font-medium text-muted-foreground',
            rowHeightClass,
          )}
        >
          Wer es sieht
        </h3>
        <p className={SEEN_BY}>
          {audience.kind === 'owner' ? (
            <LockSimpleIcon className="size-4 shrink-0" />
          ) : (
            <UsersIcon className="size-4 shrink-0" />
          )}
          {audience.kind === 'owner'
            ? `Nur ${node.owner.name}`
            : audience.kind === 'workspace'
              ? `Alle im Workspace | ${pluralize(audience.count, 'Person', 'Personen')}`
              : `Bereich ${area?.name ?? ''} | ${pluralize(audience.count, 'Person', 'Personen')}`}
        </p>
        {people.map(
          (share) =>
            share.user && (
              <p key={share.id} className={SEEN_BY}>
                <UserAvatar author={share.user} size="sm" />
                <span className="min-w-0 flex-1 truncate">{share.user.name}</span>
                <span>{share.role === 'edit' ? 'Kann bearbeiten' : 'Kann ansehen'}</span>
              </p>
            ),
        )}
        {link && (
          <p className={SEEN_BY}>
            <GlobeIcon className="size-4 shrink-0" />
            Jede Person mit dem Link
          </p>
        )}
      </section>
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
 * „Details“: what there is to know about a file or folder, in a panel beside the list – its pages
 * to leaf through, facts and who sees it, what happened to it, its versions. All of it on the row
 * grid (the user, 2026-12-27): two rows for the name, the pages, the tabs, the tools as the last.
 */
export function Preview() {
  const ui = useCloud();
  const extensions = useShowExtensions();
  const [params, setParams] = useSearchParams();
  const asked = params.get(CLOUD_FILE_PARAM);
  // Deleted here (⌫ right after the click came before the details did): nothing to ask for.
  const gone = asked !== null && ui.gone.has(asked);
  const nodeId = gone ? null : asked;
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
  useEscapeToClose(!!nodeId, close);

  if (!nodeId || (!held && !detail.isError)) return <PanelPresence loading={!!nodeId} />;
  const data = detail.isError ? undefined : held?.detail;
  const node = data?.node;
  const shownTab = tab === 'versions' && node?.kind !== 'file' ? 'details' : tab;
  const actions = node ? ui.actionsFor([node]) : [];
  const tools = [...TOOLS, ...DELETING].flatMap(
    (label) => actions.find((action) => action.label === label) ?? [],
  );

  return (
    <PanelPresence>
      <SidePanel
        aria-label={node ? `Details zu „${node.name}“` : 'Details'}
        onClose={() => close()}
      >
        {/* The way out and the name, nothing else; a long name goes on in the second row, else that
          is free (the user, 2026-12-27). */}
        <header className={cn('page-head flex shrink-0 items-start gap-2 px-3', twoRowsClass)}>
          <SidePanelClose label="Details schließen (Esc)" onPress={() => close()} />
          {node && ui.renaming?.where === 'preview' && ui.renaming.id === node.id ? (
            <h2 className="min-w-0 flex-1">
              <NodeNameInput node={node} />
            </h2>
          ) : (
            // A line is a row and the room to the next: each in the middle of its row.
            <h2
              title={node?.name}
              className="-mt-0.5 line-clamp-2 min-w-0 flex-1 text-lg leading-9 font-semibold wrap-anywhere text-foreground pointer-coarse:leading-10"
            >
              {node && shownName(node, extensions)}
            </h2>
          )}
        </header>
        <div className="mt-1 flex flex-1 flex-col gap-1 overflow-y-auto px-3 pb-3 *:shrink-0">
          {node && hasPagePreview(node) && (
            <PagePreview
              key={`${node.id}-${node.versionId}`}
              node={node}
              shape={held?.shape ?? null}
            />
          )}
          {node && (
            <SegmentedControl
              label="Zur Datei"
              fill
              className="shrink-0"
              segments={TABS.filter((each) => each.value !== 'versions' || node.kind === 'file')}
              value={shownTab}
              onChange={setTab}
            />
          )}
          {!data || !node ? (
            <p className="text-sm text-muted-foreground">
              {detail.error?.message ?? 'Diese Datei gibt es nicht (mehr).'}
            </p>
          ) : shownTab === 'details' ? (
            <Details detail={data} />
          ) : shownTab === 'activity' ? (
            <ActivityFeed events={data.events} empty="Mit dieser Datei ist noch nichts passiert." />
          ) : (
            <Versions detail={data} />
          )}
        </div>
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
