import { useEffect, useEffectEvent, useId, type RefObject } from 'react';

/** A ref whose element counts as "inside"; `null`/`undefined` entries are skipped. */
export type DismissRef = RefObject<HTMLElement | null> | null | undefined;

/**
 * What is open and closes on Escape, in the order opened: one opened later inside another (a menu
 * in a side bar's foot) takes Escape alone – the outer stays, its trigger gets the focus back.
 */
const escapeStack: { id: string; inside: () => HTMLElement[] }[] = [];

const elementsOf = (refs: readonly DismissRef[]) =>
  refs.flatMap((ref) => (ref?.current ? [ref.current] : []));

/**
 * Closes a floating element (menu, popover) on Escape or a pointer press outside of `refs`.
 * Escape also hands focus back to `returnFocusTo`, so keyboard users don't get lost.
 *
 * Pass every element that counts as inside – the wrapper with the trigger and, for a panel
 * portalled out of it, the panel itself. Optional refs may be `null`/`undefined`. `escape: false`
 * leaves Escape to the element itself (a field that empties first, then lets go).
 */
export function useDismiss({
  open,
  onDismiss,
  refs,
  returnFocusTo,
  escape = true,
}: {
  open: boolean;
  onDismiss: () => void;
  refs: readonly DismissRef[];
  returnFocusTo?: RefObject<HTMLElement | null>;
  escape?: boolean;
}) {
  const id = useId();
  // The refs as they are when asked – the stack reads them from other popovers' handlers.
  const refsNow = useEffectEvent(() => refs);
  const handlePointerDown = useEffectEvent((event: PointerEvent) => {
    const target = event.target as Node;
    if (refs.some((ref) => ref?.current?.contains(target))) return;
    // A menu opened from inside (portalled out to the body) is still inside: its pick must land.
    if (target instanceof Element && target.closest('[data-floating-menu]')) return;
    onDismiss();
  });

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    const mine = elementsOf(refs);
    const at = escapeStack.findIndex((entry) => entry.id === id);
    const nested = escapeStack
      .slice(at + 1)
      .some((entry) => entry.inside().some((el) => mine.some((own) => own.contains(el))));
    if (nested) return;
    event.preventDefault();
    onDismiss();
    returnFocusTo?.current?.focus();
  });

  useEffect(() => {
    if (!open) return;
    document.addEventListener('pointerdown', handlePointerDown);
    if (escape) {
      escapeStack.push({ id, inside: () => elementsOf(refsNow()) });
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      const at = escapeStack.findIndex((entry) => entry.id === id);
      if (at >= 0) escapeStack.splice(at, 1);
    };
  }, [open, escape, id]);
}
