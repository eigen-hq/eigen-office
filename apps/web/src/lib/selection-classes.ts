/** A selected list row: shadcn's accent, as a row in hand. */
export const selectedRowClass = 'bg-accent!';
/**
 * One item picked by a click (Cloud): it shows as the one in hand, not as a selection – a step
 * above an open folder's `bg-muted` in the columns.
 */
export const highlightedRowClass = 'bg-accent!';
/** …a card picked so: its ring in the selection colour, faint, the picture as it is. */
export const highlightedCardClass = 'ring-2 ring-(--selection)/45';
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
