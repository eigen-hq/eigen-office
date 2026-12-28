import { useEffect, useMemo } from 'react';
import type { MailboxCover } from '@slider/shared';
import { DEFAULT_COVER } from '@/features/chat';
import { useDayPart } from '@/hooks/use-day-part';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useMailboxCovers, usePeopleCovers } from '@/lib/api';
import { bannerUrl } from '@/lib/cover-banner';
import { NARROW_QUERY } from '@/lib/narrow-query';
import { PAGE_COVERS } from '@/lib/page-covers';
import { useThemeMode } from '@/lib/theme';
import { whenIdle } from '@/lib/when-idle';
import { areaCover, withOwnArea } from '../lib/areas';
import { useCalendarBanner } from '../components/calendar/useSourceCover';
import { useCloud } from './useCloud';

/** So many pictures at most: a workspace of a hundred areas does not fetch them all. */
const AT_MOST = 40;

/**
 * The pictures fetched, by their address. Held, not only fetched: a browser asks the server about
 * a picture again once no one holds it any more, and shows one held at once.
 */
const held = new Map<string, HTMLImageElement>();

/** Holds exactly these, fetching what is new in their order. */
function hold(urls: readonly string[]) {
  const wanted = new Set(urls);
  for (const url of held.keys()) if (!wanted.has(url)) held.delete(url);
  for (const url of wanted) {
    if (held.has(url)) continue;
    const image = new Image();
    image.fetchPriority = 'low';
    // Not there (offline): asked for anew the next time.
    image.onerror = () => held.delete(url);
    image.src = url;
    held.set(url, image);
  }
}

/**
 * The heads' pictures ahead, once the first page stands: each page's own, the areas', the
 * mailboxes' and the people's – a page opened stands with its picture instead of it coming after (the user,
 * 2026-12-26). In the light of the hour, those of the theme shown first; the other theme's too,
 * as the head waits for both (`FadeSwitch`) – not on a phone, where it does not.
 */
export function useCoversAhead() {
  const { home, workspace } = useCloud();
  const mailboxes = useMailboxCovers(workspace.id).data;
  const people = usePeopleCovers(workspace.id).data;
  const [calendar] = useCalendarBanner();
  const part = useDayPart();
  const phone = useMediaQuery(NARROW_QUERY);
  const mode = useThemeMode() === 'light' ? 'hell' : 'dunkel';
  const urls = useMemo(() => {
    const areas = withOwnArea(home) ?? [];
    const covers: MailboxCover[] = [
      ...Object.values({ ...PAGE_COVERS, calendar: { ...PAGE_COVERS.calendar, preset: calendar } }),
      DEFAULT_COVER,
      ...areas.flatMap((area) => areaCover(area, areas) ?? []),
      ...Object.values(mailboxes ?? {}),
      ...Object.values(people ?? {}),
    ];
    const other = mode === 'hell' ? 'dunkel' : 'hell';
    const of = (shown: 'hell' | 'dunkel') =>
      [
        ...new Set(
          covers.map(({ url, preset }) => (preset ? bannerUrl(preset, shown, part) : url)),
        ),
      ].slice(0, AT_MOST);
    return [...of(mode), ...(phone ? [] : of(other))];
  }, [home, mailboxes, people, calendar, part, phone, mode]);
  useEffect(() => {
    let over = false;
    whenIdle(() => {
      if (!over) hold(urls);
    });
    return () => {
      over = true;
    };
  }, [urls]);
}
