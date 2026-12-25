import { createContext, use, useState } from 'react';
import { Link } from 'react-router';
import { API_PREFIX, cloudPaths, type CloudAgentDetail, type CloudAgentFile } from '@slider/shared';
import {
  useCloudAgentFile,
  useSetCloudAgentFileAside,
  useTakeCloudAgentDesk,
  useTakeCloudAgentFile,
} from '@/lib/api';
import { routes } from '@/lib/routes';
import { useViewChoice } from '@/lib/view-choice';
import { SegmentedControl } from '@/components/segmented-control';
import { cn } from '@/lib/utils';
import { pageRowClass, pageRowsClass, rowMarkClass } from '@/lib/page-row';
import { fileHref, namedBy, namedHref, type Named } from '../lib/named';
import { DeskIcon, DeskPicture } from './DeskPicture';
import { FolderTile, PictureTile, TILE_CAPTION, TILE_GRID, TileName } from './FileBrowser';
import { NamedIcon } from './Named';
import { Button } from '@/components/ui/button';
import { GridList, itemControlProps } from '@/components/ui/grid-list';
import { InlineButton } from '@/components/ui/link';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { ShowToast } from '@/lib/toast';
import {
  ArrowUUpLeftIcon,
  CheckIcon,
  ListBulletsIcon,
  SquaresFourIcon,
  XIcon,
} from '@phosphor-icons/react';

/** Where the desk stands: the agent's page. */
const DeskHost = createContext<{ workspaceId: string; notify: ShowToast }>({
  workspaceId: '',
  notify: () => {},
});

const SIDES = [
  { value: 'after', label: 'Neu' },
  { value: 'before', label: 'Original' },
] as const;

/**
 * What the agent did with a thing, in words – and where it lies. For one from before, that
 * still waits to be taken over: what is to be done.
 */
function deskLine(file: CloudAgentFile): string {
  const waits = file.status === 'open';
  switch (file.kind) {
    case 'new':
      return `${waits ? 'Neue Datei' : 'Neu'} | ${file.where}`;
    case 'change':
      return `${waits ? 'Änderung' : 'Geändert'} | ${file.where}`;
    case 'folder':
      return `Neuer Ordner | ${file.where}`;
    case 'move':
      return `${waits ? 'Verschieben' : 'Verschoben'} nach ${file.where}`;
    case 'rename':
      return `${waits ? 'Umbenennen' : 'Umbenannt'} | bisher „${file.from ?? ''}“`;
    case 'delete':
      return waits ? `Löschen | ${file.where}` : 'Gelöscht';
    case 'deck':
      return 'Neue Präsentation';
    case 'deck-change':
      return waits ? 'Geänderte Präsentation' : 'Geändert';
  }
}

/** A desk file's text over the page – for a change, the original beside it. */
function DeskFileDialog({
  agentId,
  file,
  onClose,
}: {
  agentId: string;
  file: CloudAgentFile;
  onClose: () => void;
}) {
  const host = use(DeskHost);
  const content = useCloudAgentFile(host.workspaceId, agentId, file.id);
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
        {deskLine(file) && <DialogDescription>{deskLine(file)}</DialogDescription>}
      </DialogHeader>
      {original !== null && (
        <SegmentedControl
          label="Fassung"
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
          Schließen
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

const DESK_VIEWS = ['tiles', 'list'] as const;

/** What lies on the desk opens in a tab of its own: the chat stays where it is. */
const BESIDE = { target: '_blank', rel: 'noopener' } as const;

/**
 * One thing on the desk, drawn as the files are – a tile with its picture, or a row: its name
 * opens the file, folder or presentation itself in a new tab, and its person takes back what the
 * agent did („Zurücknehmen“). One from before, still waiting, is taken over or put aside as then.
 */
function DeskItem({
  agent,
  file,
  view,
  index,
  onShow,
}: {
  agent: CloudAgentDetail;
  file: CloudAgentFile;
  view: (typeof DESK_VIEWS)[number];
  index: number;
  onShow: () => void;
}) {
  const host = use(DeskHost);
  const take = useTakeCloudAgentFile(host.workspaceId, agent.id);
  const aside = useSetCloudAgentFileAside(host.workspaceId, agent.id);
  const refused = (error: Error) => host.notify(error.message, 'danger');
  const waits = file.status === 'open';
  const gone = file.status === 'discarded' || file.kind === 'delete';
  const nodeId = file.nodeId;
  const shows = waits && (file.kind === 'new' || file.kind === 'change');
  const href =
    nodeId && !gone && !waits
      ? file.kind === 'folder'
        ? routes.cloudFolder(host.workspaceId, nodeId)
        : fileHref(host.workspaceId, { id: nodeId, name: file.name })
      : undefined;
  const state =
    file.status === 'discarded' ? <Badge variant="secondary">Zurückgenommen</Badge> : null;
  const actions = agent.mine && (waits || file.undoable) && (
    <span {...itemControlProps} className="relative z-10 flex shrink-0 items-center gap-0.5">
      {waits ? (
        <>
          <Button
            aria-label={`„${file.name}“ übernehmen`}
            title="Übernehmen"
            size="icon"
            isDisabled={take.isPending}
            onPress={() => take.mutate(file.id, { onError: refused })}
            variant="ghost"
          >
            <CheckIcon />
          </Button>
          <Button
            aria-label={`„${file.name}“ verwerfen`}
            title="Verwerfen"
            size="icon"
            onPress={() => aside.mutate({ file, aside: true }, { onError: refused })}
            variant="ghost"
          >
            <XIcon />
          </Button>
        </>
      ) : (
        <Button
          aria-label={`„${file.name}“ zurücknehmen`}
          title="Zurücknehmen"
          size="icon"
          isDisabled={aside.isPending}
          onPress={() => aside.mutate({ file, aside: true }, { onError: refused })}
          variant="ghost"
        >
          <ArrowUUpLeftIcon />
        </Button>
      )}
    </span>
  );
  if (view === 'list') {
    // Its name covers the whole row: one click opens it.
    const cover =
      'truncate text-left text-sm font-medium text-foreground outline-none after:absolute after:inset-0';
    const name = shows ? (
      <InlineButton onPress={onShow} className={cover}>
        {file.name}
      </InlineButton>
    ) : href ? (
      <Link to={href} {...BESIDE} className={cover}>
        {file.name}
      </Link>
    ) : (
      <span className="truncate text-sm font-medium text-foreground">{file.name}</span>
    );
    return (
      <li
        className={cn(
          pageRowClass,
          'flex shrink-0 gap-3 has-[a:focus-visible,button:focus-visible]:ring-2 has-[a:focus-visible,button:focus-visible]:ring-ring/50',
          file.status === 'discarded' && 'opacity-60',
        )}
      >
        <span className={rowMarkClass}>
          <DeskIcon file={file} size={20} />
        </span>
        {/* One line, as a file's: what it is muted after its name. */}
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {name}
          <span className="truncate text-xs text-muted-foreground" title={deskLine(file)}>
            {deskLine(file)}
          </span>
        </span>
        {state}
        {actions}
      </li>
    );
  }
  const tile = {
    item: {
      props: {
        id: file.id,
        textValue: file.name,
        ...(shows ? { onAction: onShow } : href && { href, ...BESIDE }),
      },
    },
    index,
  };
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
  named,
  view,
  index,
}: {
  named: Named;
  view: (typeof DESK_VIEWS)[number];
  index: number;
}) {
  const host = use(DeskHost);
  const cover =
    'truncate text-left text-sm font-medium text-foreground outline-none after:absolute after:inset-0';
  const name = (
    <Link to={namedHref(host.workspaceId, named)} {...BESIDE} className={cover}>
      {named.name}
    </Link>
  );
  const meta = <span className="truncate text-xs text-muted-foreground">Gefunden</span>;
  const ring = 'has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/50';
  if (view === 'list')
    return (
      <li className={cn(pageRowClass, 'flex shrink-0 gap-3', ring)}>
        <span className={rowMarkClass}>
          <NamedIcon named={named} />
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {name}
          {meta}
        </span>
      </li>
    );
  const tile = {
    item: {
      props: {
        id: named.id,
        textValue: named.name,
        href: namedHref(host.workspaceId, named),
        ...BESIDE,
      },
    },
    index,
  };
  const label = <TileName name={named.name} title={`${named.name} | Gefunden`} />;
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
            nodeId: named.id,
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

/**
 * The agent's desk („Schreibtisch“): the quick way to all it made, changed and found – each
 * opens the thing itself, and what it did its person takes back from here.
 */
function Desk({ agent }: { agent: CloudAgentDetail }) {
  const host = use(DeskHost);
  const take = useTakeCloudAgentDesk(host.workspaceId, agent.id);
  const [shown, setShown] = useState<CloudAgentFile | null>(null);
  const open = agent.files.filter((file) => file.status === 'open');
  // The latest first. What it found stands after what it did – and only what is not there already.
  const files = [...agent.files].reverse();
  const there = new Set(files.flatMap((file) => [file.nodeId, file.deckId]));
  const found = namedBy(agent).filter((named) => !there.has(named.id));
  const empty = files.length === 0 && found.length === 0;
  const [view, setView] = useViewChoice('slider.cloud.desk-view', DESK_VIEWS, 'tiles');
  const takeAll = () =>
    take.mutate(undefined, {
      onSuccess: ({ taken, failed }) => {
        // One message: the toast holds one, a second would wipe the first.
        const [first] = failed;
        if (!first) return;
        const why = `${first.name}: ${first.message}`;
        host.notify(
          taken > 0
            ? `${taken} übernommen, ${failed.length} nicht | ${why}`
            : failed.length > 1
              ? `${failed.length} nicht übernommen | ${why}`
              : why,
          'danger',
        );
      },
      onError: (error) => host.notify(error.message, 'danger'),
    });
  const things = [
    ...files.map((file, index) => (
      <DeskItem
        key={file.id}
        agent={agent}
        file={file}
        view={view}
        index={index}
        onShow={() => setShown(file)}
      />
    )),
    ...found.map((named, index) => (
      <FoundItem key={named.id} named={named} view={view} index={files.length + index} />
    )),
  ];
  return (
    <Card role="region" aria-label="Schreibtisch" className="min-h-0 flex-1">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Schreibtisch
        </CardTitle>
        <CardAction className="flex items-center gap-2">
          {agent.mine && open.length > 1 && (
            <Button variant="secondary" size="xs" onPress={takeAll} isDisabled={take.isPending}>
              Alle übernehmen
            </Button>
          )}
          {!empty && (
            <SegmentedControl
              label="Ansicht"
              iconOnly
              value={view}
              onChange={setView}
              segments={[
                { value: 'tiles', label: 'Kachelansicht', icon: SquaresFourIcon },
                { value: 'list', label: 'Listenansicht', icon: ListBulletsIcon },
              ]}
            />
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col">
        {empty ? (
          <p className="text-sm text-muted-foreground">
            Was der Agent anlegt, ändert und findet, steht hier: Ein Klick öffnet es, und was er
            gemacht hat, nimmst du von hier zurück.
          </p>
        ) : (
          // Room for the focus ring, which the scroll box would cut.
          <div className="-mr-2 min-h-0 overflow-y-auto overscroll-contain p-0.5 pr-2">
            {view === 'tiles' ? (
              <GridList
                aria-label="Schreibtisch"
                layout="grid"
                // Its folders show no files, so their flap has nothing to blur – and glass in this
                // panel's glass loses its round corners in Chrome.
                className={cn(TILE_GRID, '**:data-flap-ground:backdrop-filter-none')}
              >
                {things}
              </GridList>
            ) : (
              <ul className={pageRowsClass}>{things}</ul>
            )}
          </div>
        )}
      </CardContent>
      {shown && <DeskFileDialog agentId={agent.id} file={shown} onClose={() => setShown(null)} />}
    </Card>
  );
}

/**
 * The agent's desk – beside its chats. What lies on
 * it opens in a tab of its own, as a link of Cloud's (`fileHref`): a folder and a page in Cloud,
 * any other file as its details there.
 */
export function AgentDesk({
  agent,
  workspaceId,
  notify,
}: {
  agent: CloudAgentDetail;
  workspaceId: string;
  notify: ShowToast;
}) {
  return (
    <DeskHost value={{ workspaceId, notify }}>
      <Desk agent={agent} />
    </DeskHost>
  );
}
