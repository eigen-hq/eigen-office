/** How long the page has to come first. */
const PAGE_FIRST_MS = 2000;

/**
 * Does `work` once the page stands and the browser has nothing better to do: for code fetched
 * ahead. The wait first – while a page waits for its own code the browser counts as idle, and what
 * is fetched ahead then takes the line from it. Safari has no `requestIdleCallback`: the wait alone.
 */
export function whenIdle(work: () => void): void {
  if (typeof window === 'undefined') return;
  setTimeout(() => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(work, { timeout: 3000 });
    else work();
  }, PAGE_FIRST_MS);
}
