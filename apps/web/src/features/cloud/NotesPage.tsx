import { cloudNameKey, type Attachment, type CloudNode } from '@slider/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { useCloudList } from '@/lib/api';
import { formatRelativeTime } from '@/lib/format';
import { routes } from '@/lib/routes';
import { useViewChoice } from '@/lib/view-choice';
import { useAttachments } from '@/features/attachments';
import { Composer } from '@/features/sender';
import { ViewSearch } from '@/features/workspaces';
import { cn, IconButton, SegmentedControl, Spinner } from '@/ui';
import { CloudPage } from './components/CloudPage';
import { Empty, LoadFailed } from './components/Empty';
import { FileBrowser, FileBrowserSkeleton } from './components/FileBrowser';
import { PageScreen } from './components/PageScreen';
import { useCloud } from './hooks/useCloud';
import { isWorkspaceOwn } from './lib/areas';
import { isPageName, NEW_PAGE_PARAM, NOTES_FOLDER, pageTitle, useCreateNote } from './lib/pages';
import { OWN_SCOPE, useScope, WORKSPACE_SCOPE } from './lib/scopes';

/*
 * „Notizen“: one's own pages, quickly written. Over them a field as the to-dos' (`QuickAdd`):
 * typed, Enter makes the note – the first line its title – and opens it; ⌘↵ or the spark, or a
 * voice message or video sent alone, has the workspace's quick model write its title and text
 * from what was said (`services/notes.ts`); files put on it go into one's own „Notiz-Dateien“,
 * linked from it. The notes as tiles (the top of each, as it reads) or rows, the last changed
 * first; a click opens one, its details by a right click. Open, the notes stay at its left, to
 * go from one to the next (`/notizen/:pageId`). They lie in „Meine Dateien“'s „Notizen“ as pages
 * (`app: 'pages'`). An area's pages stay in the area, under its Startseite – one's own place was
 * „Seiten“, then „Privat“; the user wants notes (2026-12-15).
 */

const NOTE_VIEWS = ['tiles', 'list'] as const;

/** One's own notes: „Notizen“ (made with the first), its pages, the last changed first. */
function useNotes() {
  const ui = useCloud();
  const { workspace } = ui;
  const ownFiles = ui.home?.ownFiles !== false;
  // „Notizen“ is the pages' – or, with files of one's own in it from before, still a folder of them.
  const top = useCloudList(workspace.id, { scope: 'folder', app: 'pages' }, ownFiles);
  const topFiles = useCloudList(workspace.id, { scope: 'folder' }, ownFiles);
  const isNotes = (node: { kind: string; name: string }) =>
    node.kind === 'folder' && node.name === NOTES_FOLDER;
  const folder = top.data?.nodes.find(isNotes) ?? topFiles.data?.nodes.find(isNotes) ?? null;
  const inside = useCloudList(
    workspace.id,
    { scope: 'folder', folder: folder?.id ?? '', app: 'pages' },
    Boolean(folder),
  );
  const notes = useMemo(
    () =>
      (folder ? (inside.data?.nodes ?? []) : [])
        // Pages only: a diagram drawn on one lies beside it too.
        .filter((node) => node.kind === 'file' && isPageName(node.name))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [folder, inside.data],
  );
  return { ownFiles, folder, listing: folder ? inside : top, notes };
}

export function Component() {
  const { pageId } = useParams();
  return pageId ? <OpenNote key="open" pageId={pageId} /> : <Notes />;
}

function Notes() {
  const ui = useCloud();
  const { workspace } = ui;
  const { ownFiles, folder, listing, notes } = useNotes();
  // The page's own field (⌘F): those with every word in their title or words.
  const [query, setQuery] = useState('');
  const found = useMemo(() => notesSaying(notes, query), [notes, query]);
  const excerpts = useMemo(
    () => Object.fromEntries(found.map((note) => [note.id, note.excerpt ?? ''])),
    [found],
  );
  const [view, setView] = useViewChoice('slider.cloud.view:notes', NOTE_VIEWS, 'tiles');

  return (
    <CloudPage
      docTitle="Notizen"
      title="Notizen"
      crumbs={[{ label: 'Notizen' }]}
      barRow={routes.cloudNotes(workspace.id)}
      nodes={found}
    >
      {(selection) =>
        !ownFiles ? (
          <Empty
            icon="noteStack"
            title="Keine Notizen"
            message="Eigene Dateien sind in diesem Workspace aus."
          />
        ) : (
          <>
            {selection.bar}
            {/* The new note's field, the search and how they are shown: one line – as Agenten's. */}
            <div className={cn('flex items-center gap-3', selection.bar && 'hidden')}>
              <div className="min-w-48 flex-1">
                <NoteField folderId={folder?.id ?? null} />
              </div>
              {notes.length > 0 && (
                <ViewSearch label="Notizen durchsuchen" value={query} onChange={setQuery} />
              )}
              {notes.length > 0 && (
                <SegmentedControl
                  label="Ansicht"
                  iconOnly
                  value={view}
                  onChange={setView}
                  segments={[
                    { value: 'tiles', label: 'Kachelansicht', icon: 'gridView' },
                    { value: 'list', label: 'Listenansicht', icon: 'viewList' },
                  ]}
                  className="shrink-0"
                />
              )}
            </div>
            {listing.isPending ? (
              <FileBrowserSkeleton view={view} />
            ) : listing.isLoadingError ? (
              <LoadFailed message={listing.error.message} onRetry={() => void listing.refetch()} />
            ) : notes.length === 0 ? (
              <Empty
                icon="noteStack"
                title="Noch keine Notiz"
                message="Schreib oder sprich oben, was du festhalten willst."
              />
            ) : found.length === 0 ? (
              <Empty icon="search" title="Keine Treffer" message={`Keine Notiz sagt „${query}“.`} />
            ) : (
              <FileBrowser
                nodes={found}
                mode="folder"
                view={view}
                selection={selection}
                notes={excerpts}
              />
            )}
          </>
        )
      }
    </CloudPage>
  );
}

/**
 * The field over the notes, as the to-dos' (`QuickAdd`): Enter makes the note as typed, ⌘↵ or
 * the spark – or a recording sent alone – has the AI write it; files, a video or a voice message
 * go with it. Made, it opens – where one still is on the notes; else a toast leads to it.
 */
function NoteField({ folderId }: { folderId: string | null }) {
  const ui = useCloud();
  const { workspace } = ui;
  const navigate = useNavigate();
  const create = useCreateNote(workspace.id);
  const attach = useAttachments({
    workspaceId: workspace.id,
    keep: `notes:${workspace.id}`,
    onError: (text) => ui.notify(text, 'danger'),
  });
  // How many the AI is writing right now: shown under the field till they open.
  const [writing, setWriting] = useState(0);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const make = async (text: string, files: Attachment[], write: boolean) => {
    const byAi = write || !text.trim();
    if (byAi) setWriting((now) => now + 1);
    try {
      const note = await create({
        text,
        attachments: files.map((file) => file.id),
        write,
        ...(folderId ? { parentId: folderId } : {}),
      });
      const to = `${routes.cloudNote(workspace.id, note.id)}?${NEW_PAGE_PARAM}`;
      if (here.current) void navigate(to);
      else {
        ui.notify(`„${pageTitle(note.name)}“ ist fertig`, 'neutral', {
          label: 'Öffnen',
          run: () => void navigate(to),
        });
      }
      return true;
    } catch (error) {
      ui.notify(error instanceof Error ? error.message : 'Fehler', 'danger');
      return false;
    } finally {
      if (byAi) setWriting((now) => now - 1);
    }
  };
  return (
    <div className="flex w-full min-w-0 flex-col gap-1.5">
      <Composer
        conversationId={`notes:${workspace.id}`}
        keepDraft={false}
        rich={false}
        variant="top"
        label="Neue Notiz"
        placeholder="Neue Notiz …"
        people={[]}
        attach={attach}
        maxHeight={200}
        focusOnOpen={false}
        memoWithWords
        onSend={(text, files) => make(text, files, false)}
        onAsk={(text, files) => make(text, files, true)}
        askLabel="Von der KI als Notiz schreiben lassen"
      />
      {writing > 0 && (
        <p role="status" className="flex items-center gap-2 px-3 text-caption text-fg-subtle">
          <Spinner size={14} />
          Die KI schreibt die Notiz …
        </p>
      )}
    </div>
  );
}

/** A note open, the notes at its left – a click goes to the next (Apple Notes' column). */
function OpenNote({ pageId }: { pageId: string }) {
  const ui = useCloud();
  const { workspace } = ui;
  const [params] = useSearchParams();
  const { folder, notes } = useNotes();
  return (
    <div className="flex gap-6">
      <nav
        aria-label="Notizen"
        className="-ml-2 flex h-[calc(100dvh-92px)] w-64 shrink-0 flex-col gap-1 overflow-y-auto pb-6 max-lg:hidden"
      >
        <div className="flex min-h-9 items-center justify-between pl-2">
          <Link
            to={routes.cloudNotes(workspace.id)}
            className="text-sm font-medium text-fg-muted hover:text-fg"
          >
            Alle Notizen
          </Link>
          <NewNoteButton folderId={folder?.id ?? null} />
        </div>
        <ul className="flex flex-col gap-0.5">
          {notes.map((note) => (
            <NoteRow key={note.id} note={note} current={note.id === pageId} />
          ))}
        </ul>
      </nav>
      {/* The path over the column too, where every page has it (16rem column, -0.5rem, gap). */}
      <div className="min-w-0 flex-1 lg:[--crumbs-shift:17rem]">
        <PageScreen
          key={pageId}
          pageId={pageId}
          place={{ workspaceId: workspace.id, areaId: null, parentId: folder?.id ?? null }}
          crumbs={(title) => [
            { label: 'Notizen', to: routes.cloudNotes(workspace.id) },
            { label: title },
          ]}
          barRow={routes.cloudNotes(workspace.id)}
          fresh={params.has(NEW_PAGE_PARAM)}
        />
      </div>
    </div>
  );
}

function NoteRow({ note, current }: { note: CloudNode; current: boolean }) {
  const { workspace } = useCloud();
  return (
    <li>
      <Link
        to={routes.cloudNote(workspace.id, note.id)}
        aria-current={current ? 'page' : undefined}
        className={cn(
          'flex flex-col gap-0.5 rounded-control px-2 py-2 hover:bg-hover',
          current && 'bg-selected hover:bg-selected',
        )}
      >
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-fg">
            {pageTitle(note.name)}
          </span>
          <span className="shrink-0 text-xs text-fg-subtle">
            {formatRelativeTime(note.updatedAt)}
          </span>
        </span>
        {note.excerpt && (
          <span className="line-clamp-2 text-xs text-fg-subtle">{note.excerpt}</span>
        )}
      </Link>
    </li>
  );
}

/** An empty note, opened to be named and written. */
function NewNoteButton({ folderId }: { folderId: string | null }) {
  const ui = useCloud();
  const navigate = useNavigate();
  const create = useCreateNote(ui.workspace.id);
  return (
    <IconButton
      icon="add"
      label="Neue Notiz"
      size="sm"
      onClick={() =>
        void create({
          text: 'Neue Notiz',
          attachments: [],
          ...(folderId ? { parentId: folderId } : {}),
        }).then(
          (note) =>
            void navigate(`${routes.cloudNote(ui.workspace.id, note.id)}?${NEW_PAGE_PARAM}`),
          (error: Error) => ui.notify(error.message, 'danger'),
        )
      }
    />
  );
}

/** Notes with every word of `query` in their title or the start of their words. */
function notesSaying(notes: readonly CloudNode[], query: string) {
  const words = cloudNameKey(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return notes;
  return notes.filter((note) => {
    const said = cloudNameKey(`${note.name} ${note.excerpt ?? ''}`);
    return words.every((word) => said.includes(word));
  });
}

/**
 * `/dateien/seiten` (before „Notizen“): one's own lead here, a place's („?von=“ the workspace or
 * an area) to its Startseite.
 */
export function Redirect() {
  const ui = useCloud();
  const { workspace } = ui;
  const scope = useScope();
  if (scope === OWN_SCOPE) return <Navigate to={routes.cloudNotes(workspace.id)} replace />;
  const areas = ui.home?.areas;
  if (!areas) return null;
  const areaId = scope === WORKSPACE_SCOPE ? areas.find((each) => isWorkspaceOwn(each))?.id : scope;
  return (
    <Navigate
      to={areaId ? routes.cloudArea(workspace.id, areaId) : routes.cloudNotes(workspace.id)}
      replace
    />
  );
}
