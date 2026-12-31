import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { setProjectPage, todosChanged, useCloudNode } from '@/lib/api';
import { useCloud } from '../../hooks/useCloud';
import { CloudPage } from '../CloudPage';
import { PageRow } from '../PageRow';
import { NOTES_FOLDER, useCreatePage } from '../../lib/pages';
import type { PlaceChrome } from '../PlaceHome';
import { loadOverviewPage, overviewPage } from './overview-page';
import { TodoViews, type TodoInboxState } from './TodoInbox';

/**
 * A project's „Übersicht“: what the project is about, a page as an area's Startseite (`PlaceHome`)
 * – empty until someone types into it, which makes it. It stands in „Aufgaben“ as the first of the
 * project's views, under the same head; an agent sent on one of its to-dos reads it as background.
 */
export function ProjectOverview({
  inbox,
  chrome,
}: {
  inbox: TodoInboxState;
  chrome: Omit<PlaceChrome, 'rowStart'>;
}) {
  const ui = useCloud();
  const { workspace } = ui;
  const { project } = inbox;
  const queryClient = useQueryClient();
  const createPage = useCreatePage(workspace.id);
  // One's own lies in „Notizen“: pages made from it („/Seite“) go beside it.
  const node = useCloudNode(workspace.id, project?.pageId ?? null).data?.node;
  const [PlaceHome, setPlaceHome] = useState(() => overviewPage.current);
  useEffect(() => {
    if (PlaceHome) return;
    loadOverviewPage().then(
      () => setPlaceHome(() => overviewPage.current),
      (error: unknown) =>
        // The page's error, as of any chunk.
        setPlaceHome(() => {
          throw error;
        }),
    );
  }, [PlaceHome]);
  // Opened straight on it, before its code is there: the head and the views stand already.
  if (!PlaceHome) {
    return (
      <CloudPage
        {...chrome}
        // The last tab stands until there is something to slide in.
        {...(chrome.tab && { tab: { ...chrome.tab, waits: true } })}
        nodes={[]}
        toolbar={<PageRow root={null} start={<TodoViews inbox={inbox} />} tools={keepPlace} />}
      >
        {() => null}
      </CloudPage>
    );
  }
  return (
    <PlaceHome
      // Another project is another page.
      key={project?.id ?? ''}
      homeId={project ? project.pageId : undefined}
      place={
        project?.areaId
          ? { areaId: project.areaId, parentId: node?.parentId ?? null }
          : node
            ? { areaId: null, parentId: node.parentId }
            : null
      }
      make={async (markdown) => {
        const { id, name, areaId } = project!;
        const page = await createPage({
          title: name,
          areaId,
          ...(!areaId && { path: NOTES_FOLDER }),
          projectId: id,
          onlyNew: true,
          markdown,
        });
        setProjectPage(queryClient, workspace.id, id, page.id);
        return page;
      }}
      // Someone made it meanwhile: theirs opens as the lists are read anew.
      onTaken={() => todosChanged(queryClient, workspace.id)}
      toolKey={`project:${project?.id ?? ''}`}
      // One's own lies among one's own files, which not everyone has.
      canWrite={!!project?.canEdit && (!!project.areaId || ui.home?.ownFiles !== false)}
      chrome={{ actions: null, ...chrome, rowStart: <TodoViews inbox={inbox} /> }}
    />
  );
}

/** The tools' place in the row, nothing put in it yet. */
const keepPlace = () => {};
