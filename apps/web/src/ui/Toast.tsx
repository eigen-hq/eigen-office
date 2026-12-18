import { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { setToastRegion, type ToastMessage } from './hooks/useToast';
import { Toaster as SonnerToaster } from '@/components/ui/sonner';

/** Mounted once at the app's root: where every toast shows (`showToast`, `useToast`). */
export function Toaster() {
  const [element] = useState(() => {
    const div = document.createElement('div');
    div.setAttribute('popover', 'manual');
    // React Aria's modals leave it visible (`ariaHideOutside`), as sonner's own region.
    div.setAttribute('data-react-aria-top-layer', 'true');
    // A popover's own look off: no box, no border, its content placed by sonner.
    div.style.cssText = 'margin:0;padding:0;border:0;background:none;overflow:visible';
    return div;
  });

  useLayoutEffect(() => {
    setToastRegion(element);
    return () => {
      element.remove();
      setToastRegion(null, element);
    };
  }, [element]);

  return createPortal(
    <SonnerToaster position="bottom-center" hotkey={[]} customAriaLabel="Mitteilungen" />,
    element,
  );
}

/**
 * Kept so the pages that render it need not change: messages show in the root's `<Toaster>` as
 * `useToast`'s `show` is called. Renders nothing itself.
 */
export function Toast(_props: { toast: ToastMessage | null }) {
  return null;
}
