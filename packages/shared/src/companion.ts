import { z } from 'zod';

/**
 * The type of the unused `users.companion` column (the phone as the computer's „Begleiter“ went on
 * 2026-12-16; the column stays until a migration).
 */
export const COMPANION_MODES = ['auto', 'ask', 'never'] as const;
export const companionModeSchema = z.enum(COMPANION_MODES);
export type CompanionMode = z.infer<typeof companionModeSchema>;
