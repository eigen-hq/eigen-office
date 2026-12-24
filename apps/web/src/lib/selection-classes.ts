/** A selected list row: shadcn's accent, as a row in hand. */
export const selectedRowClass = 'bg-accent!';
/**
 * One item picked by a click (Cloud): it shows as the one in hand, not as a selection – a step
 * above an open folder's `bg-muted` in the columns.
 */
export const highlightedRowClass = 'bg-accent!';
/**
 * A picked card or tile, one or several (these with `SelectedMark`): a black line as the picked tab's,
 * inside its edge so it stays on the row grid, over what the card shows (the user, 2026-12-24).
 */
export const selectedCardClass =
  'after:pointer-events-none after:absolute after:inset-0 after:z-10 after:rounded-[inherit] after:inset-ring-2 after:inset-ring-primary';
/**
 * The row whose mail is open beside the list: lit as the side bar's picked place – primary, black
 * ground and white words in the light theme (the user, 2026-12-19). Its words set their colour
 * themselves (read or not, alike); pictures keep theirs.
 */
export const openRowClass = [
  'bg-primary! text-primary-foreground',
  // Its buttons (tick, menu) on that ground: the light words' colour faintly under the pointer and
  // while open, as shadcn's primary button – a ghost's `bg-muted` stood there as a white box (the
  // user, 2026-12-20).
  '[&_[data-slot=button]]:text-primary-foreground',
  '[&_[data-slot=button]]:hover:bg-primary-foreground/15! [&_[data-slot=button]]:hover:text-primary-foreground',
  '[&_[data-slot=button]]:aria-expanded:bg-primary-foreground/15! [&_[data-slot=button]]:aria-expanded:text-primary-foreground',
].join(' ');
