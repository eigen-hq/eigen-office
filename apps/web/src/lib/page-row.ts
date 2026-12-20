/**
 * A row of a page's list – a mail, an agent, a file, a note, a to-do: one look everywhere (the
 * user, 2026-12-17). 32px as the side bar's rows, each level with one of them, 4px apart
 * (`pageRowsClass`, the bar's 36px rows: design-system.md, „Rows and edges“). Its parts in one line – its mark in `rowMarkClass` (24px wide, a 24px picture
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
const ROW_BUTTONS =
  '[&_[data-slot=button]]:hover:bg-foreground/8 [&_[data-slot=button]]:aria-expanded:bg-foreground/8';
/**
 * Under the pointer: as the ghost button's, `hover:bg-muted` (whole in dark too) – one hover for
 * buttons and rows (the user, 2026-12-19). Reached by the keys it looks just the same – no ring,
 * „ganz aus“ (the user, 2026-12-19); a row lit (picked, open) keeps its look, those grounds are `!`
 * (`selection-classes`).
 */
export const pageRowClass = `group relative h-8 items-center rounded-md hover:bg-muted data-focus-visible:bg-muted data-focus-visible:ring-0 ${ROW_BUTTONS} ${PAGE_ROW_INSET}`;
/** Where a row's mark stands: 24px wide, the row's 32 high, the mark in its middle. */
export const rowMarkClass = 'flex h-8 w-6 shrink-0 items-center justify-center';
/** A row without a mark (`plain` notes): its words where the head's are, 10px in. */
export const PLAIN_ROW_INSET = 'pr-1 pl-2.5';
/** The list around such rows. */
export const pageRowsClass = 'flex flex-col gap-1';
