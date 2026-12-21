import { KEPT_AREA_VIEWS, type CloudArea } from '@slider/shared';
import { useLocation } from 'react-router';
import { isSenderPath, routes } from '@/lib/routes';
import { useChatView } from '@/features/sender';
import { ViewTitles } from '@/features/workspaces';

/**
 * An area's title: its name, then „Chat“, „Aufgaben“ and „Agenten“ beside it – its views
 * (`ViewTitles`). The open one is large, the others links to it. The workspace's own area's
 * „Agenten“ are the workspace's, under its tabs – never a jump to the overview – and a
 * last tab „Bereiche“, the tree of the areas in it. In one's own order, dragged or by the right click's menu –
 * the same in every area (`KEPT_AREA_VIEWS`).
 */
export function AreaViews({
  area,
  current,
}: {
  area: CloudArea;
  current: 'home' | 'files' | 'agents' | 'chat' | 'todos' | 'areas';
}) {
  // Sender: the chat first, then the files sent in it – nothing else. The channel open stays (an older second one).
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
          },
          {
            key: 'files',
            label: 'Dateien',
            to: chat.href('files'),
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
        },
        {
          key: 'files',
          label: 'Dateien',
          to: routes.cloudAreaFiles(area.workspaceId, area.id),
        },
        {
          key: 'chat',
          label: 'Chat',
          to: routes.cloudAreaChat(area.workspaceId, area.id),
        },
        {
          key: 'todos',
          label: 'Aufgaben',
          to: routes.cloudAreaTodos(area.workspaceId, area.id),
        },
        {
          key: 'agents',
          label: 'Agenten',
          to: routes.cloudAreaAgents(area.workspaceId, area.id),
        },
        ...(area.root
          ? [
              {
                key: 'areas',
                // The areas and chats – who works where (the user, 2026-12-21: „People“).
                label: 'Gemeinschaft',
                to: routes.cloudAreas(area.workspaceId),
              },
            ]
          : []),
      ]}
    />
  );
}
