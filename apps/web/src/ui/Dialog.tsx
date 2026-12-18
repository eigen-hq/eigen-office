import { useEffect, useId, useRef, type ReactNode } from 'react';
import { OVERLAY_ATTR, useOpenOverlay } from '@/lib/overlays';
import { useIsNarrow } from '@/hooks/use-media-query';
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Dialog as ShadcnDialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/icon';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  className?: string;
  /**
   * `center` (default): the card in the middle. `panel`: shadcn's sheet at the right edge (a
   * bottom sheet on phones), its footer below a list that scrolls – for questions that are
   * confirmed („X löschen?“). It lies over the page and over a panel open there: the page does not
   * give way (no `data-cloud-panel`).
   */
  placement?: 'center' | 'panel';
  /** `alertdialog` for a question that must be answered (`ConfirmDialog`): shadcn's alert dialog. */
  role?: 'dialog' | 'alertdialog';
}

/** Marks the open modal: what floats from inside it (`FloatingPanel`) renders into it. */
export const MODAL_ATTR = 'data-modal';

/**
 * What sits over the page but is not of the page, so pressing it does not close the dialog: the
 * toasts (their „Rückgängig“), a panel floating from inside the dialog.
 */
const keepsOpen = (element: Element) =>
  !element.closest('[data-react-aria-top-layer], [data-floating-menu], [data-popover-panel]');

/**
 * What every kind of modal box does once open: focus the first element with `data-autofocus`
 * (a TextField with `autoFocus`), and close on Escape – last, after a popover, menu or field
 * inside took it (React Aria's own overlays stop it).
 */
function useModalBox(open: boolean, onClose: () => void) {
  const box = useRef<HTMLDivElement | null>(null);
  useOpenOverlay(open, 'dialog');
  useEffect(() => {
    if (!open) return;
    // The field meant to take the keys, once the modal stands.
    const frame = requestAnimationFrame(() => {
      const field = box.current?.querySelector<HTMLElement>('[data-autofocus]');
      if (field && !field.contains(document.activeElement)) field.focus();
    });
    // On the window, after the document's listeners.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      // Only the dialog the focus is in – the top one of two (a question over a form).
      const modal = box.current?.closest(`[${MODAL_ATTR}]`);
      if (!modal || document.activeElement?.closest(`[${MODAL_ATTR}]`) !== modal) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);
  return box;
}

/**
 * UI kit "Modal" on React Aria's Modal (focus kept inside and given back, the page scroll locked,
 * the rest hidden from screen readers), in shadcn's look: `dialog` in the middle, `alert-dialog`
 * for a question (`role="alertdialog"`), `sheet` for `placement="panel"`.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  className,
  placement = 'center',
  role = 'dialog',
}: DialogProps) {
  const descriptionId = useId();
  const box = useModalBox(open, onClose);
  const narrow = useIsNarrow();
  const modal = {
    isOpen: open,
    onOpenChange: (next: boolean) => {
      if (!next) onClose();
    },
    // Escape is `useModalBox`'s; a press beside the box closes it (also the alert dialog's).
    isDismissable: true,
    isKeyboardDismissDisabled: true,
    shouldCloseOnInteractOutside: keepsOpen,
    modalProps: { [OVERLAY_ATTR]: '', [MODAL_ATTR]: '' },
  };
  const describedBy = description ? descriptionId : undefined;

  if (placement === 'panel')
    return (
      <Sheet
        {...modal}
        side={narrow ? 'bottom' : 'right'}
        dialogProps={{ role, 'aria-describedby': describedBy }}
        className={cn('gap-0 data-[side=bottom]:max-h-[85dvh]', className)}
      >
        <div ref={box} className="contents">
          <SheetHeader className="shrink-0 pr-12">
            <SheetTitle>{title}</SheetTitle>
            {description && <SheetDescription id={descriptionId}>{description}</SheetDescription>}
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4">
            {children}
          </div>
          {footer && <SheetFooter className="shrink-0">{footer}</SheetFooter>}
        </div>
      </Sheet>
    );

  if (role === 'alertdialog')
    return (
      <AlertDialog
        {...modal}
        dialogProps={{ 'aria-describedby': describedBy }}
        className={cn('max-h-[calc(100dvh-32px)] overflow-y-auto overscroll-contain', className)}
      >
        <div ref={box} className="contents">
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            {description && (
              <AlertDialogDescription id={descriptionId}>{description}</AlertDialogDescription>
            )}
          </AlertDialogHeader>
          {children}
          {footer && <AlertDialogFooter className="flex-wrap">{footer}</AlertDialogFooter>}
        </div>
      </AlertDialog>
    );

  return (
    <ShadcnDialog
      {...modal}
      showCloseButton={false}
      // shadcn's box, wide enough for our forms.
      className={cn(
        'max-h-[calc(100dvh-32px)] overflow-y-auto overscroll-contain sm:max-w-[480px]',
        className,
      )}
      dialogProps={{ role, 'aria-describedby': describedBy }}
    >
      <div ref={box} className="contents">
        <DialogHeader className="flex-row items-start justify-between gap-4">
          <div className="flex flex-col gap-2">
            <DialogTitle>{title}</DialogTitle>
            {description && <DialogDescription id={descriptionId}>{description}</DialogDescription>}
          </div>
          <Button
            aria-label="Schließen"
            size="icon"
            onPress={onClose}
            variant="ghost"
            title="Schließen"
            className="-mt-2 -mr-2"
          >
            <Icon name="close" />
          </Button>
        </DialogHeader>
        {children}
        {footer && <DialogFooter className="flex-wrap">{footer}</DialogFooter>}
      </div>
    </ShadcnDialog>
  );
}
