import { useLayoutEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Toaster as Sonner, toast as sonner, type ToasterProps } from 'sonner';
import { useThemePreference } from '@/lib/theme';
import { Icon } from '@/components/icon';
import { Spinner } from '@/components/ui/spinner';

/** shadcn's `sonner.tsx`: our theme choice instead of next-themes, our icons instead of lucide. */
const SonnerToaster = ({ ...props }: ToasterProps) => {
  // „System“ is resolved by sonner itself, as `lib/theme.ts` does for `<html data-theme>`.
  const [theme] = useThemePreference();

  return (
    <Sonner
      theme={theme}
      className="toaster group"
      icons={{
        success: <Icon name="checkCircle" className="size-4" />,
        info: <Icon name="info" className="size-4" />,
        warning: <Icon name="warning" className="size-4" />,
        error: <Icon name="error" className="size-4" />,
        loading: <Spinner className="size-4" />,
      }}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
          '--border-radius': 'var(--radius)',
        } as CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: 'cn-toast',
        },
      }}
      {...props}
    />
  );
};

/*
 * Ours: the one region all toasts show in, a child of `<body>`. A manual popover, raised anew with
 * each message: in the top layer above an element shown fullscreen (the presenter's view) and
 * above React Aria's modals, which leave it pressable (`data-react-aria-top-layer`) – their
 * „Rückgängig“ works over a dialog.
 */
let region: HTMLDivElement | null = null;

/** Puts the region in `<body>` and on top of what opened since (a fullscreen element). */
function raiseToastRegion() {
  if (!region) return;
  if (region.parentElement !== document.body) document.body.append(region);
  // Browsers without popovers (and the tests' DOM) keep it on its z layer.
  if (!region.showPopover) return;
  if (region.matches(':popover-open')) region.hidePopover();
  region.showPopover();
}

/** Mounted once at the app's root: where every toast shows (`showToast`). */
function Toaster(props: ToasterProps) {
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
    region = element;
    raiseToastRegion();
    return () => {
      element.remove();
      // Unless another took its place.
      if (region === element) region = null;
    };
  }, [element]);

  return createPortal(
    <SonnerToaster
      position="bottom-center"
      hotkey={[]}
      customAriaLabel="Mitteilungen"
      {...props}
    />,
    element,
  );
}

export type ToastTone = 'neutral' | 'danger';

/** One thing to do about it, e.g. „Rückgängig“ (as Cloud's toast). */
export interface ToastAction {
  label: string;
  run: () => void;
}

/** Shows a short-lived status message for background actions (archive, delete). */
export type ShowToast = (text: string, tone?: ToastTone, action?: ToastAction) => void;

const VISIBLE_MS = 4000;
/** Longer with something to click: nobody reaches a button in four seconds by keyboard. */
const WITH_ACTION_MS = 8000;

/** Ours: shows a message in the app's one `<Toaster>` – sonner's success or error toast. */
const showToast: ShowToast = (text, tone = 'neutral', action) => {
  raiseToastRegion();
  const options = {
    // The same message again (a refused key pressed twice) is the one shown, its time anew.
    id: text,
    duration: action ? WITH_ACTION_MS : VISIBLE_MS,
    ...(action ? { action: { label: action.label, onClick: () => action.run() } } : {}),
  };
  if (tone === 'danger') sonner.error(text, options);
  else sonner.success(text, options);
};

export { showToast, Toaster };
