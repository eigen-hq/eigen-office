import { useCallback, useSyncExternalStore } from 'react';
import { readString, writeString } from '@/lib/storage';
import { SORT_TURNS } from '../lib/kinds';

// One value per key for every place that shows it (the side bar, its setting, the header's logo
// on its axis) – kept here too where the browser keeps nothing.
const held = new Map<string, string>();
const listeners = new Map<string, Set<() => void>>();

/** A choice among a few (sort order, rows or tiles), remembered in this browser. */
export function useStoredChoice<T extends string>(key: string, options: readonly T[], fallback: T) {
  const subscribe = useCallback(
    (changed: () => void) => {
      const each = listeners.get(key) ?? new Set();
      listeners.set(key, each);
      each.add(changed);
      return () => void each.delete(changed);
    },
    [key],
  );
  const stored = useSyncExternalStore(subscribe, () => held.get(key) ?? readString(key));
  const value = (options as readonly string[]).includes(stored ?? '') ? (stored as T) : fallback;
  const update = (next: T) => {
    held.set(key, next);
    writeString(key, next);
    listeners.get(key)?.forEach((changed) => changed());
  };
  return [value, update] as const;
}

/** A list's order and its turn, remembered in this browser under `key` – `list`: each list its own. */
export function useStoredSort<T extends string>(
  key: string,
  options: readonly T[],
  fallback: T,
  list = '',
) {
  const [sort, setSort] = useStoredChoice(`${key}${list}`, options, fallback);
  const [turn, setTurn] = useStoredChoice(`${key}-turn${list}`, SORT_TURNS, 'as-is');
  const order = (next: T, turned: boolean) => {
    setTurn(turned ? 'reversed' : 'as-is');
    setSort(next);
  };
  return {
    sort,
    turn,
    /** The list's header: a column's button sorts by it, pressed again the other way round. */
    sortBy: (next: T) => order(next, next === sort && turn === 'as-is'),
    /** The row of choices: as it reads, from the start. */
    pickSort: (next: T) => order(next, false),
  };
}
