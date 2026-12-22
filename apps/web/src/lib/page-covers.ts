import type { MailboxCover } from '@slider/shared';

const banner = (motif: string): MailboxCover => ({
  url: `/covers/${motif}-tag-mittag-hell.webp`,
  dark: null,
  preset: `${motif}-tag`,
});

/**
 * The picture over a page's head while „Alle“ is open in it – no place's own then, but the page's
 * (the user, 2026-12-22): a poster of what it holds, drawn as the banners are
 * (`scripts/cover-art.ts`), in the light of the hour. Not among the banners to pick
 * (`COVER_BANNERS`): each belongs to its page.
 */
export const PAGE_COVERS = {
  /** Tin robots, one ladder between them. */
  agents: banner('roboter'),
  /** A pocket knife, all of it out, ticked off. */
  todos: banner('messer'),
  /** Sheets on a washing line. */
  notes: banner('zettel'),
  /** A shelf of ring binders. */
  files: banner('ordner'),
  /** The moon's phases. */
  calendar: banner('mond'),
  /** A letter with wings. */
  mail: banner('luftpost'),
} satisfies Record<string, MailboxCover>;
