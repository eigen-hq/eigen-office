import { useToast, type ToastMessage } from '@/ui';

export type CloudToastMessage = ToastMessage;

export type Notify = (
  text: string,
  tone?: CloudToastMessage['tone'],
  action?: CloudToastMessage['action'],
) => void;

/** The kit's toast with one action beside the text – deleting is undone from here. */
export function useCloudToast() {
  const [toast, notify] = useToast();
  // Its action done, sonner takes it away itself.
  return { toast, notify: notify as Notify, dismiss: () => {} };
}

/** Kept so Cloud need not change: its messages show in the app's one `<Toaster>`. */
export function CloudToast(_props: { toast: CloudToastMessage | null; onDismiss: () => void }) {
  return null;
}
