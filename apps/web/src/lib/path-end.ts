import { createContext, useContext } from 'react';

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
 * lower edge (`CloudPage` › `searchRow`: Post, Team, Bereiche, Agenten; the user, 2026-12-24). `null`:
 * none – it stands in the path's row.
 */
const SearchRowContext = createContext<HTMLElement | null>(null);

export const SearchRowProvider = SearchRowContext.Provider;

export const useSearchRow = () => useContext(SearchRowContext);

/** That place itself, in the phone's bar (`PlacesBar`) – `CloudPage` hands it on to its page's search. */
const BarFieldContext = createContext<HTMLElement | null>(null);

export const BarFieldProvider = BarFieldContext.Provider;

export const useBarField = () => useContext(BarFieldContext);
