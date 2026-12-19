import { toast } from 'sonner';

/*
 * The app's way to say something in a toast (shadcn's sonner: `toast.success` / `toast.error`),
 * handed to a section as `onNotify`. One thing to do about it goes along (as Cloud's „Rückgängig“).
 */

type ToastTone = 'neutral' | 'danger';

/** One thing to do about it, e.g. „Rückgängig“. */
interface ToastAction {
  label: string;
  run: () => void;
}

/** Shows a short-lived status message for background actions (archive, delete). */
export type ShowToast = (text: string, tone?: ToastTone, action?: ToastAction) => void;

export const showToast: ShowToast = (text, tone = 'neutral', action) => {
  const options = {
    // The same message again (a refused key pressed twice) is the one shown, its time anew.
    id: text,
    ...(action ? { action: { label: action.label, onClick: () => action.run() } } : {}),
  };
  if (tone === 'danger') toast.error(text, options);
  else toast.success(text, options);
};
