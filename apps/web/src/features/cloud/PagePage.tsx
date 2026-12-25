import { Navigate, useLocation, useParams, useSearchParams } from 'react-router';
import { useCloudNode } from '@/lib/api';
import { routes } from '@/lib/routes';
import type { Crumb } from './components/CloudPage';
import { PageScreen } from './components/PageScreen';
import { useCloud } from './hooks/useCloud';
import { areaTrail, filesTrail } from './lib/areas';
import { NEW_PAGE_PARAM, NOTES_FOLDER } from './lib/pages';

/**
 * `/dateien/seite/:pageId` – a page (a Markdown file) wherever it lies: its path from the area or
 * „Mein Bereich“ through its folders, the side bar's row of where it lies lit. One's own notes
 * open among the notes instead (`NotesPage`).
 */
export function Component() {
  const { pageId = '' } = useParams();
  const [params] = useSearchParams();
  const ui = useCloud();
  const { workspace } = ui;
  const areas = ui.home?.areas ?? [];
  const detail = useCloudNode(workspace.id, pageId);
  const node = detail.data?.node;
  const area = detail.data?.area ?? null;
  // The folders it lies in, from the top; the page itself is not one of them.
  const folders = (detail.data?.path ?? []).filter((each) => each.id !== pageId);
  // One's own pages: in „Notizen“ (or a folder in it) – they open among the notes.
  const inNotes = !area && folders[0]?.name === NOTES_FOLDER;

  const { search } = useLocation();
  // A note opens among the notes, beside them (`NotesPage`).
  if (inNotes && node) {
    return <Navigate to={`${routes.cloudNote(workspace.id, node.id)}${search}`} replace />;
  }

  const crumbs = (title: string): Crumb[] => {
    const out: Crumb[] = [];
    // An area's pages lie on its „Seite“; one in a folder, or an uploaded file, in its files.
    if (area && !area.top)
      out.push(
        ...areaTrail(
          workspace.id,
          areas,
          area,
          node?.app === 'pages' && folders.length === 0 ? 'home' : 'files',
        ),
      );
    else if (node) {
      // One's own files and those in no area lie in „Dateien“, the row lit.
      out.push(...filesTrail(workspace.id, ui.home, area ?? ui.home?.ownArea ?? null));
    }
    for (const each of folders) {
      out.push({ label: each.name, to: routes.cloudFolder(workspace.id, each.id) });
    }
    out.push({ label: title });
    return out;
  };

  return (
    <PageScreen
      key={pageId}
      pageId={pageId}
      place={{
        workspaceId: workspace.id,
        areaId: node?.areaId ?? null,
        parentId: node?.parentId ?? null,
      }}
      crumbs={node ? crumbs : undefined}
      barRow={
        area && !area.top
          ? routes.cloudArea(workspace.id, area.id)
          : node
            ? routes.cloudFiles(workspace.id)
            : undefined
      }
      fresh={params.has(NEW_PAGE_PARAM)}
    />
  );
}
