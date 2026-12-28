import { useState, type ComponentProps, type ReactNode } from 'react';
import { API_PREFIX, cloudPaths, type CloudAgentDetail, type CloudAgentFile } from '@slider/shared';
import {
  useCloudAgentFile,
  useSetCloudAgentFileAside,
  useTakeCloudAgentDesk,
  useTakeCloudAgentFile,
} from '@/lib/api';
import { routes } from '@/lib/routes';
import { useViewChoice } from '@/lib/view-choice';
import { TabSlide, type TabPlace } from '@/components/motion';
import { SegmentedControl } from '@/components/segmented-control';
import { cn } from '@/lib/utils';
import { pageRowClass, pageRowsClass, rowMarkClass } from '@/lib/page-row';
import { PanelBody, PanelFoot } from '@/components/panel';
import { fileHref, namedBy, namedHref, type Named } from '../lib/named';
import { DeskIcon, DeskPicture } from './DeskPicture';
import { FolderTile, PictureTile, TILE_CAPTION, TILE_GRID, TileName } from './FileBrowser';
import { NamedIcon } from './Named';
import { Button } from '@/components/ui/button';
import { GridList, GridListItem, itemControlProps } from '@/components/ui/grid-list';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import type { ShowToast } from '@/lib/toast';
import {
  ArrowUUpLeftIcon,
  CheckIcon,
  ListBulletsIcon,
  SquaresFourIcon,
  XIcon,
} from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

const SIDES = [
  { value: 'after', label: t('Neu') },
  { value: 'before', label: t('Original') },
] as const;

/**
 * What the agent did with a thing, in words – and where it lies. For one from before, that
 * still waits to be taken over: what is to be done.
 */
function deskLine(file: CloudAgentFile): string {
  const waits = file.status === 'open';
  switch (file.kind) {
    case 'new':
      return `${waits ? t('Neue Datei') : t('Neu')} | ${file.where}`;
    case 'change':
      return `${waits ? t('Änderung') : t('Geändert')} | ${file.where}`;
    case 'folder':
      return t('Neuer Ordner | {{where}}', { where: file.where });
    case 'move':
      return t('{{value}} nach {{where}}', {
        value: waits ? t('Verschieben') : t('Verschoben'),
        where: file.where,
      });
    case 'rename':
      return t('{{value}} | bisher „{{from}}“', {
        value: waits ? t('Umbenennen') : t('Umbenannt'),
        from: file.from ?? '',
      });
    case 'delete':
      return waits ? t('Löschen | {{where}}', { where: file.where }) : t('Gelöscht');
    case 'deck':
      return t('Neue Präsentation');
    case 'deck-change':
      return waits ? t('Geänderte Präsentation') : t('Geändert');
  }
}

/** A desk file's text over the page – for a change, the original beside it. */
function DeskFileDialog({
  workspaceId,
  agentId,
  file,
  onClose,
}: {
  workspaceId: string;
  agentId: string;
  file: CloudAgentFile;
  onClose: () => void;
}) {
  const content = useCloudAgentFile(workspaceId, agentId, file.id);
  const [side, setSide] = useState<(typeof SIDES)[number]['value']>('after');
  const original = content.data?.original ?? null;
  return (
    <Dialog
      isOpen
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogHeader className="min-w-0">
        <DialogTitle className="truncate pr-8">{file.name}</DialogTitle>
        <DialogDescription>{deskLine(file)}</DialogDescription>
      </DialogHeader>
      {original !== null && (
        <SegmentedControl
          label={t('Version')}
          segments={SIDES}
          value={side}
          onChange={setSide}
          className="self-start"
        />
      )}
      {content.isPending ? (
        <Skeleton aria-hidden className="h-64" />
      ) : content.isError ? (
        <p className="text-sm text-destructive">{content.error.message}</p>
      ) : (
        <pre className="max-h-[60vh] overflow-auto rounded-lg bg-muted p-4 font-mono text-xs break-words whitespace-pre-wrap text-foreground select-text">
          {side === 'before' && original !== null ? original : content.data.content}
        </pre>
      )}
      <DialogFooter className="flex-wrap">
        <Button variant="ghost" onPress={onClose}>
          {t('Schließen')}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

const DESK_VIEWS = ['tiles', 'list'] as const;

/** What lies on the desk opens in a tab of its own: the chat stays where it is. */
const BESIDE = { target: '_blank', rel: 'noopener' } as const;

/** One thing on the desk as a row, as a file's: its mark, its name, muted what it is. */
function DeskRow({
  item,
  mark,
  name,
  line,
  faded = false,
  children,
}: {
  item: Omit<ComponentProps<typeof GridListItem>, 'className' | 'children'>;
  mark: ReactNode;
  name: string;
  line: string;
  faded?: boolean;
  /** At its end: its state, what one does with it. */
  children?: ReactNode;
}) {
  return (
    <GridListItem
      {...item}
      className={cn(
        pageRowClass,
        'flex gap-3',
        (item.href || item.onAction) && 'cursor-pointer',
        faded && 'opacity-60',
      )}
    >
      <span className={rowMarkClass}>{mark}</span>
      <span className="flex min-w-0 flex-1 items-center gap-2 text-sm">
        <span title={name} className="truncate text-foreground">
          {name}
        </span>
        <span title={line} className="min-w-0 flex-1 truncate text-muted-foreground">
          {line}
        </span>
      </span>
      {children}
    </GridListItem>
  );
}

/**
 * One thing on the desk, drawn as the files are – a tile with its picture, or a row: its name
 * opens the file, folder or presentation itself in a new tab, and its person takes back what the
 * agent did („Zurücknehmen“). One from before, still waiting, is taken over or put aside as then.
 */
function DeskItem({
  workspaceId,
  notify,
  agent,
  file,
  view,
  index,
  onShow,
}: {
  workspaceId: string;
  notify: ShowToast;
  agent: CloudAgentDetail;
  file: CloudAgentFile;
  view: (typeof DESK_VIEWS)[number];
  index: number;
  onShow: () => void;
}) {
  const take = useTakeCloudAgentFile(workspaceId, agent.id);
  const aside = useSetCloudAgentFileAside(workspaceId, agent.id);
  const refused = (error: Error) => notify(error.message, 'danger');
  const waits = file.status === 'open';
  const gone = file.status === 'discarded' || file.kind === 'delete';
  const nodeId = file.nodeId;
  const shows = waits && (file.kind === 'new' || file.kind === 'change');
  const href =
    nodeId && !gone && !waits
      ? file.kind === 'folder'
        ? routes.cloudFolder(workspaceId, nodeId)
        : fileHref(workspaceId, { id: nodeId, name: file.name })
      : undefined;
  // In a row as small as its menu elsewhere, 28px.
  const size = view === 'list' ? 'icon-sm' : 'icon';
  const state =
    file.status === 'discarded' ? <Badge variant="secondary">{t('Zurückgenommen')}</Badge> : null;
  const actions = agent.mine && (waits || file.undoable) && (
    <span {...itemControlProps} className="flex shrink-0 items-center gap-0.5">
      {waits ? (
        <>
          <Button
            aria-label={t('„{{name}}“ übernehmen', { name: file.name })}
            title={t('Übernehmen')}
            size={size}
            isDisabled={take.isPending}
            onPress={() => take.mutate(file.id, { onError: refused })}
            variant="ghost"
          >
            <CheckIcon />
          </Button>
          <Button
            aria-label={t('„{{name}}“ verwerfen', { name: file.name })}
            title={t('Verwerfen')}
            size={size}
            onPress={() => aside.mutate({ file, aside: true }, { onError: refused })}
            variant="ghost"
          >
            <XIcon />
          </Button>
        </>
      ) : (
        <Button
          aria-label={t('„{{name}}“ zurücknehmen', { name: file.name })}
          title={t('Zurücknehmen')}
          size={size}
          isDisabled={aside.isPending}
          onPress={() => aside.mutate({ file, aside: true }, { onError: refused })}
          variant="ghost"
        >
          <ArrowUUpLeftIcon />
        </Button>
      )}
    </span>
  );
  const props = {
    id: file.id,
    textValue: file.name,
    ...(shows ? { onAction: onShow } : href && { href, ...BESIDE }),
  };
  if (view === 'list')
    return (
      <DeskRow
        item={props}
        mark={<DeskIcon file={file} />}
        name={file.name}
        line={deskLine(file)}
        faded={file.status === 'discarded'}
      >
        {state}
        {actions}
      </DeskRow>
    );
  const tile = { item: { props }, index };
  const label = (
    <>
      <TileName name={file.name} title={`${file.name} | ${deskLine(file)}`} />
      {actions}
    </>
  );
  if (file.kind === 'folder')
    return (
      <FolderTile {...tile} of={`schreibtisch:${file.id}`}>
        {state}
        {label}
      </FolderTile>
    );
  return (
    <PictureTile
      {...tile}
      picture={
        <>
          <DeskPicture file={file} />
          {state && <span className="absolute top-1.5 left-1.5 flex">{state}</span>}
        </>
      }
      caption={<div className={TILE_CAPTION}>{label}</div>}
    />
  );
}

/** What the agent found and named, on its desk beside what it made: a click opens it in a new tab. */
function FoundItem({
  workspaceId,
  named,
  view,
  index,
}: {
  workspaceId: string;
  named: Named;
  view: (typeof DESK_VIEWS)[number];
  index: number;
}) {
  const props = {
    id: named.id,
    textValue: named.name,
    href: namedHref(workspaceId, named),
    ...BESIDE,
  };
  if (view === 'list')
    return (
      <DeskRow
        item={props}
        mark={<NamedIcon named={named} />}
        name={named.name}
        line={t('Gefunden')}
      />
    );
  const tile = { item: { props }, index };
  const label = (
    <TileName name={named.name} title={t('{{name}} | Gefunden', { name: named.name })} />
  );
  if (named.kind === 'folder' || named.kind === 'area')
    return (
      <FolderTile {...tile} of={`schreibtisch:${named.id}`}>
        {label}
      </FolderTile>
    );
  return (
    <PictureTile
      {...tile}
      picture={
        // A file's small picture where there is one, as on its tile in the files.
        <DeskPicture
          file={{
            name: named.name,
            kind: named.kind === 'presentation' ? 'deck' : 'change',
            // Named in an answer only: nothing says whether it has a picture – asked for.
            thumbnailUrl:
              named.kind === 'file' ? `${API_PREFIX}${cloudPaths.thumbnail(named.id)}` : null,
          }}
        />
      }
      caption={<div className={TILE_CAPTION}>{label}</div>}
    />
  );
}

/** What the agent found – and is not on its desk already, by what it did with it. */
function foundBy(agent: CloudAgentDetail): Named[] {
  const there = new Set(agent.files.flatMap((file) => [file.nodeId, file.deckId]));
  return namedBy(agent).filter((named) => !there.has(named.id));
}

/** Whether anything lies on the agent's desk at all. */
export const hasDesk = (agent: CloudAgentDetail) =>
  agent.files.length > 0 || foundBy(agent).length > 0;

/**
 * The agent's desk („Schreibtisch“), a tab of its panel: the quick way to all it made, changed and
 * found. Each opens the thing itself in a tab of its own, as a link of Cloud's (`fileHref`): a
 * folder and a page in Cloud, any other file as its details there; what the agent did its person
 * takes back from here.
 */
export function AgentDesk({
  agent,
  workspaceId,
  notify,
  tab,
}: {
  agent: CloudAgentDetail;
  workspaceId: string;
  notify: ShowToast;
  /** Its place among the panel's tabs, its views within it. */
  tab: TabPlace;
}) {
  const take = useTakeCloudAgentDesk(workspaceId, agent.id);
  const [shown, setShown] = useState<CloudAgentFile | null>(null);
  const open = agent.files.filter((file) => file.status === 'open');
  // The latest first. What it found stands after what it did.
  const files = [...agent.files].reverse();
  const found = foundBy(agent);
  const [view, setView] = useViewChoice('slider.cloud.desk-view', DESK_VIEWS, 'tiles');
  const takeAll = () =>
    take.mutate(undefined, {
      onSuccess: ({ taken, failed }) => {
        // One message: the toast holds one, a second would wipe the first.
        const [first] = failed;
        if (!first) return;
        const why = `${first.name}: ${first.message}`;
        notify(
          taken > 0
            ? t('{{taken}} übernommen, {{failed}} nicht | {{why}}', {
                taken,
                failed: failed.length,
                why,
              })
            : failed.length > 1
              ? t('{{failed}} nicht übernommen | {{why}}', { failed: failed.length, why })
              : why,
          'danger',
        );
      },
      onError: (error) => notify(error.message, 'danger'),
    });
  const things = [
    ...files.map((file, index) => (
      <DeskItem
        key={file.id}
        workspaceId={workspaceId}
        notify={notify}
        agent={agent}
        file={file}
        view={view}
        index={index}
        onShow={() => setShown(file)}
      />
    )),
    ...found.map((named, index) => (
      <FoundItem
        key={named.id}
        workspaceId={workspaceId}
        named={named}
        view={view}
        index={files.length + index}
      />
    )),
  ];
  return (
    <>
      <TabSlide fill tab={{ ...tab, at: [...tab.at, DESK_VIEWS.indexOf(view)] }}>
        {/* 2px of the room over it inside: the tiles' focus ring, which its edge would cut. */}
        <PanelBody className="mt-0.5 pt-0.5">
          <GridList
            key={view}
            aria-label={t('Schreibtisch')}
            layout={view === 'tiles' ? 'grid' : 'stack'}
            className={
              view === 'tiles'
                ? // Its folders show no files, so their flap has nothing to blur – and glass in this
                  // panel's glass loses its round corners in Chrome. A phone draws the blur instead.
                  cn(
                    TILE_GRID,
                    '**:data-flap-ground:backdrop-filter-none [&_[data-flap-ground]_span]:filter-none',
                  )
                : pageRowsClass
            }
          >
            {things}
          </GridList>
        </PanelBody>
      </TabSlide>
      <PanelFoot>
        <SegmentedControl
          label={t('Ansicht')}
          iconOnly
          value={view}
          onChange={setView}
          segments={[
            { value: 'tiles', label: t('Kachelansicht'), icon: SquaresFourIcon },
            { value: 'list', label: t('Listenansicht'), icon: ListBulletsIcon },
          ]}
        />
        {agent.mine && open.length > 1 && (
          <Button className="ml-auto" onPress={takeAll} isDisabled={take.isPending}>
            {t('Alle übernehmen')}
          </Button>
        )}
      </PanelFoot>
      {shown && (
        <DeskFileDialog
          workspaceId={workspaceId}
          agentId={agent.id}
          file={shown}
          onClose={() => setShown(null)}
        />
      )}
    </>
  );
}
