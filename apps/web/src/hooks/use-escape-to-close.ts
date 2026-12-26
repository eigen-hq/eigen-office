import { useEffect, useEffectEvent } from 'react';
import { isTextTarget } from '@/lib/dom';
import { overlayOpen } from '@/lib/overlays';

/** Esc closes a panel beside the page while it is `open` – not a field's Esc, nor an overlay's. */
export function useEscapeToClose(open: boolean, close: () => void) {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!open || event.key !== 'Escape' || event.defaultPrevented) return;
    if (isTextTarget(event.target) || overlayOpen()) return;
    event.preventDefault();
    close();
  });
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
