/** Longest message one writes to an agent. */
export const MAX_CHAT_MESSAGE = 8000;

/** How an answer of an agent ended (`stopped`: a person stopped it). */
export type ChatAnswerState = 'done' | 'failed' | 'stopped';
