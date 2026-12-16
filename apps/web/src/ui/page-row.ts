/**
 * A row of a page's list – a to-do, a file, a note, an agent, a date: 36px as the side bar's rows,
 * each level with one of them, 2px apart (`pageRowsClass`). Its parts in one line – a 20px icon or
 * mark, the title, what else it says muted after it or in columns on the right. Add `flex` or
 * `grid` and its gap.
 */
export const pageRowClass =
  'group relative h-9 items-center rounded-control px-3 transition-colors hover:bg-hover';
/** The list around such rows. */
export const pageRowsClass = 'flex flex-col gap-0.5';
