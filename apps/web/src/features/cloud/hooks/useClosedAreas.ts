import { useState } from 'react';

const CLOSED_KEY = 'slider.cloud.areasClosed';

/**
 * The areas whose sub-areas are folded away in the side bar – kept in this browser, the same in
 * Cloud's bar and Sender's.
 */
export function useClosedAreas() {
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(CLOSED_KEY) ?? '[]') as string[]);
    } catch {
      return new Set();
    }
  });
  const toggle = (areaId: string) =>
    setClosed((before) => {
      const next = new Set(before);
      if (!next.delete(areaId)) next.add(areaId);
      try {
        localStorage.setItem(CLOSED_KEY, JSON.stringify([...next]));
      } catch {
        // Not kept, then: it still folds for now.
      }
      return next;
    });
  return [closed, toggle] as const;
}
