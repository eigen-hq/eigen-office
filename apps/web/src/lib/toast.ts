import { toast } from 'sonner';

/**
 * The app's one kind of toast (shadcn's sonner): something did not work, and why. Nothing is said
 * of what went well – no „gelöscht“, no „kopiert“, no „Rückgängig“ (the user, 2026-12-25). The tone
 * is named at every call, so none slips in unnoticed. One thing to do about it goes along
 * („Erneut versuchen“ on a failed upload). Handed to a section as `onNotify`.
 */
export type ShowToast = (
  text: string,
  tone: 'danger',
  action?: { label: string; run: () => void },
) => void;

export const showToast: ShowToast = (text, _tone, action) => {
  toast.error(text, {
    // The same message again (a refused key pressed twice) is the one shown, its time anew.
    id: text,
    ...(action && { action: { label: action.label, onClick: () => action.run() } }),
  });
};
