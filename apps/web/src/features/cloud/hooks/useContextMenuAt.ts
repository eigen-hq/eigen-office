import { useRowMenu, type RowMenuOptions } from '@/hooks/use-row-menu';

/**
 * A row's or card's actions at the pointer: a right click (with Shift the browser's own menu), the
 * menu key, or held on touch, which does not open the row (`useRowMenu`). Spread `menuProps` on it
 * where it has actions. `instead`: on one of several picked, their shared menu.
 */
export function useContextMenuAt(options?: Pick<RowMenuOptions, 'instead'>) {
  const { at, close, captureProps } = useRowMenu(options);
  return { contextAt: at, onContextClose: close, menuProps: captureProps };
}
