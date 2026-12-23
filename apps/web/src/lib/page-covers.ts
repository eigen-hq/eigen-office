import type { MailboxCover } from '@slider/shared';

const banner = (motif: string): MailboxCover => ({
  url: `/covers/${motif}-tag-mittag-hell.webp`,
  dark: null,
  preset: `${motif}-tag`,
});

/**
 * The picture over a page's head while „Alle“ is open in it, and over „Entwürfe“, „Kontakte“,
 * „Team“ and „Bereiche“, which know no places – no place's own then, but the page's
 * (the user, 2026-12-22): a poster of what it holds, drawn as the banners are
 * (`scripts/cover-art.ts`), in the light of the hour. Not among the banners to pick
 * (`COVER_BANNERS`): each belongs to its page.
 */
export const PAGE_COVERS = {
  /** Agents hand in hand, in their middle our mark just waking up: half logo, half face. */
  agents: banner('gesichter'),
  /** A pocket knife, all of it out, ticked off. */
  todos: banner('messer'),
  /** Sheets on a washing line. */
  notes: banner('zettel'),
  /** A shelf of ring binders. */
  files: banner('ordner'),
  /** A slide projector, letters of many faces in its light, an „Aa“ on the screen. */
  library: banner('diaprojektor'),
  /** A tree for each month – unless one picked another (`CALENDAR_COVERS`). */
  calendar: banner('jahreszeiten'),
  /** A letter with wings. */
  mail: banner('luftpost'),
  /** A sheet folded into a paper plane, not sent off yet. */
  drafts: banner('flieger'),
  /** A dial telephone, its receiver off the hook. */
  contacts: banner('telefon'),
  /** Birds of every colour side by side on a wire, talking, one more coming. */
  team: banner('voegel'),
  /** A street of narrow houses wall to wall, each its own colour and gable. */
  areas: banner('haeuser'),
} satisfies Record<string, MailboxCover>;

/**
 * The calendar's pictures to pick from (the user, 2026-12-22), its default first: painted – a tree
 * for each month, in oil –, plain – a year of days, the past filled, today red –, playful – the week
 * as a toy train.
 */
export const CALENDAR_COVERS = [
  { preset: 'jahreszeiten-tag', label: 'Jahreszeiten' },
  { preset: 'jahresplan-tag', label: 'Jahresplan' },
  { preset: 'wochenzug-tag', label: 'Wochenzug' },
] as const;
