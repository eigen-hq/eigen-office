import { useEffect, useState, type RefObject } from 'react';
import { useSettingSearch } from '@/components/setting-rows';
import { sectionElement } from './section-element';

/**
 * The sections whose group is on the page – watched, as groups come and go with their data and with
 * what is searched for. With a `box`: only those in it.
 */
export function useShownSections<T extends { id: string }>(
  sections: readonly T[],
  box?: RefObject<HTMLElement | null>,
): readonly T[] {
  const key = sections.map((section) => section.id).join(' ');
  const search = useSettingSearch();
  const [present, setPresent] = useState<string | null>(null);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setPresent(
        key
          .split(' ')
          // An empty group: its section shows only to others (`empty:hidden`).
          // Searched for something else, it is there but not drawn.
          .filter((id) => {
            const group = sectionElement(id, box);
            return group?.firstElementChild && group.getClientRects().length > 0;
          })
          .join(' '),
      );
    };
    update();
    const observer = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(update);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [key, search, box]);
  // Before the first look: all of them.
  if (present === null) return sections;
  const ids = present.split(' ');
  return sections.filter((section) => ids.includes(section.id));
}
