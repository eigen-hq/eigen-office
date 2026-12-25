import type { ReactNode } from 'react';
import type { CloudArea } from '@slider/shared';
import { useNavigate } from 'react-router';
import { DEFAULT_COVER } from '@/features/chat';
import type { TabPlace } from '@/components/motion';
import { SegmentedControl } from '@/components/segmented-control';
import { useAreaSettings } from './AreaSettings';
import { AreaWideButton } from './AreaWideButton';
import { useCloud } from '../hooks/useCloud';
import { AREA_VIEWS, areaCover, withOwnArea, type AreaView } from '../lib/areas';
import {
  ChatsCircleIcon,
  FoldersIcon,
  HouseIcon,
  ListChecksIcon,
  PersonSimpleTaiChiIcon,
} from '@phosphor-icons/react';

/** As its tabs stand (`AreaTabs`): which way one goes from one to the next. */
const VIEW_ORDER: readonly AreaView[] = ['home', 'chat', 'files', 'todos', 'agents'];

/**
 * An area's views as Post's folders (the user, 2026-12-21): its „Seite“, chat („Team“),
 * files, to-dos and agents – shadcn's tabs under its name.
 */
function AreaTabs({ area, current }: { area: CloudArea; current: AreaView }) {
  const navigate = useNavigate();
  const agentsOn = useCloud().workspace.ai.includes('agents');
  return (
    <SegmentedControl
      label={`Ansichten von ${area.name}`}
      value={current}
      onChange={(view) => {
        if (view !== current) void navigate(AREA_VIEWS[view].to(area.workspaceId, area.id));
      }}
      segments={[
        // Its Startseite, called „Seite“: first in the row, though the area opens on its chat,
        // „Team“ (the user, 2026-12-24).
        { value: 'home', label: AREA_VIEWS.home.label, icon: HouseIcon },
        // One's own: its chat is the one with oneself (the user, 2026-12-21); no agents of its own.
        { value: 'chat', label: AREA_VIEWS.chat.label, icon: ChatsCircleIcon },
        { value: 'files', label: AREA_VIEWS.files.label, icon: FoldersIcon },
        { value: 'todos', label: AREA_VIEWS.todos.label, icon: ListChecksIcon },
        ...(area.personal || !agentsOn
          ? []
          : [
              {
                value: 'agents' as const,
                label: AREA_VIEWS.agents.label,
                icon: PersonSimpleTaiChiIcon,
              },
            ]),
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
