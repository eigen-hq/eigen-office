import { Navigate, useParams } from 'react-router';
import { routes } from '@/lib/routes';
import { useAgentPicks } from './components/AgentActions';
import { AreaAgents, useAreaAgents } from './components/AreaAgents';
import { AreaMark } from './components/AreaMark';
import { AreaViews } from './components/AreaViews';
import { CloudPage } from './components/CloudPage';
import { useCloud } from './hooks/useCloud';
import { usePlaceCover } from './hooks/usePageCover';
import { areaTrail } from './lib/areas';

/**
 * An area's agents: the view beside its files, under the same title. Everyone who sees the
 * area reads along; the workspace's own area's are the workspace's, under its tabs.
 */
export function Component() {
  const { areaId } = useParams();
  const ui = useCloud();
  const { workspace } = ui;
  const areas = ui.home?.areas;
  const area = areas?.find((each) => each.id === areaId) ?? null;
  const shown = useAreaAgents(area);
  // Its Startseite's picture behind the head, as on every view of the area.
  const cover = usePlaceCover(area?.id);
  // Picked as files are, then deleted together – as on „Agenten“.
  const { picks, dialog } = useAgentPicks(shown.found);
  // Gone or not one's to see: the area's own page says so.
  if (areas && !area) return <Navigate to={routes.cloudArea(workspace.id, areaId ?? '')} replace />;
  return (
    <CloudPage
      // The area's name first: the Cloud app names the tab by it, and this is the area's tab still.
      docTitle={area ? `${area.name} | Agenten` : 'Agenten'}
      title={area ? <AreaViews area={area} current="agents" /> : ' '}
      lead={area ? <AreaMark area={area} size="head" /> : null}
      cover={cover}
      crumbs={
        area
          ? [...areaTrail(workspace.id, areas ?? [], area).slice(0, -1), { label: area.name }]
          : undefined
      }
      nodes={[]}
      picks={picks}
      headRow
    >
      {(selection) =>
        area ? (
          <>
            <AreaAgents area={area} shown={shown} selection={selection} bar={selection.bar} />
            {dialog}
          </>
        ) : null
      }
    </CloudPage>
  );
}
