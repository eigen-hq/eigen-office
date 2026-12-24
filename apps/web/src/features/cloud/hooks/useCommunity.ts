import { parsePath, useLocation } from 'react-router';
import { useChatOrNull } from '@/features/chat';
import { useMediaQuery } from '@/hooks/use-media-query';
import { routes } from '@/lib/routes';
import { COMMUNITY_QUERY, withOwnArea } from '../lib/areas';
import { useCloud } from './useCloud';
import { useLastPages, type LastPage } from './useLastPages';
import { useStoredChoice } from './useStoredChoice';

const areaIn = (path: string) => /\/bereich\/([^/?]+)/.exec(path)?.[1];
const chatIn = (path: string) => /\/chat\/([^/?]+)/.exec(path)?.[1];

/** The last page in „Bereiche“ or „Team“ – not the list itself where that only passes on. */
function useLastBeside(list: string): LastPage | null {
  const last = useLastPages()[list];
  // The list is a page of its own only in a narrow window.
  const beside = useMediaQuery(COMMUNITY_QUERY);
  return !last || (beside && parsePath(last.to).pathname === list) ? null : last;
}

/**
 * Where one was last in „Bereiche“ (the user, 2026-12-22): the area with its tab. `null`: nowhere
 * yet, or it is gone – or a chat, from when „Team“ was a tab there.
 */
export function useLastArea(): LastPage | null {
  const ui = useCloud();
  const last = useLastBeside(routes.cloudAreas(ui.workspace.id));
  if (!last) return null;
  const areaId = areaIn(last.to);
  if (!areaId) return chatIn(last.to) ? null : last;
  const areas = withOwnArea(ui.home);
  return !areas || areas.some((area) => area.id === areaId) ? last : null;
}

/** Where one was last in „Team“: the chat. `null`: nowhere yet, or it is gone – a group left. */
export function useLastChat(): LastPage | null {
  const ui = useCloud();
  const chatUi = useChatOrNull();
  const last = useLastBeside(routes.cloudTeam(ui.workspace.id));
  const chatId = last && chatIn(last.to);
  return !chatId || !chatUi?.home || chatUi.channel(chatId) ? last : null;
}

/**
 * Which column stands beside the page by its address, and what of it is open: „Bereiche“'s with an
 * area (its tabs, a folder in it), „Team“'s with a chat. `null`: neither.
 */
export function useCommunityOpen(): {
  list: 'areas' | 'team' | null;
  areaId: string | null;
  chatId: string | null;
} {
  const ui = useCloud();
  const { pathname } = useLocation();
  const area = areaIn(pathname) ?? areaIn(ui.barRow ?? '') ?? null;
  const chat = area ? null : (chatIn(pathname) ?? null);
  return {
    list:
      area || /\/bereiche\/?$/.test(pathname)
        ? 'areas'
        : chat || /\/team\/?$/.test(pathname)
          ? 'team'
          : null,
    areaId: area,
    chatId: chat,
  };
}

/**
 * The pages an area may fill alone: every view of it – its chat too, on which it opens (the user,
 * 2026-12-24) – and a folder in its files.
 */
const WIDE_PAGES =
  /\/(bereich\/[^/]+(\/(seite|dateien|aufgaben|agenten|chat(\/[^/]+)?))?|ordner\/[^/]+)\/?$/;

/**
 * An area over the whole page, „Bereiche“'s column gone (the user, 2026-12-22) – one choice for all
 * areas, kept in this browser. `null` where there is none: a window too narrow for the column, every other
 * page. „Bereiche“'s own address counts where it passes on to such a page (`AreasPage`) – as if
 * beside, the column stood there a moment and glided away (the user, 2026-12-22: „flackert“).
 */
export function useAreaWide(): { wide: boolean; toggle: () => void } | null {
  const { list, areaId } = useCommunityOpen();
  const { pathname } = useLocation();
  const beside = useMediaQuery(COMMUNITY_QUERY);
  const [width, setWidth] = useStoredChoice(
    'slider.community.area',
    ['beside', 'wide'] as const,
    'beside',
  );
  const last = useLastArea();
  const passing =
    list === 'areas' && !areaId && (!last || WIDE_PAGES.test(parsePath(last.to).pathname ?? ''));
  if (!beside || !(passing || (areaId && WIDE_PAGES.test(pathname)))) return null;
  const wide = width === 'wide';
  return { wide, toggle: () => setWidth(wide ? 'beside' : 'wide') };
}
