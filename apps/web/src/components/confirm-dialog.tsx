import type { ReactNode } from 'react';
import { useIsNarrow } from '@/hooks/use-media-query';
import { type IconName, Icon } from '@/components/icon';
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';

export interface ConfirmDialogProps {
  /** Defaults to `true` for dialogs that are mounted only while they show. */
  open?: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  /** The action, e.g. "Endgültig löschen". */
  confirmLabel: string;
  confirmIcon?: IconName;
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
  /** Further buttons between "Abbrechen" and the confirm button. */
  extraActions?: ReactNode;
  cancelLabel?: string;
  /** Extra content between header and footer (a list, a select, a type-to-confirm field). */
  children?: ReactNode;
  className?: string;
  /**
   * Where it opens. Defaults to `panel` – shadcn's sheet at the right edge (a bottom sheet on
   * phones), its footer below a list that scrolls – for a question confirmed by a danger action
   * („X löschen?“, „verlassen?“, „abmelden?“), else `center`: shadcn's alert dialog (forms and
   * `primary` questions: rename, colour, save). Either lies over the page and a panel open there.
   */
  placement?: 'center' | 'panel';
}

/**
 * A question that must be answered (`role="alertdialog"`): title, description, what it needs,
 * and the standard footer – ghost „Abbrechen“ and a danger (or primary) action. A press beside it
 * closes it as „Abbrechen“ does.
 */
export function ConfirmDialog({
  open = true,
  onClose,
  title,
  description,
  confirmLabel,
  confirmIcon,
  tone = 'danger',
  onConfirm,
  form,
  pending = false,
  confirmDisabled = false,
  error,
  extraActions,
  cancelLabel = 'Abbrechen',
  children,
  className,
  placement = tone === 'danger' && form === undefined ? 'panel' : 'center',
}: ConfirmDialogProps) {
  const narrow = useIsNarrow();
  const hasError = error !== undefined && error !== null && error !== false && error !== '';
  const modal = {
    isOpen: open,
    onOpenChange: (next: boolean) => {
      if (!next) onClose();
    },
    isDismissable: true,
  };
  const footer = (
    <>
      <Button variant="ghost" onPress={onClose} size="lg">
        {cancelLabel}
      </Button>
      {extraActions}
      <Button
        {...(form !== undefined && { type: 'submit' as const, form })}
        variant={tone === 'danger' ? 'destructive' : 'default'}
        isPending={pending}
        isDisabled={confirmDisabled}
        onPress={onConfirm}
        size="lg"
      >
        {pending ? (
          <Spinner data-icon="inline-start" />
        ) : (
          confirmIcon && <Icon name={confirmIcon} data-icon="inline-start" />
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

  if (placement === 'panel')
    return (
      <Sheet
        {...modal}
        side={narrow ? 'bottom' : 'right'}
        dialogProps={{ role: 'alertdialog' }}
        className={cn('gap-0 data-[side=bottom]:max-h-[85dvh]', className)}
      >
        <SheetHeader className="shrink-0 pr-12">
          <SheetTitle>{title}</SheetTitle>
          {description && <SheetDescription>{description}</SheetDescription>}
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4">
          {body}
        </div>
        <SheetFooter className="shrink-0">{footer}</SheetFooter>
      </Sheet>
    );

  return (
    <AlertDialog
      {...modal}
      className={cn('max-h-[calc(100dvh-32px)] overflow-y-auto overscroll-contain', className)}
    >
      <AlertDialogHeader>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
      </AlertDialogHeader>
      {body}
      <AlertDialogFooter className="flex-wrap">{footer}</AlertDialogFooter>
    </AlertDialog>
  );
}
