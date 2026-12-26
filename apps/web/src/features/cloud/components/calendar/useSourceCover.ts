import { useCoverActions } from '@/components/cover-actions';
import { DEFAULT_COVER } from '@/features/chat';
import { useMailboxCovers } from '@/lib/api';
import { CALENDAR_COVERS, PAGE_COVERS } from '@/lib/page-covers';
import { useCloud } from '../../hooks/useCloud';
import { useScopeCover } from '../../hooks/useScopeCover';
import { useStoredChoice } from '../../hooks/useStoredChoice';
import { WORKSPACE_SCOPE } from '../../lib/scopes';
import { WORKSPACE_SOURCE } from './sources';

const PRESETS = CALENDAR_COVERS.map((banner) => banner.preset);

/** The calendar's own picture picked in this browser, and its setter. */
export const useCalendarBanner = () =>
  useStoredChoice('slider.calendar.cover', PRESETS, PRESETS[0]!);

/**
 * The picture over the calendar's head by the source open in it (`sources.ts`): the workspace's as
 * on Aufgaben, a mailbox's as on Post, changed only there; „Alle“ the page's own – one of three
 * (`CALENDAR_COVERS`), picked in the head's menu (`actions`: „Bild“, only there), kept in this
 * browser.
 */
export function useSourceCover(source: string | null) {
  const ui = useCloud();
  const [worn, wear] = useCalendarBanner();
  const { actions, preview } = useCoverActions(
    false,
    (choice) => {
      const picked = PRESETS.find((each) => choice && 'preset' in choice && each === choice.preset);
      if (picked) wear(picked);
    },
    { banners: CALENDAR_COVERS, worn },
  );
  const ofWorkspace = useScopeCover(WORKSPACE_SCOPE);
  const covers = useMailboxCovers(ui.workspace.id).data;
  if (!source)
    return { cover: preview ?? { ...PAGE_COVERS.calendar, preset: worn }, coverActions: actions };
  const cover =
    source === WORKSPACE_SOURCE
      ? ofWorkspace
      : // Still on their way: none, no default flashing before one's own.
        covers
        ? (covers[source] ?? DEFAULT_COVER)
        : null;
  return { cover, coverActions: [] };
}
