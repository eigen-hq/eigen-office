import { useEffect, type RefObject } from 'react';
import { isTypingTarget } from './dom';
import { typesCharacter } from './keyboard';
import { overlayOpen } from '@/lib/overlays';

/**
 * While `active`, a character typed with the focus on no field (a chat just picked in the side
 * bar, the page itself) writes into `fieldRef`: focused, the caret at its end, the key goes on in
 * there. Not Space (it presses what is focused), not ⌘ keys, not over a dialog or menu, not from
 * another side panel, not while the field waits (`readOnly`, a rich one not editable). The chat
 * composers' – the chats', an agent's – and the field over the to-dos.
 */
export function useTypeInto(
  fieldRef: RefObject<HTMLTextAreaElement | HTMLElement | null>,
  active: boolean,
) {
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || isTypingTarget(event.target)) return;
      if (!typesCharacter(event) || event.key === ' ') return;
      if (overlayOpen()) return;
      const field = fieldRef.current;
      // Hidden (under a bar of picks): nothing to type into.
      if (!field || field.getClientRects().length === 0) return;
      // Keys on another panel's buttons (a to-do's beside the list) stay there.
      const panel =
        event.target instanceof Element &&
        event.target.closest('[data-side-panel], [role="dialog"]');
      if (panel && !panel.contains(field)) return;
      if (field instanceof HTMLTextAreaElement) {
        if (field.readOnly || field.disabled) return;
        field.focus({ preventScroll: true });
        field.setSelectionRange(field.value.length, field.value.length);
        return;
      }
      // A rich field (`RichField`): the caret at the end of its words.
      if (!field.isContentEditable) return;
      field.focus({ preventScroll: true });
      const end = document.createRange();
      end.selectNodeContents(field);
      end.collapse(false);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(end);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, fieldRef]);
}
