/** How long things stay before the retention job deletes them (`retention`, BER-143). */

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Invitations stay this long after they expired, were accepted or withdrawn (shown as such). */
export const INVITE_KEEP_DAYS = 30;

/** Pictures uploaded or fetched in the editor stay this long – once in the file, it has its own copy. */
export const EDIT_IMAGE_KEEP_DAYS = 7;
