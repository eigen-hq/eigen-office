import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  type RefObject,
} from 'react';
import type { PopoverControl } from '../Popover';

export interface UsePopoverOptions {
  /** Closing hands the focus back to the trigger (default). */
  returnFocus?: boolean;
  /** Tab goes round in the panel once the focus is in it (default). */
  loopFocus?: boolean;
  /** The focus goes into the panel as it opens (default); off: it stays where it is (a field). */
  autoFocus?: boolean;
  /** `aria-haspopup` of the trigger; omitted by default (a plain disclosure). */
  hasPopup?: 'menu' | 'dialog' | 'listbox' | true;
  /** Called with the open state after every change (and once on mount). */
  onOpenChange?: (open: boolean) => void;
  initialOpen?: boolean;
}

export interface UsePopover {
  open: boolean;
  setOpen: (open: boolean | ((open: boolean) => boolean)) => void;
  toggle: () => void;
  close: () => void;
  /** Around the trigger: the panel opens at it (else at the trigger), a press in it doesn't close. */
  wrapperRef: RefObject<HTMLDivElement | null>;
  triggerRef: RefObject<HTMLButtonElement | null>;
  panelRef: RefObject<HTMLElement | null>;
  panelId: string;
  /** Spread onto the trigger `<button>`: ref, aria-expanded/-controls/-haspopup, onClick. */
  triggerProps: {
    ref: RefObject<HTMLButtonElement | null>;
    'aria-expanded': boolean;
    'aria-controls': string | undefined;
    'aria-haspopup'?: 'menu' | 'dialog' | 'listbox' | true;
    onClick: () => void;
  };
  /** For `PopoverScope` (a panel of one's own) or `PopoverPanel`'s `popover`. */
  popover: PopoverControl;
  /** Spread onto `PopoverPanel`: its id, ref and `popover`. */
  popoverProps: { id: string; ref: RefObject<HTMLElement | null>; popover: PopoverControl };
}

/**
 * Trigger + popover wiring (header popovers, the open-comments list, colour pickers): open state,
 * ids for aria-controls, and what the panel needs (`popoverProps` for `PopoverPanel`, `popover`
 * for `PopoverScope`) – React Aria then closes it on Escape or a press outside, takes the focus
 * in, round and back to the trigger.
 *
 * Destructure the result (`const { open, triggerProps, … } = usePopover()`): the React
 * compiler lint treats a whole object that holds refs as a ref and rejects reading it in render.
 */
export function usePopover({
  returnFocus = true,
  loopFocus = true,
  autoFocus = true,
  hasPopup,
  onOpenChange,
  initialOpen = false,
}: UsePopoverOptions = {}): UsePopover {
  const [open, setOpen] = useState(initialOpen);
  const panelId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  // What the panel opens at: the wrapper (with what stands before the trigger), else the trigger.
  const [anchorRef] = useState<RefObject<HTMLElement | null>>(() => ({
    get current() {
      return wrapperRef.current ?? triggerRef.current;
    },
  }));
  const close = useCallback(() => setOpen(false), []);
  const toggle = useCallback(() => setOpen((value) => !value), []);

  // An effect event: an inline `onOpenChange` doesn't re-fire on every render.
  const reportOpen = useEffectEvent((value: boolean) => onOpenChange?.(value));
  useEffect(() => reportOpen(open), [open]);

  const popover: PopoverControl = {
    isOpen: open,
    onClose: close,
    anchorRef,
    insideRefs: [wrapperRef, triggerRef],
    returnFocus,
    containFocus: loopFocus,
    autoFocus,
  };
  return {
    open,
    setOpen,
    toggle,
    close,
    wrapperRef,
    triggerRef,
    panelRef,
    panelId,
    triggerProps: {
      ref: triggerRef,
      'aria-expanded': open,
      'aria-controls': open ? panelId : undefined,
      ...(hasPopup !== undefined && { 'aria-haspopup': hasPopup }),
      onClick: toggle,
    },
    popover,
    popoverProps: { id: panelId, ref: panelRef, popover },
  };
}
