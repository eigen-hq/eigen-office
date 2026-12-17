import { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSonner } from 'sonner';
import { placeToastRegion, setToastRegion, type ToastMessage } from './hooks/useToast';
import { Toaster as SonnerToaster } from './shadcn/sonner';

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
  const { toasts } = useSonner();
  const showing = toasts.length > 0;

  useLayoutEffect(() => {
    setToastRegion(element);
    return () => {
      element.remove();
      setToastRegion(null, element);
    };
  }, [element]);

  // While one shows: a dialog opening takes it in, one closing (or unmounted) gives it back.
  useLayoutEffect(() => {
    if (!showing) return;
    const observer = new MutationObserver(() => placeToastRegion(false));
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['open'],
    });
    return () => observer.disconnect();
  }, [showing]);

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
