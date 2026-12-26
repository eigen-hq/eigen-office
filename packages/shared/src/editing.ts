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

/**
 * A picture that is one of Slider's symbols (an icon or pictogram, `@/features/icons`) drawn in
 * one colour – kept with it in the file (its description, like a credit), so a symbol picked
 * again offers its colours and other symbols instead of a picture's controls.
 */
export const imageSymbolSchema = z.object({
  /** `phosphor/house` – the same in every build of the sets. */
  id: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
  /** As shown: `House`. */
  label: z.string().min(1).max(200),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
});
export type ImageSymbol = z.infer<typeof imageSymbolSchema>;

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
