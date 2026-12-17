import { useId, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';

/**
 * A menu button's state and the props for its trigger (`ref`, `expanded`, `aria-haspopup`, click
 * and ↓): Enter/Space/↓ open it with the first item focused, a click with the menu itself (so ↑/↓
 * still work). For a trigger of one's own – `Menu` brings its "…" or text button.
 */
export function useMenuButton() {
  const [open, setOpen] = useState(false);
  // Only a keyboard-opened menu puts focus on its first item; a click shouldn't pre-select one.
  const [byKeyboard, setByKeyboard] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const show = (keyboard = false) => {
    // Safari doesn't focus a clicked button: it is where the focus goes back to.
    triggerRef.current?.focus();
    setByKeyboard(keyboard);
    setOpen(true);
  };
  const close = () => setOpen(false);
  const triggerProps = {
    ref: triggerRef,
    // aria-expanded and the open look; a menu button is never `aria-pressed`.
    expanded: open,
    'aria-haspopup': 'menu' as const,
    'aria-controls': open ? menuId : undefined,
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      // `detail` is 0 for Enter/Space, the click count for a pointer.
      if (open) close();
      else show(event.detail === 0);
    },
    // On the key, not its click: React Aria takes a click without pointer for a screen reader's
    // and would leave the first item unfocused.
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (!['ArrowDown', 'Enter', ' '].includes(event.key) || open) return;
      event.preventDefault();
      show(true);
    },
  };
  return { open, show, close, triggerRef, triggerProps, menuId, focusFirst: byKeyboard };
}
