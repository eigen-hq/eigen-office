import { lazy, Suspense } from 'react';
import { useCloudNode, useMakeProjectPage } from '@/lib/api';
import { whenIdle } from '@/lib/when-idle';
import { useCloud } from '../../hooks/useCloud';
import type { PlaceChrome } from '../PlaceHome';
import { TodoViews, type TodoInboxState } from './TodoInbox';

/**
 * The page with its whole editor, on its own: „Aufgaben“ comes without it. Fetched ahead once the
 * list stands.
 */
const loadHome = () => import('../PlaceHome').then((module) => ({ default: module.PlaceHome }));
const PlaceHome = lazy(loadHome);
whenIdle(() => void loadHome());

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
  const makePage = useMakeProjectPage(workspace.id);
  // One's own lies in „Notizen“: pages made from it („/Seite“) go beside it.
  const node = useCloudNode(workspace.id, project?.pageId ?? null).data?.node;
  return (
    <Suspense>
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
        make={(markdown) => makePage(project!.id, markdown)}
        toolKey={`project:${project?.id ?? ''}`}
        // One's own lies among one's own files, which not everyone has.
        canWrite={!!project?.canEdit && (!!project.areaId || ui.home?.ownFiles !== false)}
        chrome={{ actions: null, ...chrome, rowStart: <TodoViews inbox={inbox} /> }}
      />
    </Suspense>
  );
}
