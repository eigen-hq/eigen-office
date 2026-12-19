import { createContext, useContext } from 'react';

/**
 * The end of a page's path row (`CloudPage`): where the page's search (`ViewSearch`) stands, right
 * of the breadcrumbs. `null`: the page has no such row – the search stays where it is written.
 */
const PathEndContext = createContext<HTMLElement | null>(null);

export const PathEndProvider = PathEndContext.Provider;

export const usePathEnd = () => useContext(PathEndContext);
