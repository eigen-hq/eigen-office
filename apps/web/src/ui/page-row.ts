/**
 * A row of a page's list – a to-do, a file, a note, an agent, a date: 36px as the side bar's rows,
 * each level with one of them, 2px apart (`pageRowsClass`). Its parts in one line – a 20px icon or
 * mark, the title, what else it says muted after it or in columns on the right. Add `flex` or
 * `grid` and its gap. Its 12px inset lies outside the page's edge (`-mx-3`, as `RowList`'s hover
 * rows): the icon stands where the field above it starts, its picked look reaches out around it.
 */
export const pageRowClass = 'group relative -mx-3 h-9 items-center rounded-control px-3';
/** The list around such rows. */
export const pageRowsClass = 'flex flex-col gap-0.5';
