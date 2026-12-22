import type { MailboxCover } from '@slider/shared';

const banner = (motif: string): MailboxCover => ({
  url: `/covers/${motif}-tag-mittag-hell.webp`,
  dark: null,
  preset: `${motif}-tag`,
});

/**
 * The picture over a page's head while „Alle“ is open in it, and over „Entwürfe“ and „Kontakte“,
 * which know no places – no place's own then, but the page's
 * (the user, 2026-12-22): a poster of what it holds, drawn as the banners are
 * (`scripts/cover-art.ts`), in the light of the hour. Not among the banners to pick
 * (`COVER_BANNERS`): each belongs to its page.
 */
export const PAGE_COVERS = {
  /** Our mark waking up: its bars turn into eyes, its L into a smile – agents hand in hand. */
  agents: banner('gesichter'),
  /** A pocket knife, all of it out, ticked off. */
  todos: banner('messer'),
  /** Sheets on a washing line. */
  notes: banner('zettel'),
  /** A shelf of ring binders. */
  files: banner('ordner'),
  /** The week as a toy train, a wagon for each day. */
  calendar: banner('wochenzug'),
  /** A letter with wings. */
  mail: banner('luftpost'),
  /** A sheet folded into a paper plane, not sent off yet. */
  drafts: banner('flieger'),
  /** A dial telephone, its receiver off the hook. */
  contacts: banner('telefon'),
} satisfies Record<string, MailboxCover>;
