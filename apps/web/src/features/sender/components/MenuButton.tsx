import { createContext, useContext } from 'react';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/icon';

export interface SenderMenu {
  open: boolean;
  toggle: () => void;
  /** What the panel shows – Sender's conversations, Cloud's places. */
  label?: string;
}

export const SenderMenuContext = createContext<SenderMenu | null>(null);

/**
 * Below the wide layout the side bar is a panel: its button stands at the start of the
 * page's head (a floating one would lie over the messages and the composer) – in Sender and
 * in Cloud alike.
 */
export function MenuButton() {
  const menu = useContext(SenderMenuContext);
  if (!menu) return null;
  return (
    <Button
      aria-label={menu.label ?? 'Unterhaltungen zeigen'}
      size="icon"
      aria-expanded={menu.open}
      onPress={menu.toggle}
      variant="ghost"
      title={menu.label ?? 'Unterhaltungen zeigen'}
      className="-ml-1.5 lg:hidden"
    >
      <Icon name="menu" />
    </Button>
  );
}
