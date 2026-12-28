import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { cloudExtension, type CloudArea, type CloudNodeDetail } from '@slider/shared';
import { useCloudNode, useCloudPeople } from '@/lib/api';
import { formatDateTime, formatFileSize, formatRelativeTime, pluralize } from '@/lib/format';
import { pageRowsClass } from '@/lib/page-row';
import { CLOUD_FILE_PARAM } from '@/lib/routes';
import { PanelPresence, TabSlide } from '@/components/motion';
import {
  PanelBody,
  PanelFact,
  PanelFoot,
  PanelHead,
  PanelNote,
  PanelRow,
  PanelSection,
  PanelTabs,
  PanelTool,
} from '@/components/panel';
import { SidePanel } from '@/components/side-panel';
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
import { UserAvatar } from '@/components/user-avatar';
import { GlobeIcon, LockSimpleIcon, StarIcon, UsersIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

const TABS = [
  { value: 'details', label: t('Details') },
  { value: 'activity', label: t('Aktivität') },
  { value: 'versions', label: t('Versionen') },
] as const;
type Tab = (typeof TABS)[number]['value'];

const EVERYONE = <UsersIcon className="size-5 text-muted-foreground" />;
const ALONE = <LockSimpleIcon className="size-5 text-muted-foreground" />;
const everyone = (count: number) =>
  t('Alle im Workspace | {{amount}}', { amount: pluralize(count, t('Person'), t('Personen')) });

/** How much lies in a folder: „12 Dateien“, in an area's the areas under it before them. */
const inside = (files: number, areas = 0) =>
  [
    ...(areas > 0 ? [pluralize(areas, t('Bereich'), t('Bereiche'))] : []),
    ...(files > 0 || areas === 0 ? [pluralize(files, t('Datei'), t('Dateien'))] : []),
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
      <div className={pageRowsClass}>
        <PanelFact label={t('Art')}>{area.top ? t('Ordner') : t('Bereich')}</PanelFact>
        <PanelFact label={t('Inhalt')}>
          {inside(whole.fileCount, areasUnder(areas, area).length)}
        </PanelFact>
        <PanelFact label={t('Größe')}>{formatFileSize(whole.sizeBytes)}</PanelFact>
        {!area.top && (
          <PanelFact label={t('Ort')}>
            {areasAbove(areas, area)
              .map((each) => each.name)
              .join(' › ') || FILES_NAME}
          </PanelFact>
        )}
        {whole.activeAt && (
          <PanelFact label={t('Geändert')}>
            <span title={formatDateTime(whole.activeAt)}>{formatRelativeTime(whole.activeAt)}</span>
          </PanelFact>
        )}
        {!area.top && (
          <PanelFact label={t('Angelegt')}>
            <span title={formatDateTime(area.createdAt)}>{formatRelativeTime(area.createdAt)}</span>
          </PanelFact>
        )}
      </div>
      <PanelSection title={t('Wer es sieht')}>
        {area.personal ? (
          <PanelRow mark={ALONE}>
            {t('Nur {{name}}', { name: area.members[0]?.name ?? t('du') })}
          </PanelRow>
        ) : !sees ? (
          <PanelRow mark={EVERYONE}>
            {people ? everyone(people.length) : t('Alle im Workspace')}
          </PanelRow>
        ) : (
          people?.filter(sees).map((person) => (
            <PanelRow
              key={person.id}
              mark={<UserAvatar author={person} size="sm" />}
              more={titles.get(person.id)}
            >
              {person.name}
            </PanelRow>
          ))
        )}
      </PanelSection>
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
  const top = (area?.top ? FILES_NAME : area?.name) ?? (own ? node.owner.name : t('Geteilt'));
  return (
    <div className={pageRowsClass}>
      <div className={pageRowsClass}>
        <PanelFact label={t('Art')}>
          {folder ? t('Ordner') : FILE_KINDS[node.fileType ?? 'other'].label}
          {ending && ` | .${ending}`}
        </PanelFact>
        {folder && <PanelFact label={t('Inhalt')}>{inside(node.fileCount ?? 0)}</PanelFact>}
        <PanelFact label={t('Größe')}>{formatFileSize(node.sizeBytes)}</PanelFact>
        <PanelFact label={t('Ort')}>
          <span className="flex items-center gap-2">
            {area ? (
              <AreaMark area={area} size="md" />
            ) : (
              own && <UserAvatar author={node.owner} size="sm" />
            )}
            <span className="truncate">{[top, ...path.map((each) => each.name)].join(' › ')}</span>
          </span>
        </PanelFact>
        <PanelFact label={t('Geändert')}>
          <span title={formatDateTime(node.updatedAt)}>
            {formatRelativeTime(node.updatedAt)} | {node.updatedBy.name}
          </span>
        </PanelFact>
        <PanelFact label={folder ? t('Angelegt') : t('Hochgeladen')}>
          <span title={formatDateTime(node.createdAt)}>
            {formatRelativeTime(node.createdAt)} | {node.owner.name}
          </span>
        </PanelFact>
        {!folder && <PanelFact label={t('Versionen')}>{node.versionCount}</PanelFact>}
        {here && <PanelFact label={t('Auf diesem Computer')}>{t('Ja')}</PanelFact>}
      </div>
      <PanelSection title={t('Wer es sieht')}>
        <PanelRow mark={audience.kind === 'owner' ? ALONE : EVERYONE}>
          {audience.kind === 'owner'
            ? t('Nur {{name}}', { name: node.owner.name })
            : audience.kind === 'workspace'
              ? everyone(audience.count)
              : t('Bereich {{name}} | {{amount}}', {
                  name: area?.name ?? '',
                  amount: pluralize(audience.count, t('Person'), t('Personen')),
                })}
        </PanelRow>
        {people.map(
          (share) =>
            share.user && (
              <PanelRow
                key={share.id}
                mark={<UserAvatar author={share.user} size="sm" />}
                more={share.role === 'edit' ? t('Kann bearbeiten') : t('Kann ansehen')}
              >
                {share.user.name}
              </PanelRow>
            ),
        )}
        {link && (
          <PanelRow mark={<GlobeIcon className="size-5 text-muted-foreground" />}>
            {t('Jede Person mit dem Link')}
          </PanelRow>
        )}
      </PanelSection>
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
  t('Wiederherstellen'),
  t('Herunterladen'),
  t('Im Finder zeigen'),
  t('Umbenennen'),
  t('Verschieben …'),
  t('Teilen …'),
  t('Zu Favoriten'),
  t('Aus Favoriten entfernen'),
];
const DELETING = [t('Löschen'), t('Endgültig löschen')];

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
        aria-label={name ? t('Details zu „{{name}}“', { name: node?.name ?? name }) : t('Details')}
        onClose={() => close()}
      >
        <PanelHead
          title={name}
          typed={
            node && ui.renaming?.where === 'preview' && ui.renaming.id === node.id ? (
              <NodeNameInput node={node} />
            ) : undefined
          }
          closeLabel={t('Details schließen (Esc)')}
          onClose={() => close()}
        />
        {node && (
          <PanelTabs
            label={folder ? t('Zum Ordner') : t('Zur Datei')}
            segments={TABS.filter((each) => each.value !== 'versions' || node.kind === 'file')}
            value={shownTab}
            onChange={setTab}
          />
        )}
        {/* Another tab or file starts at its top. */}
        <TabSlide
          fill
          tab={{ of: `file-${asked}`, at: [TABS.findIndex((each) => each.value === shownTab)] }}
        >
          <PanelBody key={`${asked}-${shownTab}`}>
            {area ? (
              <AreaDetails area={area} />
            ) : areaId !== null ? (
              <PanelNote>{t('Diesen Bereich gibt es nicht (mehr).')}</PanelNote>
            ) : !data || !node ? (
              <PanelNote>
                {detail.error?.message ?? t('Diese Datei gibt es nicht (mehr).')}
              </PanelNote>
            ) : shownTab === 'details' ? (
              <Details detail={data} />
            ) : shownTab === 'activity' ? (
              <ActivityFeed
                events={data.events}
                empty={t('Mit {{value}} ist noch nichts passiert.', {
                  value: folder ? t('diesem Ordner') : t('dieser Datei'),
                })}
              />
            ) : (
              <Versions detail={data} />
            )}
          </PanelBody>
        </TabSlide>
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
          <PanelFoot>
            {tools.map((action) => (
              <PanelTool
                key={action.label}
                label={action.label.replace(' …', '')}
                apart={DELETING.includes(action.label)}
                onPress={() => {
                  action.onSelect();
                  if (action.label === t('Löschen')) close();
                }}
              >
                {action.label === t('Aus Favoriten entfernen') ? (
                  <StarIcon weight="fill" />
                ) : (
                  action.icon
                )}
              </PanelTool>
            ))}
          </PanelFoot>
        )}
      </SidePanel>
    </PanelPresence>
  );
}
