/**
 * For what stands above a page's own column (`data-page-aside`: the calendar's, „KI zur Mail“) –
 * the page's head, its tool row, the open mail's head: while a panel (`data-cloud-panel`, shadcn's
 * sheet width and its 8px from the edge) lies over that column, the page itself keeps its width (`CloudLayout`),
 * so these give way to it themselves, as far as the whole page does elsewhere.
 */
export const GIVE_WAY_TO_PANEL =
  'md:[body:has([data-cloud-panel]):has([data-page-aside])_&]:mr-98';

/**
 * The page's column itself (`CloudLayout`): beside a panel (`data-cloud-panel`, shadcn's sheet width and
 * its 8px from the edge) it makes room for it – unless a page's own column lies under the panel
 * (`data-page-aside`, `GIVE_WAY_TO_PANEL` then).
 */
export const PAGE_GIVES_WAY =
  'md:[body:has([data-cloud-panel]):not(:has([data-page-aside]))_&]:mr-98';
