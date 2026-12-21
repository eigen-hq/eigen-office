import type { ReactNode } from 'react';
import { KEPT_AREA_VIEWS, type CloudArea } from '@slider/shared';
import { useLocation, useNavigate } from 'react-router';
import { isSenderPath, routes } from '@/lib/routes';
import { DEFAULT_COVER, useChatView } from '@/features/sender';
import { ViewTitles } from '@/features/workspaces';
import { SegmentedControl } from '@/components/segmented-control';
import { useAreaSettings } from './AreaSettings';
import { useCloud } from '../hooks/useCloud';
import { areaCover, withOwnArea } from '../lib/areas';
import {
  ChatCircleIcon,
  FoldersIcon,
  HouseIcon,
  ListChecksIcon,
  PersonSimpleTaiChiIcon,
} from '@phosphor-icons/react';

type AreaView = 'home' | 'files' | 'agents' | 'chat' | 'todos';

/**
 * An area's views as Post's folders (the user, 2026-12-21): its Startseite, files, chat, to-dos
 * and agents – shadcn's tabs under its name.
 */
export function AreaTabs({ area, current }: { area: CloudArea; current: AreaView }) {
  const navigate = useNavigate();
  const to: Record<AreaView, string> = {
    home: routes.cloudArea(area.workspaceId, area.id),
    files: routes.cloudAreaFiles(area.workspaceId, area.id),
    chat: routes.cloudAreaChat(area.workspaceId, area.id),
    todos: routes.cloudAreaTodos(area.workspaceId, area.id),
    agents: routes.cloudAreaAgents(area.workspaceId, area.id),
  };
  return (
    <SegmentedControl
      label={`Ansichten von ${area.name}`}
      value={current}
      onChange={(view) => {
        if (view !== current) void navigate(to[view]);
      }}
      segments={[
        { value: 'home', label: 'Startseite', icon: HouseIcon },
        { value: 'files', label: 'Dateien', icon: FoldersIcon },
        // One's own: its chat is the one with oneself (the user, 2026-12-21); no agents of its own.
        { value: 'chat', label: 'Chat', icon: ChatCircleIcon },
        { value: 'todos', label: 'Aufgaben', icon: ListChecksIcon },
        ...(area.personal
          ? []
          : [{ value: 'agents' as const, label: 'Agenten', icon: PersonSimpleTaiChiIcon }]),
      ]}
    />
  );
}

/**
 * An area's head in Cloud (the user, 2026-12-21): a picture over it, its name as the title, its
 * views as tabs under it (`AreaTabs`). Sender keeps its views as the title (`AreaViews`).
 */
export function useAreaHead(
  area: CloudArea | null,
  current: AreaView,
): {
  title: ReactNode;
  subtitle?: ReactNode;
  cover?: typeof DEFAULT_COVER;
  /** Its „Einstellungen“ at the head's end (`useAreaSettings`). */
  actions?: ReactNode;
} {
  const inSender = isSenderPath(useLocation().pathname);
  const settings = useAreaSettings(area);
  // An Unterbereich without its own: its area's (`areaCover`).
  const areas = withOwnArea(useCloud().home) ?? [];
  if (!area) return { title: ' ' };
  if (inSender) return { title: <AreaViews area={area} current={current} /> };
  return {
    title: area.name,
    subtitle: <AreaTabs area={area} current={current} />,
    // Its own picture, else the clouds of the hour – the one the menu's focus is on meanwhile.
    cover: settings.preview ?? areaCover(area, areas) ?? DEFAULT_COVER,
    ...(settings.menu && { actions: settings.menu }),
  };
}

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
