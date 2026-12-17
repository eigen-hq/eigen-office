import { toast as sonner } from 'sonner';

export type ToastTone = 'neutral' | 'danger';

/** One thing to do about it, e.g. „Rückgängig“ (as Cloud's toast). */
export interface ToastAction {
  label: string;
  run: () => void;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone: ToastTone;
  action?: ToastAction;
}

/** Shows a short-lived status message for background actions (archive, delete). */
export type ShowToast = (text: string, tone?: ToastTone, action?: ToastAction) => void;

const VISIBLE_MS = 4000;
/** Longer with something to click: nobody reaches a button in four seconds by keyboard. */
const WITH_ACTION_MS = 8000;

/**
 * The one region all toasts show in (shadcn's sonner), a child of `<body>`. A manual popover,
 * raised anew with each message: in the top layer above an element shown fullscreen (the
 * presenter's view) and above React Aria's modals, which leave it pressable
 * (`data-react-aria-top-layer`) – their „Rückgängig“ works over a dialog.
 */
let region: HTMLDivElement | null = null;

/** The `<Toaster>`'s element (`null` once it goes – unless another took its place). */
export function setToastRegion(element: HTMLDivElement | null, leaving?: HTMLDivElement) {
  if (element) {
    region = element;
    raiseToastRegion();
  } else if (region === leaving) region = null;
}

/** Puts the region in `<body>` and on top of what opened since (a fullscreen element). */
function raiseToastRegion() {
  if (!region) return;
  if (region.parentElement !== document.body) document.body.append(region);
  // Browsers without popovers (and the tests' DOM) keep it on its z layer.
  if (!region.showPopover) return;
  if (region.matches(':popover-open')) region.hidePopover();
  region.showPopover();
}

/** Shows a message in the app's one `<Toaster>`. */
export function showToast(text: string, tone: ToastTone = 'neutral', action?: ToastAction) {
  raiseToastRegion();
  const options = {
    // The same message again (a refused key pressed twice) is the one shown, its time anew.
    id: text,
    duration: action ? WITH_ACTION_MS : VISIBLE_MS,
    ...(action ? { action: { label: action.label, onClick: () => action.run() } } : {}),
  };
  if (tone === 'danger') sonner.error(text, options);
  else sonner.success(text, options);
}

/**
 * Short-lived status message for background actions (archive, delete) – shown in the app's one
 * `<Toaster>` (shadcn's sonner) the moment `show` is called. The first item stays for the pages
 * that still hand it to `<Toast>`; it is always `null`.
 */
export function useToast(): readonly [ToastMessage | null, ShowToast] {
  return [null, showToast];
}
