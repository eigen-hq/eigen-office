/*
 * The cards of an overview („Notizen“, „Agenten“), as the to-dos on their board: side by side as
 * many as fit, each four rows of the page's grid high – level with the side bar's rows.
 */

/** A card's least width and the room between two, in px (`CARD_GRID` says the same). */
export const CARD_MIN = 256;
export const CARD_GAP = 16;
export const CARD_GRID =
  'grid grid-cols-[repeat(auto-fill,minmax(min(256px,100%),1fr))] gap-x-4 gap-y-1';
/** Four rows of 32px and the 4px between them. */
export const CARD_HEIGHT = 'h-35';
/** shadcn's muted `Item` on that grid: a head, two rows of words, a foot; none of its own room. */
export const CARD_ITEM = 'h-full content-start gap-y-1 border-0 py-0 text-foreground';
