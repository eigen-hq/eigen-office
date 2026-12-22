import type { ReactNode } from 'react';
import type { CloudArea } from '@slider/shared';
import { useLocation, useNavigate } from 'react-router';
import { isSenderPath, routes } from '@/lib/routes';
import { DEFAULT_COVER, useChatView } from '@/features/sender';
import { SegmentedControl } from '@/components/segmented-control';
import { useAreaSettings } from './AreaSettings';
import { AreaWideButton } from './AreaWideButton';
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
 * and agents – shadcn's tabs under its name. In Sender only its chat and the files sent in it (the
 * user, 2026-12-22).
 */
function AreaTabs({ area, current }: { area: CloudArea; current: AreaView }) {
  const navigate = useNavigate();
  const inSender = isSenderPath(useLocation().pathname);
  const chat = useChatView();
  const to: Record<AreaView, string> = {
    home: routes.cloudArea(area.workspaceId, area.id),
    // In Sender the channel open stays (an older second one).
    files: inSender ? chat.href('files') : routes.cloudAreaFiles(area.workspaceId, area.id),
    chat: inSender ? chat.href('chat') : routes.cloudAreaChat(area.workspaceId, area.id),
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
      segments={
        inSender
          ? [
              { value: 'chat', label: 'Chat', icon: ChatCircleIcon },
              { value: 'files', label: 'Dateien', icon: FoldersIcon },
            ]
          : [
              { value: 'home', label: 'Startseite', icon: HouseIcon },
              { value: 'files', label: 'Dateien', icon: FoldersIcon },
              // One's own: its chat is the one with oneself (the user, 2026-12-21); no agents of its own.
              { value: 'chat', label: 'Chat', icon: ChatCircleIcon },
              { value: 'todos', label: 'Aufgaben', icon: ListChecksIcon },
              ...(area.personal
                ? []
                : [{ value: 'agents' as const, label: 'Agenten', icon: PersonSimpleTaiChiIcon }]),
            ]
      }
    />
  );
}

/**
 * An area's head (the user, 2026-12-21): a picture over it, its name as the title, its views as
 * tabs under it (`AreaTabs`) – the same in Cloud and Sender (2026-12-22).
 */
export function useAreaHead(
  area: CloudArea | null,
  current: AreaView,
): {
  title: ReactNode;
  subtitle?: ReactNode;
  cover?: typeof DEFAULT_COVER;
  /** At the head's end: over the whole page (`AreaWideButton`), its „Einstellungen“ (`useAreaSettings`). */
  actions?: ReactNode;
} {
  const settings = useAreaSettings(area);
  // An Unterbereich without its own: its area's (`areaCover`).
  const areas = withOwnArea(useCloud().home) ?? [];
  if (!area) return { title: ' ' };
  return {
    title: area.name,
    subtitle: <AreaTabs area={area} current={current} />,
    // Its own picture, else the pencil – the one the menu's focus is on meanwhile.
    cover: settings.preview ?? areaCover(area, areas) ?? DEFAULT_COVER,
    actions: (
      <>
        <AreaWideButton />
        {settings.menu}
      </>
    ),
  };
}
