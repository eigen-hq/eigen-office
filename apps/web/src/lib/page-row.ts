/**
 * A row of a page's list – a mail, an agent, a file, a note, a to-do: one look everywhere (the
 * user, 2026-12-17). 32px as the side bar's rows, each level with one of them, 4px apart
 * (`pageRowsClass`, the bar's 36px rows: design-system.md, „the row grid“). Its parts in one line – its mark in `rowMarkClass` (24px wide, a 24px picture
 * or a 20px icon in its middle), 12px (`gap-3`) to the title, what else it says muted after it or
 * in columns on the right; its menu `compact` (28px). Add `flex` or `grid` and its gap. Its picked
 * look starts at the page's edge – never out towards the side bar; inside it the mark 4px from
 * that edge, as a mark in the side bar, the menu 4px from the other (`PAGE_ROW_INSET`).
 */
export const PAGE_ROW_INSET = 'pr-1 pl-1';
/**
 * Its buttons (tick, menu) a step past the row's own ground under the pointer and while open: the
 * ghost's `bg-muted` is the hovered row's, so it showed nothing there (the user, 2026-12-20).
 */
export const ROW_BUTTONS =
  '[&_[data-slot=button]]:hover:bg-foreground/8 [&_[data-slot=button]]:aria-expanded:bg-foreground/8';
/**
 * On a touch screen its icon buttons take a finger's 44px, unseen: as large as before, the room around
 * them theirs too – sideways less, two stand next to each other (the user, 2026-12-23).
 */
const ROW_TOUCH =
  'pointer-coarse:[&_[data-size^=icon]]:relative pointer-coarse:[&_[data-size^=icon]]:after:absolute pointer-coarse:[&_[data-size^=icon]]:after:-inset-x-1.5 pointer-coarse:[&_[data-size^=icon]]:after:-inset-y-2';
/**
 * How high a row is: 32px. A phone's and a tablet's a step higher (the user, 2026-12-23 and 24):
 * 40.5px there, whose rem is 18px, 45 with the room to the next – a finger's 44. What stands in rows
 * beside the lists (a page's head, a mail's lines) says `h-8 pointer-coarse:h-9`. Two heights in all,
 * a computer's and a finger's – none of a phone's or a tablet's own (the user, 2026-12-24).
 */
export const rowHeightClass = 'h-8 pointer-coarse:h-9';
/** At least a row high: what may take more lines. */
export const rowMinHeightClass = 'min-h-8 pointer-coarse:min-h-9';
/**
 * Two of the grid's rows and the room between: after `pageRowClass`.
 */
export const twoRowsClass = 'h-17 pointer-coarse:h-19';
/** At least two of them: what may take more lines. */
export const twoRowsMinHeightClass = 'min-h-17 pointer-coarse:min-h-19';
/** Three of them (a card on the to-dos' board). */
export const threeRowsClass = 'h-26 pointer-coarse:h-29';
/** The same rows for what counts them in px: a row, the room after it, both together. */
export function rowSizes() {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const row = rem * (window.matchMedia('(pointer: coarse)').matches ? 2.25 : 2);
  const gap = rem / 4;
  return { rem, row, gap, line: row + gap };
}
/** A row's „…“ on a phone: gone, holding the row opens the menu (`useRowMenu`). */
export const rowDotsClass = 'bar-over:hidden';
/**
 * Under the pointer: as the ghost button's, `hover:bg-muted` (whole in dark too) – one hover for
 * buttons and rows (the user, 2026-12-19). Reached by the keys it looks just the same – no ring,
 * „ganz aus“ (the user, 2026-12-19); a row lit (picked, open) keeps its look, those grounds are `!`
 * (`selection-classes`).
 */
export const pageRowClass = `group relative ${rowHeightClass} items-center rounded-md hover:bg-muted data-focus-visible:bg-muted data-focus-visible:ring-0 ${ROW_BUTTONS} ${ROW_TOUCH} ${PAGE_ROW_INSET}`;
/** Where a row's mark stands: 24px wide, 32 high, the mark in its middle. */
export const rowMarkClass = 'flex h-8 w-6 shrink-0 items-center justify-center';
/** A row without a mark (`plain` notes): its words where the head's are, 10px in. */
export const PLAIN_ROW_INSET = 'pr-1 pl-2.5';
/** The list around such rows. */
export const pageRowsClass = 'flex flex-col gap-1';
