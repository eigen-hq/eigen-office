import { useLocation } from 'react-router';
import { useMediaQuery } from '@/hooks/use-media-query';
import { isSenderPath } from '@/lib/routes';
import { COMMUNITY_QUERY } from '../lib/areas';
import { useCloud } from './useCloud';
import { useStoredChoice } from './useStoredChoice';

/** What of „Gemeinschaft“ the address opens: an area (its tabs, a folder in it) or a chat. */
export function useCommunityOpen(): {
  areaId: string | null;
  chatId: string | null;
  shown: boolean;
} {
  const ui = useCloud();
  const { pathname } = useLocation();
  if (isSenderPath(pathname)) return { areaId: null, chatId: null, shown: false };
  const area =
    /\/bereich\/([^/?]+)/.exec(pathname)?.[1] ?? /\/bereich\/([^/?]+)/.exec(ui.barRow ?? '')?.[1];
  const chat = /\/chat\/([^/?]+)/.exec(pathname)?.[1];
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
 * it), a window too narrow for the column, every other page. „Gemeinschaft“'s own address counts: it
 * passes on to an area (`AreasPage`) – as if beside, the column stood there a moment and glided away
 * (the user, 2026-12-22: „flackert“).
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
  const passing = shown && !areaId && !chatId;
  if (!beside || !(passing || (areaId && WIDE_PAGES.test(pathname)))) return null;
  const wide = width === 'wide';
  return { wide, toggle: () => setWidth(wide ? 'beside' : 'wide') };
}
