import { Navigate, useParams } from 'react-router';
import { routes } from '@/lib/routes';
import { AreaMark } from './components/AreaMark';
import { useAreaHead } from './components/AreaViews';
import { CloudPage } from './components/CloudPage';
import { ProjectOverview } from './components/todos/ProjectOverview';
import { TodoInbox, TodoTitle, TodoToolbar, useTodoInbox } from './components/todos/TodoInbox';
import { useCloud } from './hooks/useCloud';
import { areaTrail, withOwnArea } from './lib/areas';

/**
 * An area's to-dos: „Aufgaben“ as on its own page (the user, 2026-12-22) – the same views, search,
 * filter and „Neue Aufgabe“ –, the place fixed: beside the area's name only its project is picked.
 */
export function Component() {
  const { areaId } = useParams();
  const ui = useCloud();
  const { workspace } = ui;
  const areas = withOwnArea(ui.home);
  const area = areas?.find((each) => each.id === areaId) ?? null;
  const head = useAreaHead(area, 'todos');
  const inbox = useTodoInbox(area);
  // Gone or not one's to see: the area's own page says so.
  if (areas && !area) return <Navigate to={routes.cloudArea(workspace.id, areaId ?? '')} replace />;
  const page = {
    // The area's name first: the Cloud app names the tab by it, and this is the area's tab still.
    docTitle: area ? `${area.name} | Aufgaben` : 'Aufgaben',
    ...head,
    ...(area && { title: <TodoTitle area={area} /> }),
    // Its views are tabs within the area's.
    tab: head.tab && { ...head.tab, at: [...head.tab.at, inbox.viewAt] },
    lead: area ? <AreaMark area={area} size="head" /> : null,
    crumbs: area
      ? [...areaTrail(workspace.id, areas ?? [], area).slice(0, -1), { label: area.name }]
      : [],
  };
  if (area && inbox.view === 'overview') return <ProjectOverview inbox={inbox} chrome={page} />;
  return (
    <CloudPage
      {...page}
      toolbar={area ? <TodoToolbar inbox={inbox} area={area} /> : undefined}
      nodes={[]}
      fill
    >
      {() => (area ? <TodoInbox inbox={inbox} area={area} /> : null)}
    </CloudPage>
  );
}
