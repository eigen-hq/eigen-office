/**
 * For what stands above a page's own column (`data-page-aside`: the calendar's, „KI zur Mail“) –
 * the page's head, its tool row, the open mail's head: while a panel (`data-cloud-panel`, 400 px
 * and its 12 from the edge) lies over that column, the page itself keeps its width (`CloudLayout`),
 * so these give way to it themselves, as far as the whole page does elsewhere.
 */
export const GIVE_WAY_TO_PANEL =
  'motion-give md:[body:has([data-cloud-panel]):has([data-page-aside])_&]:mr-[412px]';

/**
 * The page's column itself (`CloudLayout`, Sender's too): gives way to a panel as it slides in
 * – eased as the panel (300ms), so what stands on the page moves with it (the user, 2026-12-16).
 * What lies in it takes its new width at once (`PAGE_KEEPS_WIDTH`); both in `index.css`.
 */
export const PAGE_GIVES_WAY = 'page-gives-way';

/** A page's lists and tiles (`CloudPage`): their new width at once, one reflow, not one a frame. */
export const PAGE_KEEPS_WIDTH = 'page-keeps-width';
