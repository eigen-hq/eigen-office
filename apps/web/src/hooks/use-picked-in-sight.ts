import { useLayoutEffect, useState } from 'react';

/**
 * A row of tabs wider than its room scrolls: the picked one stays in sight, also as the row or the
 * tab changes its width (a panel opening beside it, the font coming in). Only the row itself moves –
 * `scrollIntoView` would take the page along. Give what it returns to the row as `ref`.
 */
export function usePickedInSight(value: string) {
  // As state: React Aria puts the row in only after the first effects ran.
  const [row, setRow] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const picked = row?.querySelector('[data-selected]');
    if (!row || !picked) return;
    const show = () => {
      const room = row.getBoundingClientRect();
      const tab = picked.getBoundingClientRect();
      if (tab.left < room.left) row.scrollBy({ left: tab.left - room.left });
      else if (tab.right > room.right) row.scrollBy({ left: tab.right - room.right });
    };
    show();
    const watch = new ResizeObserver(show);
    watch.observe(row);
    watch.observe(picked);
    return () => watch.disconnect();
  }, [row, value]);
  return setRow;
}
