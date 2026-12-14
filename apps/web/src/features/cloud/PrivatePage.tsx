import { Navigate } from 'react-router';
import { useCloudList } from '@/lib/api';
import { routes } from '@/lib/routes';
import { CloudPage } from './components/CloudPage';
import { Empty } from './components/Empty';
import { PlaceHome, type PlaceChrome } from './components/PlaceHome';
import { usePrivateChrome } from './components/PrivateViews';
import { useCloud } from './hooks/useCloud';
import { isWorkspaceOwn } from './lib/areas';
import { NOTES_FOLDER } from './lib/pages';
import { OWN_SCOPE, useScope, WORKSPACE_SCOPE } from './lib/scopes';

/*
 * „Privat“'s Startseite: one's own, as an area has its own (`PlaceHome`) – in „Meine Dateien“'
 * folder „Notizen“, one's own pages beside it, as „Seiten“'s, not as files (`app: 'pages'`): no
 * list of the files shows them, they are reached here and by their links. Before, „Seiten“ was a
 * row of its own with every place's Startseite as tabs – one page each, a second way to the
 * areas (the user, 2026-12-15: it went, each page is its place's).
 */

export function Component() {
  return <OwnHome chrome={usePrivateChrome('home')} />;
}

/** One's own Startseite: in „Notizen“, which the first one makes. */
function OwnHome({ chrome }: { chrome: PlaceChrome }) {
  const ui = useCloud();
  const { workspace } = ui;
  const ownFiles = ui.home?.ownFiles !== false;
  // „Notizen“ is „Seiten“'s – or, with files of one's own in it from before, still a folder of them.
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
  if (!ownFiles) {
    return (
      <CloudPage {...chrome} nodes={[]}>
        {() => (
          <Empty
            icon="article"
            title="Keine eigenen Seiten"
            message="Eigene Dateien sind in diesem Workspace aus."
          />
        )}
      </CloudPage>
    );
  }
  return (
    <PlaceHome
      nodes={folder ? inside.data?.nodes : top.data ? [] : undefined}
      onTaken={() => void (folder ? inside.refetch() : top.refetch())}
      place={folder ? { areaId: null, parentId: folder.id } : null}
      newHome={folder ? { parentId: folder.id } : { path: NOTES_FOLDER }}
      canWrite
      chrome={chrome}
    />
  );
}

/**
 * `/dateien/seiten` and `/dateien/notizen` (before „Privat“): the place the tab named – one's own,
 * the workspace's (its own area) or an area's Startseite.
 */
export function Redirect() {
  const ui = useCloud();
  const { workspace } = ui;
  const scope = useScope();
  if (scope === OWN_SCOPE) return <Navigate to={routes.cloudPrivate(workspace.id)} replace />;
  const areas = ui.home?.areas;
  if (!areas) return null;
  const areaId = scope === WORKSPACE_SCOPE ? areas.find((each) => isWorkspaceOwn(each))?.id : scope;
  return (
    <Navigate
      to={areaId ? routes.cloudArea(workspace.id, areaId) : routes.cloudPrivate(workspace.id)}
      replace
    />
  );
}
