import { vi } from 'vitest';

/**
 * Test doubles for per-browser storage in the node test project (no DOM, no `localStorage`).
 * Call `vi.unstubAllGlobals()` in `afterEach`.
 */

type Area = 'localStorage' | 'sessionStorage';

/** In-memory storage seeded with `initial`; `area` picks local (default) or session storage. */
export function stubStorage(initial: Record<string, string> = {}, area: Area = 'localStorage') {
  const values = new Map(Object.entries(initial));
  vi.stubGlobal(area, {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  });
}

/** Storage that throws on every access (private mode, blocked site data). */
export function stubBrokenStorage(area: Area = 'localStorage') {
  const denied = () => {
    throw new Error('denied');
  };
  vi.stubGlobal(area, { getItem: denied, setItem: denied, removeItem: denied });
}
