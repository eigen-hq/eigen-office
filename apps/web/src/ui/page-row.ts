/**
 * A row of a page's list – a to-do, a file, a note, an agent, a date: 36px as the side bar's rows,
 * each level with one of them, 2px apart (`pageRowsClass`). Its parts in one line – a 20px icon or
 * mark, the title, what else it says muted after it or in columns on the right. Add `flex` or
 * `grid` and its gap. Its picked look starts at the page's edge, where the field above it starts –
 * never out towards the side bar, so the gap between side bar and page is the same everywhere
 * (the user, 2026-12-17); its 10px inset lies inside – the head's words' (`CloudPage` `pl-2.5`).
 */
export const pageRowClass = 'group relative h-9 items-center rounded-control px-2.5';
/** The list around such rows. */
export const pageRowsClass = 'flex flex-col gap-0.5';
