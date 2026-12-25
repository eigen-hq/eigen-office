import { useEffect, useState } from 'react';

/* What a page's row and its outline both watch: the box it scrolls in, and its changes. */

/** The nearest box around `node` that scrolls – CloudPage's, under the header. */
export function scrollerOf(node: Element): Element | null {
  for (let at = node.parentElement; at; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at);
    if (overflowY === 'auto' || overflowY === 'scroll') return at;
  }
  return null;
}

/**
 * Counts what changes under `root` – someone's typing, a live block coming in, one's own, what a
 * drawing says once it is read (`data-said`).
 */
export function usePageChanges(root: HTMLElement | null) {
  const [changes, setChanges] = useState(0);
  useEffect(() => {
    if (!root) return;
    const watch = new MutationObserver(() => setChanges((count) => count + 1));
    watch.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributeFilter: ['data-said'],
    });
    return () => watch.disconnect();
  }, [root]);
  return changes;
}
