import { z } from 'zod';

/*
 * A comment of a document or PDF was once handed to an AI: what is kept of those requests (the
 * account's export) says how they ended.
 */

/**
 * `applied`: it changed the text; `answered`: it only wrote back; `reverted`: its change was
 * taken back; `stopped`: someone stopped it at work.
 */
export const WRITER_AI_STATES = [
  'running',
  'applied',
  'answered',
  'failed',
  'stopped',
  'reverted',
] as const;
export const writerAiStateSchema = z.enum(WRITER_AI_STATES);
export type WriterAiState = z.infer<typeof writerAiStateSchema>;
