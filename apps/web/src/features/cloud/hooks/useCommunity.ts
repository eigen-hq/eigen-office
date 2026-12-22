import { parsePath, useLocation } from 'react-router';
import { useSenderOrNull } from '@/features/sender';
import { useMediaQuery } from '@/hooks/use-media-query';
import { isSenderPath, routes } from '@/lib/routes';
import { COMMUNITY_QUERY, withOwnArea } from '../lib/areas';
import { useCloud } from './useCloud';
import { useLastPages, type LastPage } from './useLastPages';
import { useStoredChoice } from './useStoredChoice';

const areaIn = (path: string) => /\/bereich\/([^/?]+)/.exec(path)?.[1];
const chatIn = (path: string) => /\/chat\/([^/?]+)/.exec(path)?.[1];

/**
 * Where one was last in „Gemeinschaft“ (the user, 2026-12-22): the area with its tab, or the chat.
 * `null`: nowhere yet, or it is gone – an area deleted, a group left.
 */
export function useLastInCommunity(): LastPage | null {
  const ui = useCloud();
  const sender = useSenderOrNull();
  const list = routes.cloudAreas(ui.workspace.id);
  const last = useLastPages()[list];
  // The list is a page of its own only in a narrow window.
  const beside = useMediaQuery(COMMUNITY_QUERY);
  if (!last || (beside && parsePath(last.to).pathname === list)) return null;
  const areaId = areaIn(last.to);
  if (areaId) {
    const areas = withOwnArea(ui.home);
    return !areas || areas.some((area) => area.id === areaId) ? last : null;
  }
  const chatId = chatIn(last.to);
  return !chatId || !sender?.home || sender.channel(chatId) ? last : null;
}

/** What of „Gemeinschaft“ the address opens: an area (its tabs, a folder in it) or a chat. */
export function useCommunityOpen(): {
  areaId: string | null;
  chatId: string | null;
  shown: boolean;
} {
  const ui = useCloud();
  const { pathname } = useLocation();
  const area = areaIn(pathname) ?? areaIn(ui.barRow ?? '');
  const chat = chatIn(pathname);
  const list = /\/bereiche\/?$/.test(pathname);
  return {
    areaId: area ?? null,
    chatId: chat && !area ? chat : null,
    shown: Boolean(area || chat || list),
  };
}

/** The pages an area may fill alone: its Startseite, files (a folder too), to-dos and agents. */
const WIDE_PAGES = /\/(bereich\/[^/]+(\/(dateien|aufgaben|agenten))?|ordner\/[^/]+)\/?$/;

/**
 * An area over the whole page, „Gemeinschaft“'s column gone (the user, 2026-12-22) – one choice for
 * all areas, kept in this browser. `null` where there is none: its chat (the column stays beside
 * it) – so never in Sender, whose areas are their chats –, a window too narrow for the column, every
 * other page. „Gemeinschaft“'s own address counts where it passes on to such a page (`AreasPage`) – as if
 * beside, the column stood there a moment and glided away (the user, 2026-12-22: „flackert“).
 */
export function useAreaWide(): { wide: boolean; toggle: () => void } | null {
  const { areaId, chatId, shown } = useCommunityOpen();
  const { pathname } = useLocation();
  const beside = useMediaQuery(COMMUNITY_QUERY);
  const [width, setWidth] = useStoredChoice(
    'slider.community.area',
    ['beside', 'wide'] as const,
    'beside',
  );
  const last = useLastInCommunity();
  const passing =
    shown && !areaId && !chatId && (!last || WIDE_PAGES.test(parsePath(last.to).pathname ?? ''));
  if (isSenderPath(pathname) || !beside || !(passing || (areaId && WIDE_PAGES.test(pathname))))
    return null;
  const wide = width === 'wide';
  return { wide, toggle: () => setWidth(wide ? 'beside' : 'wide') };
}
