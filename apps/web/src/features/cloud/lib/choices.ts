/** An answer an agent offered in a message of before (`[[choice:…]]`). */
const CHOICE = /\[\[choice:([^\]\n]{1,120})\]\]/g;

/** The message as it reads: without the answers it offered. */
export const withoutChoices = (text: string): string => text.replace(CHOICE, '').trimEnd();
