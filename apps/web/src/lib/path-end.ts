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
