import { createContext, useContext, useLayoutEffect, useMemo } from 'react';
import { useMediaQuery } from '@/hooks/use-media-query';

/**
 * The end of a page's path row (`CloudPage`): where the page's search (`ViewSearch`) stands, right
 * of the breadcrumbs – and of a side panel's head (`MenuPanel`), left of what closes it. `null`: there
 * is no such row – the search stays where it is written.
 */
const PathEndContext = createContext<HTMLElement | null>(null);

/** A phone: there the page's other tools stand in that row too (`PageTools`). As `max-sm:`. */
export const PHONE_QUERY = '(max-width: 639px)';

export const PathEndProvider = PathEndContext.Provider;

export const usePathEnd = () => useContext(PathEndContext);

/**
 * On a phone, a place of its own for the page's search, always open: floating over the bar at the
 * lower edge (`CloudPage` › `searchRow`: every place with a search but Aufgaben; the user, 2026-12-24 and 27). `null`:
 * none – it stands in the path's row.
 */
const SearchRowContext = createContext<HTMLElement | null>(null);

export const SearchRowProvider = SearchRowContext.Provider;

export const useSearchRow = () => useContext(SearchRowContext);

/** That place itself, in the phone's bar (`PlacesBar`) – `CloudPage` hands it on to its page's search. */
const BarFieldContext = createContext<HTMLElement | null>(null);

export const BarFieldProvider = BarFieldContext.Provider;

export const useBarField = () => useContext(BarFieldContext);

/** The one that stays over the bar as that folds (`searchRow="over"`): the bar has the page's action alone. */
const BarOverContext = createContext<HTMLElement | null>(null);

export const BarOverProvider = BarOverContext.Provider;

export const useBarOver = () => useContext(BarOverContext);

/**
 * Beside the phone's folded bar (`PlacesBar`), at the right: the open page's actions in a bar of their
 * own (`BarActions`, `PageTools`; the user, 2026-12-24). While that bar is open they are not seen,
 * and not in the head either (the user, 2026-12-25).
 */
const BarActionsContext = createContext<HTMLElement | null>(null);

export const BarActionsProvider = BarActionsContext.Provider;

/**
 * On a phone, the right end of a page's tabs under its title (`TabsEnd`): the slot, `null` in it till
 * the head stands. `null`: no such tabs, or no phone.
 */
const TabsEndContext = createContext<{ slot: HTMLElement | null } | null>(null);

export const TabsEndProvider = TabsEndContext.Provider;

export const useTabsEnd = () => useContext(TabsEndContext);

/**
 * Where a page deeper than a place leads back to: the phone's folded bar is a button back there
 * (the user, 2026-12-25) – the only one (`PageBack`, `PageBackRow`).
 */
const BarBackContext = createContext<(to: string | null) => void>(() => {});

export const BarBackProvider = BarBackContext.Provider;

/** The page's `PageBack` says where it leads, while it stands. */
export function useBarBack(to: string) {
  const setBack = useContext(BarBackContext);
  useLayoutEffect(() => {
    setBack(to);
    return () => setBack(null);
  }, [setBack, to]);
}

/** Whether one stands in that bar: a button there is icon over word (`PageAction`). */
const InBarContext = createContext(false);

export const InBarProvider = InBarContext.Provider;

export const useInBar = () => useContext(InBarContext);

/**
 * Where a menu opened from that bar stands (for `DropdownMenu`, after its own placement): over the
 * whole bar, level with its right end and a gap off it, whichever button it is of – over the button
 * alone it stood askew and touched the bar (the user, 2026-12-25). `null`: not in the bar.
 */
export function useBarMenu() {
  const place = useContext(BarActionsContext);
  const inBar = useInBar();
  return useMemo(
    () =>
      inBar && place
        ? { triggerRef: { current: place }, placement: 'top end' as const, offset: 8 }
        : null,
    [inBar, place],
  );
}

/** `null`: no such place – no phone's bar, or the page's search stands there (`useSearchRow`). */
export function useBarActions() {
  const place = useContext(BarActionsContext);
  const search = useSearchRow();
  const phone = useMediaQuery(PHONE_QUERY);
  return phone && !search ? place : null;
}

/**
 * The same place on a page whose search stands in that bar: left of the search's circle, for what
 * is made there (`BarMake`; the user, 2026-12-25). `null` as above.
 */
export function useBarMake() {
  const place = useContext(BarActionsContext);
  const search = useSearchRow();
  const phone = useMediaQuery(PHONE_QUERY);
  return phone && search ? place : null;
}
