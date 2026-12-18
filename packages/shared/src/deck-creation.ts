import { z } from 'zod';

/*
 * A new deck built by the AI from a prompt on Folie 1: what kind of deck, how many slides, which
 * of the workspace's templates, which files from Cloud it reads – and the run's progress.
 */

/**
 * The kinds of deck the prompt offers, in the order shown: one word on its card, the longer
 * meaning as its tooltip; each has a build guide on the server (`deck-creation/kinds.ts`).
 * „Automatisch“ first: the AI picks the kind that fits the description and the files.
 */
export const DECK_KINDS = [
  { id: 'auto', label: 'Automatisch', meaning: 'Die KI wählt die passende Art', pages: 10 },
  { id: 'school', label: 'Schule', meaning: 'Schule und Referat', pages: 8 },
  { id: 'pitch', label: 'Pitch', meaning: 'Pitch für Investoren oder Kunden', pages: 12 },
  { id: 'consulting', label: 'Consulting', meaning: 'Consulting und Strategie', pages: 12 },
  { id: 'brand', label: 'Marke', meaning: 'Marke und Firmenvorstellung', pages: 10 },
  { id: 'status', label: 'Status', meaning: 'Projektstatus und Bericht', pages: 8 },
  { id: 'training', label: 'Workshop', meaning: 'Training und Workshop', pages: 12 },
  { id: 'keynote', label: 'Vortrag', meaning: 'Vortrag und Keynote', pages: 10 },
] as const;

export type DeckKind = (typeof DECK_KINDS)[number]['id'];

/** A slide of the outline the AI writes first. */
export const outlineSlideSchema = z.object({
  title: z.string(),
  /** The one thing the slide says. */
  message: z.string(),
  /** What kind of slide: „Titel“, „Aufzählung“, „Zahlen“, „Bild und Text“ … in the deck's language. */
  layout: z.string(),
  /** What picture it shows (and how), or „none“ – for the AI building it. */
  picture: z.string().optional(),
  /** How it comes in: a transition, a morph from the slide before and what travels. */
  motion: z.string().optional(),
});
export type OutlineSlide = z.infer<typeof outlineSlideSchema>;

/**
 * - `offered`: a new deck – Folie 1 shows the prompt while the deck is still its blank start;
 * - `dismissed`: „Leer anfangen“ – never shown again;
 * - `running`: the AI reads, outlines, builds slide after slide;
 * - `done`, `failed`, `cancelled`: what it built stays (failed or cancelled before a slide was
 *   built: the prompt shows again).
 */
export const DECK_CREATION_STATUSES = [
  'offered',
  'dismissed',
  'running',
  'done',
  'failed',
  'cancelled',
] as const;
export type DeckCreationStatus = (typeof DECK_CREATION_STATUSES)[number];
