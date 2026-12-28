import { z } from 'zod';

/**
 * What a request to an AI service was for (`ai_usage`). `create`: a deck created by the AI;
 * `material`: a question about a deck's material (gone 2026-11-30; kept for the rows written
 * before); `document`: a
 * comment in a text document handed to the AI; `mail`: a reply the AI wrote into a mail's field;
 * `todo`: a message made a to-do, its title and sub-tasks.
 */
export const AI_FEATURES = [
  'edit',
  'create',
  'material',
  'summary',
  'voice',
  'live',
  'recording',
  'image',
  'office',
  'document',
  'mail',
  'todo',
] as const;
export const aiFeatureSchema = z.enum(AI_FEATURES);
export type AiFeature = z.infer<typeof aiFeatureSchema>;
