/*
 * A comment of a document or PDF was once handed to an AI: what is kept of those requests (the
 * account's export) says how they ended.
 */

/**
 * `applied`: it changed the text; `answered`: it only wrote back; `reverted`: its change was
 * taken back; `stopped`: someone stopped it at work.
 */
export type WriterAiState = 'running' | 'applied' | 'answered' | 'failed' | 'stopped' | 'reverted';
