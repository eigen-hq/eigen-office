import { useEffect, useState } from 'react';
import { useSettingSearch } from '@/components/setting-rows';

/**
 * The sections whose group is on the page – watched, as groups come and go with their data and with
 * what is searched for.
 */
export function useShownSections<T extends { id: string }>(sections: readonly T[]): readonly T[] {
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
            const group = id ? document.getElementById(id) : null;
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
  }, [key, search]);
  // Before the first look: all of them.
  if (present === null) return sections;
  const ids = present.split(' ');
  return sections.filter((section) => ids.includes(section.id));
}
