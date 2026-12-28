import type { ReactNode } from 'react';
import type { CloudArea } from '@slider/shared';
import { useNavigate } from 'react-router';
import { DEFAULT_COVER } from '@/features/chat';
import type { TabPlace } from '@/components/motion';
import { SegmentedControl } from '@/components/segmented-control';
import { AreaMark } from './AreaMark';
import { useAreaSettings } from './AreaSettings';
import { AreaWideButton } from './AreaWideButton';
import { useCloud } from '../hooks/useCloud';
import { AREA_VIEWS, areaCover, areaTabTrail, withOwnArea, type AreaView } from '../lib/areas';
import {
  ChatsCircleIcon,
  FoldersIcon,
  HouseIcon,
  ListChecksIcon,
  NotepadIcon,
  PersonSimpleTaiChiIcon,
} from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** As its tabs stand (`AreaTabs`): which way one goes from one to the next. */
const VIEW_ORDER: readonly AreaView[] = ['home', 'chat', 'files', 'notes', 'todos', 'agents'];

/**
 * An area's views as Post's folders (the user, 2026-12-21): its „Seite“, chat („Team“),
 * files, notes, to-dos and agents – shadcn's tabs under its name.
 */
function AreaTabs({ area, current }: { area: CloudArea; current: AreaView }) {
  const navigate = useNavigate();
  return (
    <SegmentedControl
      label={t('Ansichten von {{name}}', { name: area.name })}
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
        { value: 'notes', label: AREA_VIEWS.notes.label, icon: NotepadIcon },
        { value: 'todos', label: AREA_VIEWS.todos.label, icon: ListChecksIcon },
        ...(area.personal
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
 * An area's head (the user, 2026-12-21): a picture over it, its mark and name as the title, its
 * views as tabs under it (`AreaTabs`), the way to it.
 */
export function useAreaHead(
  area: CloudArea | null,
  current: AreaView,
): {
  title: ReactNode;
  lead?: ReactNode;
  crumbs: ReturnType<typeof areaTabTrail>;
  subtitle?: ReactNode;
  cover?: typeof DEFAULT_COVER;
  /** Which of its views it is (`CloudPage`). */
  tab?: TabPlace;
  /** At the head's end: over the whole page (`AreaWideButton`), its „Einstellungen“ (`useAreaSettings`). */
  actions?: ReactNode;
} {
  const settings = useAreaSettings(area);
  // An Unterbereich without its own: its area's (`areaCover`).
  const ui = useCloud();
  const areas = withOwnArea(ui.home) ?? [];
  if (!area) return { title: ' ', crumbs: [] };
  return {
    title: area.name,
    lead: <AreaMark area={area} size="head" />,
    crumbs: areaTabTrail(ui.workspace.id, areas, area, current),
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
