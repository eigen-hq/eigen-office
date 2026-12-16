import { KEPT_AREA_VIEWS, type CloudArea } from '@slider/shared';
import { useLocation } from 'react-router';
import { isSenderPath, routes } from '@/lib/routes';
import { useChatView } from '@/features/sender';
import { ViewTitles, VIEW_NAMES } from '@/features/workspaces';

/**
 * An area's title: its name, then „Chat“, „Aufgaben“ and „Agenten“ beside it – its views, as
 * „Präsentationen“ and „Bibliothek“ are a workspace's in Slider. The open one is large, the
 * others links to it. The workspace's own area's „Agenten“ are the workspace's, under its tabs –
 * never a jump to the overview (the user, 2026-11-23: „inhaltlich die gleiche seite aber soll
 * mehrere optionen geben das zu sehen“), and a last tab „Bereiche“, the tree of the areas in it
 * (the user, 2026-11-19: „bereiche soll ein "tab" in mein workspace sein neben Chat“). In one's own
 * order, dragged or by the right click's menu – the same in every area (`KEPT_AREA_VIEWS`).
 */
export function AreaViews({
  area,
  current,
}: {
  area: CloudArea;
  current: 'home' | 'files' | 'agents' | 'chat' | 'todos' | 'areas';
}) {
  // Sender: the chat first, then the files sent in it – nothing else (the user, 2026-12-16:
  // „ein vernünftiger Chat-Ersatz oder Slack-Ersatz“). The channel open stays (an older second one).
  const chat = useChatView();
  if (isSenderPath(useLocation().pathname)) {
    return (
      <ViewTitles
        current={current}
        views={[
          {
            key: 'chat',
            label: area.name,
            to: chat.href('chat'),
            name: VIEW_NAMES.first,
          },
          {
            key: 'files',
            label: 'Dateien',
            to: chat.href('files'),
            name: VIEW_NAMES.files,
          },
        ]}
      />
    );
  }
  return (
    <ViewTitles
      kept={KEPT_AREA_VIEWS}
      current={current}
      views={[
        {
          key: 'home',
          label: area.name,
          to: routes.cloudArea(area.workspaceId, area.id),
          name: VIEW_NAMES.first,
        },
        {
          key: 'files',
          label: 'Dateien',
          to: routes.cloudAreaFiles(area.workspaceId, area.id),
          name: VIEW_NAMES.files,
        },
        {
          key: 'chat',
          label: 'Chat',
          to: routes.cloudAreaChat(area.workspaceId, area.id),
          name: VIEW_NAMES.second,
        },
        {
          key: 'todos',
          label: 'Aufgaben',
          to: routes.cloudAreaTodos(area.workspaceId, area.id),
          name: VIEW_NAMES.todos,
        },
        {
          key: 'agents',
          label: 'Agenten',
          to: routes.cloudAreaAgents(area.workspaceId, area.id),
          name: VIEW_NAMES.agents,
        },
        ...(area.root
          ? [
              {
                key: 'areas',
                label: 'Bereiche',
                to: routes.cloudAreas(area.workspaceId),
                name: VIEW_NAMES.areas,
              },
            ]
          : []),
      ]}
    />
  );
}
