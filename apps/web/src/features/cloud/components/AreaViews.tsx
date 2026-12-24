import type { ReactNode } from 'react';
import type { CloudArea } from '@slider/shared';
import { useNavigate } from 'react-router';
import { routes } from '@/lib/routes';
import { DEFAULT_COVER } from '@/features/chat';
import type { TabPlace } from '@/components/motion';
import { SegmentedControl } from '@/components/segmented-control';
import { useAreaSettings } from './AreaSettings';
import { AreaWideButton } from './AreaWideButton';
import { useCloud } from '../hooks/useCloud';
import { areaCover, withOwnArea } from '../lib/areas';
import {
  ChatsCircleIcon,
  FoldersIcon,
  HouseIcon,
  ListChecksIcon,
  PersonSimpleTaiChiIcon,
} from '@phosphor-icons/react';

type AreaView = 'home' | 'files' | 'agents' | 'chat' | 'todos';
/** As its tabs stand (`AreaTabs`): which way one goes from one to the next. */
const VIEW_ORDER: readonly AreaView[] = ['home', 'chat', 'files', 'todos', 'agents'];

/**
 * An area's views as Post's folders (the user, 2026-12-21): its „Seite“, chat („Team“),
 * files, to-dos and agents – shadcn's tabs under its name.
 */
function AreaTabs({ area, current }: { area: CloudArea; current: AreaView }) {
  const navigate = useNavigate();
  const to: Record<AreaView, string> = {
    files: routes.cloudArea(area.workspaceId, area.id),
    home: routes.cloudAreaPage(area.workspaceId, area.id),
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
        // Its Startseite, called „Seite“: first in the row, though the area opens on its chat,
        // „Team“ (the user, 2026-12-24).
        { value: 'home', label: 'Seite', icon: HouseIcon },
        // One's own: its chat is the one with oneself (the user, 2026-12-21); no agents of its own.
        { value: 'chat', label: 'Team', icon: ChatsCircleIcon },
        { value: 'files', label: 'Dateien', icon: FoldersIcon },
        { value: 'todos', label: 'Aufgaben', icon: ListChecksIcon },
        ...(area.personal
          ? []
          : [{ value: 'agents' as const, label: 'Agenten', icon: PersonSimpleTaiChiIcon }]),
      ]}
    />
  );
}

/**
 * An area's head (the user, 2026-12-21): a picture over it, its name as the title, its views as
 * tabs under it (`AreaTabs`).
 */
export function useAreaHead(
  area: CloudArea | null,
  current: AreaView,
): {
  title: ReactNode;
  subtitle?: ReactNode;
  cover?: typeof DEFAULT_COVER;
  /** Which of its views it is (`CloudPage`). */
  tab?: TabPlace;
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
    tab: { of: `bereich/${area.id}`, at: [VIEW_ORDER.indexOf(current)] },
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
