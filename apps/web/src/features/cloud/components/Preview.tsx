import { cloneElement, isValidElement, useEffect, useEffectEvent, useState } from 'react';
import { useSearchParams } from 'react-router';
import { cloudAccessAtLeast, type CloudNodeDetail } from '@slider/shared';
import { useCloudNode } from '@/lib/api';
import { formatDateTime, formatFileSize, formatRelativeTime } from '@/lib/format';
import { isTextTarget } from '@/lib/dom';
import { CLOUD_FILE_PARAM } from '@/lib/routes';
import { SegmentedControl } from '@/components/segmented-control';
import { PanelPresence } from '@/components/motion';
import { SidePanel } from '@/components/side-panel';
import { useCloud } from '../hooks/useCloud';
import { useOnThisComputer } from '../lib/computer';
import { FILE_KINDS } from '../lib/kinds';
import { ActivityFeed } from './ActivityFeed';
import { AreaMark } from './AreaMark';
import { FileIcon } from './FileIcon';
import { FileName } from './FileName';
import { VersionList } from './VersionList';
import { NodeNameInput } from './NodeNameInput';
import { hasPagePreview, PagePreview, usePreviewShape } from './PagePreview';
import { overlayOpen } from '@/lib/overlays';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { ActionMenu } from '@/components/action-menu';
import { UserAvatar } from '@/components/user-avatar';
import {
  ArrowSquareOutIcon,
  FolderOpenIcon,
  GlobeIcon,
  LockSimpleIcon,
  UserPlusIcon,
  UsersIcon,
  XIcon,
} from '@phosphor-icons/react';

const TABS = [
  { value: 'details', label: 'Details' },
  { value: 'activity', label: 'Aktivität' },
  { value: 'versions', label: 'Fassungen' },
] as const;
type Tab = (typeof TABS)[number]['value'];

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className="shrink-0 text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right text-sm text-foreground">{children}</dd>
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
  // One's own files: by one's name and picture, as an area by its mark (the side bar's).
  const own = !area && node.areaId === null && node.owner.id === userId;
  // Reached only through a share: where it lies is its owner's business.
  const top = area?.name ?? (own ? node.owner.name : 'Geteilt');
  return (
    <div className="flex flex-col gap-4">
      <dl className="flex flex-col divide-y divide-border">
        <Fact label="Art">{folder ? 'Ordner' : FILE_KINDS[node.fileType ?? 'other'].label}</Fact>
        {!folder && <Fact label="Größe">{formatFileSize(node.sizeBytes)}</Fact>}
        <Fact label="Ort">
          <span className="inline-flex max-w-full items-center gap-2">
            {area ? (
              <AreaMark area={area} size="md" />
            ) : (
              own && <UserAvatar author={node.owner} size="sm" nativeTitle={false} />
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
      <section aria-label="Wer es sieht" className="flex flex-col gap-2.5">
        <h3 className="text-xs font-medium text-muted-foreground">Wer es sieht</h3>
        <p className="flex items-center gap-2.5 text-sm text-muted-foreground">
          {audience.kind === 'owner' ? (
            <LockSimpleIcon className="size-4 shrink-0 text-muted-foreground" />
          ) : (
            <UsersIcon className="size-4 shrink-0 text-muted-foreground" />
          )}
          {audience.kind === 'owner'
            ? `Nur ${node.owner.name}`
            : audience.kind === 'workspace'
              ? `Alle im Workspace | ${audience.count} ${audience.count === 1 ? 'Person' : 'Personen'}`
              : `Bereich ${area?.name ?? ''} | ${audience.count} ${audience.count === 1 ? 'Person' : 'Personen'}`}
        </p>
        {people.map(
          (share) =>
            share.user && (
              <p key={share.id} className="flex items-center gap-2.5 text-sm text-muted-foreground">
                <UserAvatar author={share.user} size="sm" nativeTitle={false} />
                <span className="min-w-0 flex-1 truncate">{share.user.name}</span>
                <span className="text-muted-foreground">
                  {share.role === 'edit' ? 'Kann bearbeiten' : 'Kann ansehen'}
                </span>
              </p>
            ),
        )}
        {link && (
          <p className="flex items-center gap-2.5 text-sm text-muted-foreground">
            <GlobeIcon className="size-4 shrink-0 text-muted-foreground" />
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

/** What stands as an icon at the panel's foot (the user, 2026-12-16); the rest behind „…“. */
const AT_HAND = ['Umbenennen', 'Verschieben …', 'Löschen'];

// ── The whole view ──────────────────────────────────────────────────────────

/**
 * „Details“: what there is to know about a file or folder, in a panel beside the list – its pages
 * to leaf through, facts and who sees it, what happened to it, its versions. The file itself
 * opens in its app (`ui.open`).
 */
export function Preview() {
  const ui = useCloud();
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
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!nodeId || event.key !== 'Escape' || event.defaultPrevented) return;
    if (isTextTarget(event.target) || overlayOpen()) return;
    event.preventDefault();
    close();
  });
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!nodeId || (!held && !detail.isError)) return <PanelPresence loading={!!nodeId} />;
  const data = detail.isError ? undefined : held?.detail;
  const node = data?.node;
  const editable = node ? cloudAccessAtLeast(node.access, 'edit') : false;
  const why = node ? ui.cannotOpen(node) : null;
  const way = node && !node.deleted ? ui.toComputer([node]) : null;
  const shownTab = tab === 'versions' && node?.kind !== 'file' ? 'details' : tab;
  const actions = node
    ? ui
        .actionsFor([node])
        .filter((action) => action.label !== 'Details')
        .map((action) =>
          action.label === 'Löschen'
            ? {
                ...action,
                onSelect: () => {
                  action.onSelect();
                  close();
                },
              }
            : action,
        )
    : [];

  return (
    // The side panel: the header's right end steps aside for it (`data-cloud-panel`,
    // `AppHeader`).
    <PanelPresence>
      <SidePanel aria-label={node ? `Details zu „${node.name}“` : 'Details'}>
        {/* 12px from the panel's edges, as its content; its rows level with the page's beside it
          (the user, 2026-12-16): the mark and the name over the title's and the path's rows (20–
          88), „Öffnen“ and the way to the computer on the toolbar's (90–126). No line under it. */}
        <header className="page-head flex shrink-0 flex-col px-3 pt-3">
          <div className="flex h-17 items-start gap-3">
            {node ? (
              <FileIcon kind={node.kind} type={node.fileType} size={56} />
            ) : (
              <span className="size-14" />
            )}
            <div className="flex h-14 min-w-0 flex-1 items-center">
              <h2 className="flex min-w-0 text-lg font-semibold text-foreground">
                {node && ui.renaming?.where === 'preview' && ui.renaming.id === node.id ? (
                  <NodeNameInput node={node} />
                ) : (
                  <span className="flex min-w-0" title={node?.name}>
                    {node ? <FileName node={node} /> : ' '}
                  </span>
                )}
              </h2>
            </div>
            {node && (
              <ActionMenu
                label={`Aktionen für „${node.name}“`}
                triggerSize="icon-sm"
                actions={actions.filter((action) => !AT_HAND.includes(action.label))}
              />
            )}
            <Button
              aria-label="Details schließen (Esc)"
              size="icon-sm"
              onPress={() => close()}
              variant="ghost"
              title="Details schließen (Esc)"
            >
              <XIcon />
            </Button>
          </div>
          {node && (
            <div className="mt-0.5 flex h-9 items-center gap-1">
              {/* „Öffnen“ always first; beside it the way to the computer – the download in the
                browser, the Finder in Cloud's app. Where nothing here opens it, that one leads. */}
              <Button
                variant={why ? 'outline' : 'default'}
                isPending={ui.fetching.get(node.id) === 'loading'}
                isDisabled={!!why}
                title={why ?? undefined}
                onPress={() => ui.open(node)}
                className="flex-1"
              >
                {ui.fetching.get(node.id) === 'loading' ? (
                  <Spinner data-icon="inline-start" />
                ) : node.kind === 'folder' ? (
                  <FolderOpenIcon data-icon="inline-start" />
                ) : (
                  <ArrowSquareOutIcon data-icon="inline-start" />
                )}
                Öffnen
              </Button>
              {way && (
                <Button
                  variant={why ? 'default' : 'outline'}
                  onPress={way.onSelect}
                  className="flex-1"
                >
                  {isValidElement<{ 'data-icon'?: string }>(way.icon) &&
                    cloneElement(way.icon, { 'data-icon': 'inline-start' })}
                  {way.label}
                </Button>
              )}
              {editable && ui.home?.sharing && (
                <Button variant="outline" onPress={() => ui.share(node)} className="flex-1">
                  <UserPlusIcon data-icon="inline-start" />
                  Teilen
                </Button>
              )}
            </div>
          )}
        </header>
        {/* 12px from the panel's sides, as its head. Above, the row of air the page leaves under its
          toolbar (8 + the tiles' 36): the preview starts where the first tile does, the tabs under
          it (the user, 2026-12-16). */}
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-3 pt-11 pb-3">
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
            <ActivityFeed
              events={data.events}
              compact
              empty="Mit dieser Datei ist noch nichts passiert."
            />
          ) : (
            <Versions detail={data} />
          )}
        </div>
        {/* Its foot (the user, 2026-12-16): what changes it, as icons – the rest behind „…“. */}
        {node && actions.some((action) => AT_HAND.includes(action.label)) && (
          <footer className="flex shrink-0 items-center gap-1 px-3 pb-3">
            {actions
              .filter((action) => AT_HAND.includes(action.label))
              .map((action) => (
                <Button
                  key={action.label}
                  aria-label={action.label.replace(' …', '')}
                  size="icon"
                  onPress={action.onSelect}
                  variant="ghost"
                  title={action.label.replace(' …', '')}
                >
                  {action.icon}
                </Button>
              ))}
          </footer>
        )}
      </SidePanel>
    </PanelPresence>
  );
}
