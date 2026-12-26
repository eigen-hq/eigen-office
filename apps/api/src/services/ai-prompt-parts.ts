const NAME_MAX = 120;

/**
 * A name someone else may have set (a workspace, a folder, a calendar) for an AI app to read: one
 * line, no quotation marks that could end the ones around it, not longer than a name is.
 */
export const promptName = (name: string, max = NAME_MAX): string =>
  name
    .replace(/[\r\n\t\u2028\u2029]+/g, ' ')
    .replace(/["„“”«»`]/g, '')
    .trim()
    .slice(0, max);
