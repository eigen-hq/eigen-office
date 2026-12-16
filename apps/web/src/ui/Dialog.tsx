import { useEffect, useId, useRef, type ReactNode } from 'react';
import { cn } from './cn';
import { useFocusLoop } from './hooks/useFocusLoop';
import { IconButton } from './IconButton';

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
}

/**
 * UI kit "Modal". Built on the native <dialog> element, so focus trapping,
 * Escape-to-close and the top layer come from the browser. Opening focuses the first element
 * with `data-autofocus` (a TextField with `autoFocus`), else the browser picks.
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
}: DialogProps) {
  const panel = placement === 'panel';
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  // Where the press started: a text selection dragged out of a field ends on the backdrop too.
  const pressedBackdrop = useRef(false);
  // Round in the dialog – the browser's own trap would Tab out into its address bar.
  useFocusLoop(ref, open);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return;
    // Most dialogs close by unmounting, where the browser never restores focus by itself.
    const returnFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!dialog.open) dialog.showModal();
    // The field meant to take the keys: React focuses `autoFocus` fields while committing, when
    // this dialog is still closed (display: none), so the browser would pick the close button.
    // Fields and panels that want the focus carry `data-autofocus` (the kit's TextField does
    // for `autoFocus`).
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => {
      if (dialog.open) dialog.close();
      if (returnFocus?.isConnected) returnFocus.focus();
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // Read out with the title: what happens, and what to type to confirm (focus lands in a field).
      aria-describedby={description ? descriptionId : undefined}
      onClose={(event) => {
        // The `close` event is queued: one left over from closing (e.g. StrictMode's effect
        // re-run, close + showModal) arrives while the dialog is open again – ignore it.
        if (!event.currentTarget.open) onClose();
      }}
      onPointerDown={(event) => {
        pressedBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        // Clicks on the backdrop land on the <dialog> element itself – but so does a press
        // inside (e.g. selecting text in a field) released over the backdrop: only a press that
        // also started on the backdrop closes.
        const fromBackdrop = pressedBackdrop.current;
        pressedBackdrop.current = false;
        if (event.target === event.currentTarget && fromBackdrop) onClose();
      }}
      className={cn(
        // `text-left`: the <dialog> inherits from where it sits in the DOM (e.g. a centred column).
        'p-0 text-left text-fg',
        panel
          ? cn(
              // `bg-transparent`: the glass lies on a `::before`, behind the element's own
              // background – the browser gives a <dialog> an opaque one (`Canvas`), which hid it.
              'glass-floating m-0 max-w-none overflow-hidden bg-transparent outline-none',
              'transition-transform duration-300 ease-emphasized',
              // The page stays as it is and visible: a faint scrim, no blur.
              'backdrop:bg-scrim/30',
              // Phone: bottom sheet.
              'inset-x-0 top-auto bottom-0 h-auto max-h-[85dvh] w-full rounded-t-panel starting:translate-y-full',
              // Tablet and up: the side panel's card at the right edge.
              'md:inset-y-3 md:right-3 md:left-auto md:max-h-none md:w-[400px] md:rounded-panel md:starting:translate-x-[calc(100%+12px)] md:starting:translate-y-0',
            )
          : cn(
              'glass-elevated m-auto w-[min(480px,calc(100vw-32px))] rounded-panel',
              'max-h-[calc(100dvh-32px)] overflow-y-auto overscroll-contain',
              'backdrop:bg-scrim backdrop:backdrop-blur-sm open:animate-pop-in',
            ),
        className,
      )}
    >
      {panel ? (
        <div className="flex max-h-[85dvh] flex-col md:h-full md:max-h-none">
          {/* As Cloud's details (`Preview`): head over a hairline, the content scrolls below. */}
          <header className="flex shrink-0 items-center gap-3 border-b border-hairline p-3 pl-4">
            <h2 id={titleId} className="min-w-0 flex-1 text-body font-semibold text-fg">
              {title}
            </h2>
            <IconButton icon="close" label="Schließen (Esc)" size="sm" onClick={onClose} />
          </header>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-4">
            {description && (
              <div id={descriptionId} className="text-body text-fg-subtle">
                {description}
              </div>
            )}
            {children}
          </div>
          {footer && (
            <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-hairline p-3">
              {footer}
            </footer>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-5 p-6">
          <header className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h2 id={titleId} className="text-lg font-semibold text-fg">
                {title}
              </h2>
              {description && (
                <div id={descriptionId} className="text-body text-fg-subtle">
                  {description}
                </div>
              )}
            </div>
            <IconButton
              icon="close"
              label="Schließen"
              size="sm"
              onClick={onClose}
              className="-mt-1 -mr-2"
            />
          </header>
          {children}
          {footer && (
            // Wraps on narrow screens instead of pushing "Abbrechen" off the start edge.
            <footer className="flex flex-wrap items-center justify-end gap-2">{footer}</footer>
          )}
        </div>
      )}
    </dialog>
  );
}
