import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Dialog } from 'react-aria-components';
import { IN_ITS_PLACE } from '@/components/motion';
import { askedAt } from '@/lib/asked-at';
import { cn } from '@/lib/utils';
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Popover, PopoverDescription, PopoverHeader, PopoverTitle } from '@/components/ui/popover';
import { Spinner } from '@/components/ui/spinner';
import { type Icon as PhosphorIcon } from '@phosphor-icons/react';

interface ConfirmDialogProps {
  /** Defaults to `true` for dialogs that are mounted only while they show. */
  open?: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  /** The action, e.g. "Endgültig löschen". */
  confirmLabel: string;
  confirmIcon?: PhosphorIcon;
  /** `danger` (default) for destructive actions, `primary` for e.g. "Speichern". */
  tone?: 'danger' | 'primary';
  /** Runs on the confirm button; optional when `form` submits instead. */
  onConfirm?: () => void;
  /**
   * Id of a `<form>` in `children`: the confirm button becomes its submit button, so Enter in a
   * field confirms too (rename dialogs). Handle the action in the form's `onSubmit`.
   */
  form?: string;
  /** The action is running: spinner on the confirm button, which is disabled meanwhile. */
  pending?: boolean;
  /** Disabled without a spinner (e.g. while another action of the dialog runs). */
  confirmDisabled?: boolean;
  /** Why the action failed, shown as an alert below the content. */
  error?: ReactNode;
  /** Extra content between header and footer (a list, a select, a type-to-confirm field). */
  children?: ReactNode;
  className?: string;
  /**
   * Where it opens. Defaults to `here` – shadcn's popover right where it was asked for (`askedAt`:
   * in the menu's place, at the button, the picked row) – for a question confirmed by a danger action
   * („X löschen?“, „verlassen?“, „abmelden?“), else `center`: shadcn's alert dialog (forms and
   * `primary` questions: rename, colour, save) – also where nothing says where it was asked.
   */
  placement?: 'center' | 'here';
}

/**
 * A question that must be answered (`role="alertdialog"`): title, description, what it needs,
 * and the standard footer – ghost „Abbrechen“ and a danger (or primary) action. A press beside it
 * closes it as „Abbrechen“ does. What goes into the „Papierkorb“ is not asked about at all.
 */
export function ConfirmDialog({
  open = true,
  onClose,
  title,
  description,
  confirmLabel,
  confirmIcon: ConfirmIcon,
  tone = 'danger',
  onConfirm,
  form,
  pending = false,
  confirmDisabled = false,
  error,
  children,
  className,
  placement = tone === 'danger' && form === undefined ? 'here' : 'center',
}: ConfirmDialogProps) {
  const hasError = error !== undefined && error !== null && error !== false && error !== '';
  // Where it was asked, as it opens – what stood there may be gone from the page after.
  const [place, setPlace] = useState(() => (open ? askedAt() : null));
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setPlace(askedAt());
  }
  const spot = useRef<HTMLSpanElement>(null);
  const modal = {
    isOpen: open,
    onOpenChange: (next: boolean) => {
      if (!next) onClose();
    },
    isDismissable: true,
  };
  const footer = (
    <>
      <Button variant="ghost" onPress={onClose}>
        Abbrechen
      </Button>
      <Button
        {...(form !== undefined && { type: 'submit' as const, form })}
        variant={tone === 'danger' ? 'destructive' : 'default'}
        isPending={pending}
        isDisabled={confirmDisabled}
        onPress={onConfirm}
      >
        {pending ? (
          <Spinner data-icon="inline-start" />
        ) : (
          ConfirmIcon && <ConfirmIcon data-icon="inline-start" />
        )}
        {confirmLabel}
      </Button>
    </>
  );
  const body = (
    <>
      {children}
      {hasError && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  );

  if (placement === 'here' && place)
    return (
      <>
        {open &&
          // In the body: `fixed` counts from the window there, not from a panel of glass.
          createPortal(
            <span ref={spot} aria-hidden className="fixed" style={place} />,
            document.body,
          )}
        <Popover
          isOpen={open}
          onOpenChange={modal.onOpenChange}
          triggerRef={spot}
          placement="bottom start"
          // In a menu's place: from its very corner, and there at once.
          {...(place.height === 0 && { offset: 0 })}
          className={cn(place.height === 0 && IN_ITS_PLACE, className)}
        >
          <Dialog role="alertdialog" className="flex min-h-0 flex-col gap-2.5 outline-hidden">
            <div className="flex min-h-0 flex-col gap-2.5 overflow-y-auto">
              <PopoverHeader>
                <PopoverTitle slot="title">{title}</PopoverTitle>
                {description && <PopoverDescription>{description}</PopoverDescription>}
              </PopoverHeader>
              {body}
            </div>
            <div className="flex flex-wrap justify-end gap-2">{footer}</div>
          </Dialog>
        </Popover>
      </>
    );

  return (
    <AlertDialog {...modal} className={className}>
      <AlertDialogHeader>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
      </AlertDialogHeader>
      {body}
      <AlertDialogFooter className="flex-wrap">{footer}</AlertDialogFooter>
    </AlertDialog>
  );
}
