import { useEffect, useId, useRef, type ReactNode } from 'react';
import { OVERLAY_ATTR, useOpenOverlay } from '@/lib/overlays';
import { IconButton } from './IconButton';
import {
  Dialog as ShadcnDialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './shadcn/dialog';
import { cn } from './shadcn/utils';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  className?: string;
  /**
   * `center` (default): the card in the middle. `panel`: the side panel's card at the right edge
   * (`SidePanel`'s place and size, a bottom sheet on phones), its footer pinned below a list that
   * scrolls – for questions that are confirmed („X löschen?“). It lies over the page and over a
   * panel open there: the page does not give way (no `data-cloud-panel`).
   */
  placement?: 'center' | 'panel';
  /** `alertdialog` for a question that must be answered (`ConfirmDialog`). */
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
 * UI kit "Modal" – shadcn's dialog (`ui/shadcn/dialog.tsx`) on React Aria's Modal: focus kept
 * inside and given back, the page scroll locked, the rest hidden from screen readers. Opening
 * focuses the first element with `data-autofocus` (a TextField with `autoFocus`).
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
  const panel = placement === 'panel';
  const descriptionId = useId();
  const box = useRef<HTMLDivElement | null>(null);
  useOpenOverlay(open, 'dialog');
  useEffect(() => {
    if (!open) return;
    // The field meant to take the keys, once the modal stands.
    const frame = requestAnimationFrame(() => {
      const field = box.current?.querySelector<HTMLElement>('[data-autofocus]');
      if (field && !field.contains(document.activeElement)) field.focus();
    });
    // Escape last: a popover, menu or field inside takes it first (`useDismiss` marks it taken,
    // React Aria's own stop it) – on the window, after the document's listeners.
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
  return (
    <ShadcnDialog
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      isKeyboardDismissDisabled
      shouldCloseOnInteractOutside={keepsOpen}
      showCloseButton={false}
      // shadcn's box, wide enough for our forms; `panel` the side card at the right edge (a bottom
      // sheet on phones), its footer pinned under a list that scrolls.
      className={cn(
        panel
          ? cn(
              'top-auto bottom-0 left-0 max-h-[85dvh] w-full max-w-none translate-x-0 translate-y-0 gap-0 rounded-b-none p-0 sm:max-w-none',
              'md:top-3 md:right-3 md:bottom-3 md:left-auto md:max-h-none md:w-[400px] md:rounded-xl',
            )
          : 'max-h-[calc(100dvh-32px)] overflow-y-auto overscroll-contain sm:max-w-[480px]',
        className,
      )}
      modalProps={{ [OVERLAY_ATTR]: '', [MODAL_ATTR]: '' }}
      dialogProps={{ role, 'aria-describedby': description ? descriptionId : undefined }}
    >
      <div ref={box} className="contents">
        {panel ? (
          <div className="flex max-h-[85dvh] flex-col md:h-full md:max-h-none">
            <header className="flex shrink-0 items-center gap-3 border-b p-3 pl-4">
              <DialogTitle className="min-w-0 flex-1">{title}</DialogTitle>
              <IconButton icon="close" label="Schließen (Esc)" size="sm" onClick={onClose} />
            </header>
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-4">
              {description && (
                <DialogDescription id={descriptionId}>{description}</DialogDescription>
              )}
              {children}
            </div>
            {footer && (
              <DialogFooter className="mx-0 mb-0 shrink-0 flex-wrap rounded-none">
                {footer}
              </DialogFooter>
            )}
          </div>
        ) : (
          <>
            <DialogHeader className="flex-row items-start justify-between gap-4">
              <div className="flex flex-col gap-2">
                <DialogTitle>{title}</DialogTitle>
                {description && (
                  <DialogDescription id={descriptionId}>{description}</DialogDescription>
                )}
              </div>
              <IconButton
                icon="close"
                label="Schließen"
                size="sm"
                onClick={onClose}
                className="-mt-2 -mr-2"
              />
            </DialogHeader>
            {children}
            {footer && <DialogFooter className="flex-wrap">{footer}</DialogFooter>}
          </>
        )}
      </div>
    </ShadcnDialog>
  );
}
