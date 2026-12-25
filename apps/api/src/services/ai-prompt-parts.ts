/*
 * Small parts every AI prompt of the app shares: today's date as the people here see it, and names
 * others can set made safe to stand in a prompt.
 */

const BERLIN_DAY = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });

/** Today as YYYY-MM-DD where the app's people are – not UTC, which is yesterday until 1 or 2 at night. */
export const todayForPrompt = (now: Date): string => BERLIN_DAY.format(now);

const NAME_MAX = 120;

/**
 * A name someone else may have set (a workspace, a folder, a presentation) for a prompt: one
 * line, no quotation marks that could end the ones around it, not longer than a name is.
 */
export const promptName = (name: string): string =>
  name
    .replace(/[\r\n\t\u2028\u2029]+/g, ' ')
    .replace(/["„“”«»`]/g, '')
    .trim()
    .slice(0, NAME_MAX);
