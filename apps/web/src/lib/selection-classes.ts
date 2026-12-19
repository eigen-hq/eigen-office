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
export const openRowClass = 'bg-primary! text-primary-foreground';
/** The row whose mail was just closed: as under the pointer (`pageRowClass`), till it moves on. */
export const closedRowClass = 'bg-muted/50';
