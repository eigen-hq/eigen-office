import { createContext } from 'react';

/*
 * A tablet held across (an iPad in landscape) has room for the page or for the side bar, not
 * both: the bar folds as a page opens, or as the tablet is turned across with a page open, and
 * comes back on the way out. Unfolded by hand it stays open for the rest of the session – on every
 * page after – till it is folded by hand again.
 */

/** Whether a page may still fold the bar this session (`CloudLayout`'s fold button sets it). */
export const foldedByPage = { allowed: true };

/** Folds the bar beside the page for the page at this path (`CloudLayout`); absent: no bar there. */
export const FoldForPage = createContext<((path: string) => void) | null>(null);
