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
 * The one region all toasts show in (shadcn's sonner). A modal `<dialog>` makes everything
 * outside it inert – a toast beside it would show but could not be clicked („Rückgängig“) –, so
 * the region moves into the topmost open modal dialog and back. It is a manual popover there,
 * raised anew with each message: in the top layer above the dialog, free of its clipping. The
 * region's own element is moved (not the portal's target changed): sonner keeps its toasts.
 */
let region: HTMLDivElement | null = null;

/** The `<Toaster>`'s element (`null` once it goes – unless another took its place). */
export function setToastRegion(element: HTMLDivElement | null, leaving?: HTMLDivElement) {
  if (element) {
    region = element;
    placeToastRegion(true);
  } else if (region === leaving) region = null;
}

const isModal = (dialog: HTMLDialogElement) => {
  try {
    return dialog.matches(':modal');
  } catch {
    // Browsers without `:modal` (and the tests' DOM).
    return dialog.open;
  }
};

/** Puts the region where it can be seen and clicked; `raise` lifts it above what opened since. */
export function placeToastRegion(raise: boolean) {
  if (!region) return;
  const modal = [...document.querySelectorAll('dialog')].filter(isModal).at(-1);
  const parent = modal ?? document.body;
  const moved = region.parentElement !== parent;
  if (moved) parent.append(region);
  // Browsers without popovers (and the tests' DOM) keep it where it is.
  if (!region.showPopover || !(moved || raise)) return;
  if (region.matches(':popover-open')) region.hidePopover();
  region.showPopover();
}

/** Shows a message in the app's one `<Toaster>`. */
export function showToast(text: string, tone: ToastTone = 'neutral', action?: ToastAction) {
  placeToastRegion(true);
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
