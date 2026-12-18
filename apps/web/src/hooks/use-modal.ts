import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { OverlayTriggerStateContext } from 'react-aria-components';
import { OVERLAY_ATTR, useOpenOverlay } from '@/lib/overlays';

/** Marks an open modal box: what floats from inside it renders into it, Tab stays in it. */
export const MODAL_ATTR = 'data-modal';

/**
 * What sits over the page but is not of the page, so pressing it does not close a modal or
 * popover: the toasts (their „Rückgängig“), a menu or panel floating from inside it.
 */
export const keepsOpen = (element: Element) =>
  !element.closest('[data-react-aria-top-layer], [data-floating-menu], [data-popover-panel]');

export interface UseModalOptions {
  isOpen?: boolean | undefined;
  onOpenChange?: ((isOpen: boolean) => void) | undefined;
  /** `true` (default): Escape is ours – see `useModal`; `false`: React Aria's own. */
  isKeyboardDismissDisabled?: boolean | undefined;
  /** The name it counts as open under (`overlayOpen`'s `except`: ⌘K over its own panel). */
  overlayName?: string | undefined;
  /** Further presses outside that keep it open (beside toasts and menus). */
  shouldCloseOnInteractOutside?: ((element: Element) => boolean) | undefined;
}

/** The description's id, handed from a modal's root to its `…Description` (`aria-describedby`). */
export const ModalDescriptionContext = createContext<{
  id: string;
  setShown: (shown: boolean) => void;
} | null>(null);

/** In a `…Description`: its id, and the root learns that it is there. */
export function useModalDescriptionId(): string | undefined {
  const context = useContext(ModalDescriptionContext);
  const setShown = context?.setShown;
  useLayoutEffect(() => {
    if (!setShown) return;
    setShown(true);
    return () => setShown(false);
  }, [setShown]);
  return context?.id;
}

/**
 * What every modal root (shadcn's dialog, alert dialog, sheet) does once open: it counts as an
 * overlay over the page (`useOpenOverlay`), focuses the first element with `data-autofocus` (a
 * field with `autoFocus`), and closes on Escape – only the modal the focus is in (the top one of
 * two: a question over a form), and last, after a popover, menu or field inside took the key
 * (React Aria's own overlays stop it). A press beside it closes it, not on a toast or a menu.
 * Open state from the props or from a `DialogTrigger` around it.
 */
export function useModal({
  isOpen,
  onOpenChange,
  isKeyboardDismissDisabled = true,
  overlayName,
  shouldCloseOnInteractOutside,
}: UseModalOptions) {
  const triggerState = useContext(OverlayTriggerStateContext);
  const open = isOpen ?? triggerState?.isOpen ?? false;
  const close = useEffectEvent(() => {
    if (onOpenChange) onOpenChange(false);
    else triggerState?.close();
  });
  const box = useRef<HTMLDivElement | null>(null);
  const descriptionId = useId();
  const [described, setDescribed] = useState(false);
  useOpenOverlay(open, 'dialog', overlayName);
  const ownEscape = isKeyboardDismissDisabled;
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
      const modal = box.current?.closest(`[${MODAL_ATTR}]`);
      if (!modal || document.activeElement?.closest(`[${MODAL_ATTR}]`) !== modal) return;
      event.preventDefault();
      close();
    };
    if (ownEscape) window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, ownEscape]);
  return {
    /** Onto the `ModalOverlay`. */
    overlayProps: {
      isKeyboardDismissDisabled,
      shouldCloseOnInteractOutside: (element: Element) =>
        keepsOpen(element) && (shouldCloseOnInteractOutside?.(element) ?? true),
    },
    /** Onto the `Modal` box. */
    boxProps: { ref: box, [OVERLAY_ATTR]: '', [MODAL_ATTR]: '' },
    /** Onto the `Dialog` inside: its description, once one is there. */
    describedBy: described ? descriptionId : undefined,
    /** Around the content, for its `…Description`. */
    description: { id: descriptionId, setShown: setDescribed },
  };
}
