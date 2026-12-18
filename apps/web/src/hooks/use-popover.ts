import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  type RefObject,
} from 'react';
import type { PopoverControl } from '@/components/ui/popover';

export interface UsePopoverOptions {
  /** `aria-haspopup` of the trigger; omitted by default (a plain disclosure). */
  hasPopup?: 'menu' | 'dialog' | 'listbox' | true;
  /** Called with the open state after every change (and once on mount). */
  onOpenChange?: (open: boolean) => void;
}

export interface UsePopover {
  open: boolean;
  close: () => void;
  /** Around the trigger: the panel opens at it (else at the trigger), a press in it doesn't close. */
  wrapperRef: RefObject<HTMLDivElement | null>;
  triggerRef: RefObject<HTMLButtonElement | null>;
  panelRef: RefObject<HTMLElement | null>;
  panelId: string;
  /** Spread onto the trigger `Button`: ref, aria-expanded/-controls/-haspopup, onPress. */
  triggerProps: {
    ref: RefObject<HTMLButtonElement | null>;
    'aria-expanded': boolean;
    'aria-controls': string | undefined;
    'aria-haspopup'?: 'menu' | 'dialog' | 'listbox' | true;
    onPress: () => void;
  };
  /** For `PopoverScope` (a panel standing in place, `PopoverInline`). */
  popover: PopoverControl;
  /** Spread onto shadcn's `Popover`: its id, ref, anchor, open state and what counts as inside. */
  popoverProps: {
    id: string;
    ref: RefObject<HTMLElement | null>;
    triggerRef: RefObject<HTMLElement | null>;
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    shouldCloseOnInteractOutside: (element: Element) => boolean;
  };
}

/**
 * Trigger + popover wiring (header popovers, the open-comments list, colour pickers): open state,
 * ids for aria-controls, and what the panel needs (`popoverProps` for shadcn's `Popover` at the
 * trigger, `popover` for `PopoverScope` in place) – React Aria then closes it on Escape or a press
 * outside (not on the trigger, which toggles), takes the focus in, round and back to the trigger.
 *
 * Destructure the result (`const { open, triggerProps, … } = usePopover()`): the React
 * compiler lint treats a whole object that holds refs as a ref and rejects reading it in render.
 */
export function usePopover({ hasPopup, onOpenChange }: UsePopoverOptions = {}): UsePopover {
  const [open, setOpen] = useState(false);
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
  };
  return {
    open,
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
      onPress: toggle,
    },
    popover,
    popoverProps: {
      id: panelId,
      ref: panelRef,
      triggerRef: anchorRef,
      isOpen: open,
      onOpenChange: (next) => {
        if (!next) close();
      },
      shouldCloseOnInteractOutside: (element) =>
        ![wrapperRef, triggerRef].some((ref) => ref.current?.contains(element)),
    },
  };
}
