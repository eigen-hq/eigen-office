import { z } from 'zod';
/** The photo services a picture's credit in a file names (`@slider/odp` › `credit.ts`). */
const PHOTO_PROVIDERS = ['unsplash', 'pexels'] as const;
export type PhotoProvider = (typeof PHOTO_PROVIDERS)[number];

/**
 * Who took a stock photo (Unsplash, Pexels), kept with the picture in the file (its description)
 * so the credit travels with it – files that have one keep it.
 */
export const imageCreditSchema = z.object({
  name: z.string(),
  /** The photographer's profile. */
  profileUrl: z.string(),
  /** The photo's own page. */
  photoUrl: z.string(),
  /** Where it was found; absent: Unsplash (credits from before there were others). */
  source: z.enum(PHOTO_PROVIDERS).optional(),
});
export type ImageCredit = z.infer<typeof imageCreditSchema>;

// ── API ──────────────────────────────────────────────────────────────────

/** Who made a step of a deck's edit history: `original` is the file as it came. */
export const deckEditSourceSchema = z.enum(['original', 'editor', 'ai']);
export type DeckEditSource = z.infer<typeof deckEditSourceSchema>;

// ── AI proposals ─────────────────────────────────────────────────────────

/**
 * `running` → `applied` (the AI applies its proposal right away) ⇄ `reverted`; `ready` when it
 * changed nothing, `failed`, `cancelled` when someone stopped it. `discarded`: from before
 * proposals applied themselves.
 */
export const aiProposalStatusSchema = z.enum([
  'running',
  'ready',
  'failed',
  'applied',
  'reverted',
  'discarded',
  'cancelled',
]);
export type AiProposalStatus = z.infer<typeof aiProposalStatusSchema>;
