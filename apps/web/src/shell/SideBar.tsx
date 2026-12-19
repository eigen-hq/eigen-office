import { createContext, use, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { sidebarMenuButtonVariants } from '@/components/ui/sidebar';
import { Icon } from '@/components/icon';

/*
 * What Cloud's side bar is made of, so it looks and folds alike everywhere: the rows, the marks in
 * them, the button that folds the bar to its icons.
 */

/**
 * Folded in: the rows are their icons (the names their tooltips). Only where the bar stands
 * beside the page (`lg`) – as the panel that slides over it on narrow screens it keeps its names.
 */
export const SideBarFolded = createContext(false);
export const useSideBarFolded = () => use(SideBarFolded);

/**
 * A row's mark – an avatar, an area's colour – in its box: one size, open or folded, as large as
 * shadcn's sidebar icons (`[&_svg]:size-4`), so every row's mark and icon stand on one line.
 */
export const SIDEBAR_MARK = 16;
/** What a folded bar leaves out: names, counts, headings. */
export const sideBarHide = 'md:hidden';
/**
 * A row of a folded bar: its icon alone – shadcn's icon mode (`size-8`, its `p-2`), the icon where
 * it stood open, only its words go.
 */
export const sideBarFoldedRow = 'md:w-8';
/**
 * The bar itself: its width, open and folded – folding and unfolding glides, the page slides along
 * at its new width (`side-bar-folded`, index.css).
 */
export const sideBarNav = (folded: boolean) =>
  cn(
    'relative flex w-57 shrink-0 flex-col gap-1',
    // Folding and opening glides – kept (the user, 2026-12-16).
    'md:motion-fold',
    folded && 'side-bar-folded md:w-8',
  );

/**
 * The bar is rows of shadcn's sidebar (`components/ui/sidebar`): each row its menu button as it
 * ships – 32px (`h-8`), `p-2`, its icon or mark 16px, 4px between rows – the app, each place, area
 * and chat, the foot. Picked: shadcn's active row (`data-active`'s look); unread, bold. No numbers
 * of our own over it (the user, 2026-12-18: „keine eigenen Zahlen drüber“).
 */
export const sideBarRow = ({ isActive }: { isActive: boolean }, unread = false) =>
  cn(
    sidebarMenuButtonVariants(),
    // The focus ring inside: the bar's list scrolls and would cut one drawn around it.
    'ring-inset',
    isActive
      ? 'bg-accent font-medium text-accent-foreground'
      : unread
        ? 'font-semibold text-foreground'
        : 'text-muted-foreground',
  );

/** The box a row's mark stands in: as large as an icon (`SIDEBAR_MARK`). */
export const sideBarMarkClass = 'flex shrink-0 items-center justify-center';
export function SideBarMark({ children }: { children: ReactNode }) {
  return (
    <span className={sideBarMarkClass} style={{ width: SIDEBAR_MARK, height: SIDEBAR_MARK }}>
      {children}
    </span>
  );
}

/**
 * Folds the bar to its icons and back – in the row over its start button, beside the search
 * (`SideBarSearchRow`), on the rows' icons' axis open or folded (32px square, as a folded row).
 * The icon tells the state: its left part filled while the bar is open; no
 * background.
 */
export function SideBarFoldButton({
  folded,
  onFold,
}: {
  folded: boolean;
  onFold: (folded: boolean) => void;
}) {
  return (
    <Button
      aria-label={folded ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen'}
      size="icon"
      variant="ghost"
      aria-expanded={!folded}
      onPress={() => onFold(!folded)}
      title={folded ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen'}
      // `aria-expanded` is the bar's, open as it rests – not a menu shown: no open look (ghost's
      // `aria-expanded:bg-muted` would back it always); ghost's hover stays.
      className="shrink-0 max-md:hidden aria-expanded:not-hover:bg-transparent aria-expanded:not-hover:text-current"
    >
      <Icon name={folded ? 'sidePanel' : 'sidePanelOpen'} />
    </Button>
  );
}
