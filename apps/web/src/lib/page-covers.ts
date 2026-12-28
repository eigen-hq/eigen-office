import type { MailboxCover } from '@slider/shared';
import { t } from '@/lib/i18n';

const banner = (motif: string): MailboxCover => ({
  url: `/covers/${motif}-tag-mittag-hell.webp`,
  dark: null,
  preset: `${motif}-tag`,
});

/**
 * The picture over a page's head while „Alle“ is open in it, and over „Entwürfe“, „Kontakte“,
 * „Team“ and „Bereiche“, which know no places – no place's own then, but the page's
 * (the user, 2026-12-22): one idea of what it is for, in the manner of „Eigen“, „Workspace“ and
 * „Platform“ (the user, 2026-12-26; `scripts/cover-pages.ts`), in the light of the hour. Not among
 * the banners to pick (`COVER_BANNERS`): each belongs to its page.
 */
export const PAGE_COVERS = {
  /** Blocks rolling along, each by itself. */
  agents: banner('rollen'),
  /** Slats tipping over, one setting off the next. */
  todos: banner('kippen'),
  /** Sheets laid one on the next. */
  notes: banner('stapel'),
  /** Boxes in boxes in boxes. */
  files: banner('schachteln'),
  /** Every colour fanned out to choose from. */
  library: banner('faecher'),
  /** A year of days through its seasons, one of them today – unless one picked another (`CALENDAR_COVERS`). */
  calendar: banner('tage'),
  /** Folds one behind the other, as envelopes' flaps. */
  mail: banner('falten'),
  /** Loose tiles falling into place. */
  drafts: banner('anlauf'),
  /** Links of a chain. */
  contacts: banner('kette'),
  /** Strands running together and apart again. */
  team: banner('straenge'),
  /** Broad fields wall to wall, a few tones of the hour's sky apart. */
  areas: banner('felder'),
} satisfies Record<string, MailboxCover>;

/**
 * The calendar's pictures to pick from (the user, 2026-12-22), its default first; then painted – a
 * tree for each month, in oil –, plain – a year of days, the past filled, today red –, playful – the
 * week as a toy train.
 */
export const CALENDAR_COVERS = [
  { preset: 'tage-tag', label: t('Tage') },
  { preset: 'jahreszeiten-tag', label: t('Jahreszeiten') },
  { preset: 'jahresplan-tag', label: t('Jahresplan') },
  { preset: 'wochenzug-tag', label: t('Wochenzug') },
] as const;
