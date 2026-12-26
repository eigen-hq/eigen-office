import { useEffect, useEffectEvent, useState } from 'react';

/**
 * Counts what changes under `root` – someone's typing, a live block coming in, one's own, what a
 * drawing says once it is read (`data-said`). `onChange` is told of each as it happens.
 */
export function usePageChanges(root: HTMLElement | null, onChange?: () => void) {
  const [changes, setChanges] = useState(0);
  const changed = useEffectEvent(() => onChange?.());
  useEffect(() => {
    if (!root) return;
    const watch = new MutationObserver(() => {
      setChanges((count) => count + 1);
      changed();
    });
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
