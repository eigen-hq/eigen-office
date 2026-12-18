import { createContext, use, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button, buttonVariants } from '@/components/ui/button';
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

/** A row's mark – an avatar, an area's colour – in its box: one size, open or folded. */
export const SIDEBAR_MARK = 24;
/** What a folded bar leaves out: names, counts, headings. */
export const sideBarHide = 'bar:hidden';
/** A row of a folded bar: its icon alone, in the middle. */
// Folded a row keeps its icon where it stood open (8px in: the middle of 32 for a 16px icon) –
// nothing centred, or the icon slid along as the row's width glided (the user, 2026-12-18); only
// its words go.
export const sideBarFoldedRow = 'bar:w-8 bar:pr-0';
/**
 * The bar itself: its width, open and folded – folding and unfolding glides, the page slides along
 * at its new width (`side-bar-folded`, index.css).
 */
export const sideBarNav = (folded: boolean) =>
  cn(
    'relative flex w-57 shrink-0 flex-col gap-1',
    // Folding and opening glides – kept (the user, 2026-12-16).
    'bar:motion-fold',
    folded && 'side-bar-folded bar:w-8',
  );

/**
 * The bar is rows of 36px, everything in it one row (the user, 2026-12-18: 32 as shadcn's, „lieber
 * eine kleinere Zeile“): the app, the fold button, each place, area and chat, a free row between
 * groups, the foot. What stands in a row is 32px high (as a page's fields, buttons and rows of choices), 4px between – no other gaps. A row
 * holds a heading (28px) or two small lines (13 and 11px).
 *
 * A row's look – a place, an area, a chat, „Aktuell“, the app: shadcn's button as it ships, every
 * row alike under the pointer, pressed and focused (the user, 2026-12-18: „ganz normale
 * buttons“) – `ghost`, picked `default` (on the ink: black, white in the dark – `on-ink`);
 * unread, bold.
 */
export const sideBarRow = ({ isActive }: { isActive: boolean }, unread = false) =>
  cn(
    buttonVariants({ variant: isActive ? 'default' : 'ghost' }),
    // The bar's width, its words after the icon; the icon 8px in (7 and the button's 1px
    // border). The focus ring inside: the bar's list scrolls and would cut one drawn around it.
    'h-8 w-full min-w-0 justify-start gap-2 px-[7px] ring-inset',
    isActive
      ? 'on-ink'
      : cn(
          unread ? 'font-semibold text-fg' : 'font-normal text-fg-muted',
          // An area open under it is `aria-expanded`: not the open menu's look ghost gives it.
          'aria-expanded:not-hover:bg-transparent',
          unread ? 'aria-expanded:not-hover:text-fg' : 'aria-expanded:not-hover:text-fg-muted',
        ),
  );

/**
 * The box a row's mark stands in – as large as an avatar, yet taking an icon's 18 px in the row
 * (3 px out on each side): its middle on the icons' line, open and folded, names on theirs.
 */
export const sideBarMarkClass = 'flex shrink-0 items-center justify-center -mx-[4px]';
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
      className="shrink-0 no-bar:hidden aria-expanded:not-hover:bg-transparent aria-expanded:not-hover:text-current"
    >
      <Icon name={folded ? 'sidePanel' : 'sidePanelOpen'} />
    </Button>
  );
}
