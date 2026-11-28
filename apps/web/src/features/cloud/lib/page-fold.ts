import { createContext } from 'react';

/*
 * A tablet held across (an iPad in landscape) has room for the page or for the side bar, not
 * both: the bar folds once as a page opens and comes back on the way out. Unfolded by hand it
 * stays open – the bar is not taken from anyone twice.
 */

/** Folds the bar beside the page for the page at this path (`CloudLayout`); absent: no bar there. */
export const FoldForPage = createContext<((path: string) => void) | null>(null);
