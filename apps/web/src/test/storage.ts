import { vi } from 'vitest';

/**
 * Test doubles for `sessionStorage` in the node test project (no DOM).
 * Call `vi.unstubAllGlobals()` in `afterEach`.
 */

/** In-memory session storage. */
export function stubStorage() {
  const values = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  });
}

/** Session storage that throws on every access (private mode, blocked site data). */
export function stubBrokenStorage() {
  const denied = () => {
    throw new Error('denied');
  };
  vi.stubGlobal('sessionStorage', { getItem: denied, setItem: denied, removeItem: denied });
}
