import { cloudNameKey, type CloudNode } from '@slider/shared';
import { useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useCloudList } from '@/lib/api';
import { routes } from '@/lib/routes';
import { Composer } from '@/features/sender';
import { ViewSearch } from '@/features/workspaces';
import { cn } from '@/ui';
import { CloudPage } from './components/CloudPage';
import { Empty, LoadFailed } from './components/Empty';
import { FileBrowser, FileBrowserSkeleton } from './components/FileBrowser';
import { useCloud } from './hooks/useCloud';
import { isWorkspaceOwn } from './lib/areas';
import { isPageName, NEW_PAGE_PARAM, NOTES_FOLDER, useCreatePage } from './lib/pages';
import { OWN_SCOPE, useScope, WORKSPACE_SCOPE } from './lib/scopes';

/*
 * „Notizen“: one's own pages, quickly written – a field at the top (the first line the title,
 * the rest its text; Enter makes it and opens it to write on), the notes below, the last changed
 * first. Each is a full page (`PagePage`). They lie in „Meine Dateien“'s folder „Notizen“, as
 * pages, not files (`app: 'pages'`). An area's pages stay in the area, under its Startseite – one's
 * own place was „Seiten“, then „Privat“; the user wants notes (2026-12-15).
 */

export function Component() {
  const ui = useCloud();
  const { workspace } = ui;
  const navigate = useNavigate();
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
  const listing = folder ? inside : top;
  const notes = useMemo(
    () =>
      (folder ? (inside.data?.nodes ?? []) : [])
        // Pages only: a diagram drawn on one lies beside it too.
        .filter((node) => node.kind === 'file' && isPageName(node.name))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [folder, inside.data],
  );
  // The page's own field (⌘F): those with every word in their title.
  const [query, setQuery] = useState('');
  const found = useMemo(() => notesSaying(notes, query), [notes, query]);
  const create = useCreatePage(workspace.id);

  const write = async (text: string) => {
    const [first = '', ...rest] = text.split('\n');
    try {
      const page = await create({
        title: first.trim() || 'Neue Notiz',
        markdown: rest.join('\n').trim(),
        ...(folder ? { parentId: folder.id } : { path: NOTES_FOLDER }),
      });
      void navigate(`${routes.cloudPage(workspace.id, page.id)}?${NEW_PAGE_PARAM}`);
      return true;
    } catch (error) {
      ui.notify(error instanceof Error ? error.message : 'Fehler', 'danger');
      return false;
    }
  };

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
            {/* The new note's field and the search: one line – as Agenten's. */}
            <div className={cn('flex items-center gap-3', selection.bar && 'hidden')}>
              <div className="min-w-48 flex-1">
                <Composer
                  conversationId={`notes:${workspace.id}`}
                  keepDraft={false}
                  rich={false}
                  variant="top"
                  label="Neue Notiz"
                  placeholder="Neue Notiz …"
                  people={[]}
                  maxHeight={200}
                  onSend={(text) => write(text)}
                />
              </div>
              {notes.length > 0 && (
                <ViewSearch label="Notizen durchsuchen" value={query} onChange={setQuery} />
              )}
            </div>
            {listing.isPending ? (
              <FileBrowserSkeleton view="list" />
            ) : listing.isLoadingError ? (
              <LoadFailed message={listing.error.message} onRetry={() => void listing.refetch()} />
            ) : notes.length === 0 ? (
              <Empty
                icon="noteStack"
                title="Noch keine Notiz"
                message="Schreib oben, was du festhalten willst."
              />
            ) : found.length === 0 ? (
              <Empty
                icon="search"
                title="Keine Treffer"
                message={`Keine Notiz heißt „${query}“.`}
              />
            ) : (
              <FileBrowser nodes={found} mode="folder" view="list" selection={selection} />
            )}
          </>
        )
      }
    </CloudPage>
  );
}

/** Notes with every word of `query` in their title. */
function notesSaying(notes: readonly CloudNode[], query: string) {
  const words = cloudNameKey(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return notes;
  return notes.filter((note) => {
    const name = cloudNameKey(note.name);
    return words.every((word) => name.includes(word));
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
