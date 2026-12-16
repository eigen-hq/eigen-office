import {
  createContext,
  use,
  useLayoutEffect,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { cn, IconButton } from '@/ui';

/*
 * What Cloud's and Sender's side bars are made of, so both look and fold alike: the rows, the
 * marks in them, the button that folds the bar to its icons, the line between its parts and
 * where its handles stand.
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
export const sideBarFoldedRow = 'bar:w-[38px] bar:justify-center bar:px-0';
/**
 * The bar itself: its width, open and folded – folding and unfolding glides, the page slides along
 * at its new width (`side-bar-folded`, index.css).
 */
export const sideBarNav = (folded: boolean) =>
  cn(
    'relative flex w-57 shrink-0 flex-col gap-0.5',
    'bar:transition-[width] bar:duration-300 bar:ease-emphasized motion-reduce:transition-none',
    folded && 'side-bar-folded bar:w-[38px]',
  );

/**
 * A row's look: a place (36px high, as a page's fields and rows of choices) or – `h-8` added – an area or a chat. Unread, it
 * is bold.
 */
export const sideBarRow = ({ isActive }: { isActive: boolean }, unread = false) =>
  cn(
    // The focus ring inside the row, as a menu's item has it: the areas' list scrolls and
    // would cut one drawn around it.
    'flex h-9 shrink-0 items-center gap-2.5 rounded-control px-2.5 text-sm transition-colors focus-visible:-outline-offset-2',
    isActive
      ? 'bg-selected font-medium text-fg'
      : unread
        ? 'font-semibold text-fg hover:bg-hover'
        : 'text-fg-muted hover:bg-hover hover:text-fg',
  );

/**
 * The box a row's mark stands in – as large as an avatar, yet taking an icon's 18 px in the row
 * (3 px out on each side): its middle on the icons' line, open and folded, names on theirs.
 */
export const sideBarMarkClass = 'flex shrink-0 items-center justify-center -mx-[3px]';
export function SideBarMark({ children }: { children: ReactNode }) {
  return (
    <span className={sideBarMarkClass} style={{ width: SIDEBAR_MARK, height: SIDEBAR_MARK }}>
      {children}
    </span>
  );
}

/**
 * Folds the bar to its icons and back – in the row over its start button, beside the search
 * (`SideBarSearchRow`), on the rows' icons' axis open or folded (3px in: its 32px over the 38px of
 * a folded row). The icon tells the state: its left part filled while the bar is open; no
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
    <IconButton
      icon={folded ? 'sidePanel' : 'sidePanelOpen'}
      label={folded ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen'}
      size="sm"
      variant="subtle"
      aria-expanded={!folded}
      onClick={() => onFold(!folded)}
      className="h-9! w-[38px]! shrink-0 rounded-control! no-bar:hidden aria-expanded:bg-transparent aria-expanded:text-fg-subtle aria-expanded:hover:bg-hover aria-expanded:hover:text-fg"
    />
  );
}

/** The same line as the handles' (`BarHandle`), only not dragged. */
export function SideBarLine() {
  return (
    <div role="separator" className="mx-2 flex h-4 shrink-0 items-center">
      <div className="h-px w-full bg-hairline-strong" />
    </div>
  );
}

/** How many areas show by default; the chats below take the rest. */
export const SIDEBAR_AREAS_SHOWN = 8;
/** A row's height in the bar (`h-9`): the areas never drag smaller than one. */
export const SIDEBAR_ROW_HEIGHT = 36;

export interface SideBarSizes {
  /** The places' height; `null`: whole. */
  places: number | null;
  /** The areas' height; `null`: the first eight, `all`: every one. */
  areas: number | 'all' | null;
}

/** Where the side bar's handles stand – kept in this browser under `key`. */
export function useSideBarSizes(key: string) {
  const [sizes, setSizes] = useState<SideBarSizes>(() => {
    try {
      const kept = JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<SideBarSizes>;
      return {
        places: typeof kept.places === 'number' ? kept.places : null,
        areas:
          typeof kept.areas === 'number'
            ? Math.max(SIDEBAR_ROW_HEIGHT, kept.areas)
            : kept.areas === 'all'
              ? 'all'
              : null,
      };
    } catch {
      return { places: null, areas: null };
    }
  });
  const change = (part: Partial<SideBarSizes>) =>
    setSizes((before) => {
      const next = { ...before, ...part };
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Not kept, then: it still holds for now.
      }
      return next;
    });
  return [sizes, change] as const;
}

/**
 * The areas' room in the bar: `eight`, the height of their first eight rows (the default, the
 * chats below open downwards); `squeezed`, a short window has pressed them under a row – then the
 * line under them would stand right on the one above: one line, not two (its room stays, so the
 * areas don't grow back and forth).
 */
export function useAreasRoom(
  areasRef: RefObject<HTMLElement | null>,
  rows: number,
  folded: boolean,
) {
  const [eight, setEight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const children = areasRef.current?.children;
    const first = children?.[0] as HTMLElement | undefined;
    const last = children?.[Math.min(children.length, SIDEBAR_AREAS_SHOWN) - 1] as
      HTMLElement | undefined;
    setEight(first && last ? last.offsetTop + last.offsetHeight - first.offsetTop : null);
  }, [areasRef, rows, folded]);
  const [squeezed, setSqueezed] = useState(false);
  useLayoutEffect(() => {
    const element = areasRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setSqueezed(element.getBoundingClientRect().height < SIDEBAR_ROW_HEIGHT),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [areasRef]);
  return { eight, squeezed };
}

/** The areas' list's height: as dragged, the first eight, or – nothing under them – all. */
export function areasHeight(
  sizes: SideBarSizes,
  eight: number | null,
  chatsBelow: boolean,
): { height: number } | undefined {
  if (!chatsBelow || sizes.areas === 'all') return undefined;
  if (typeof sizes.areas === 'number') return { height: sizes.areas };
  return eight !== null ? { height: eight } : undefined;
}
