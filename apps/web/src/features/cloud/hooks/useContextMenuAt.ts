import { useRowMenu } from '@/hooks/use-row-menu';

/**
 * A row's or card's actions at the pointer: a right click (with Shift the browser's own menu), the
 * menu key, or held on touch, which does not open the row (`useRowMenu`). Spread `menuProps` on it
 * where it has actions.
 */
export function useContextMenuAt() {
  const { at, close, captureProps } = useRowMenu();
  return { contextAt: at, onContextClose: close, menuProps: captureProps };
}
