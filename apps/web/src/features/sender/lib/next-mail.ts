import { mailRows } from './mail-rows';

/**
 * The mail to open once the open one leaves the list (done, put off): the next row of another
 * conversation below it, else above – as the list shows them (`mailRows`, `MailInbox`), its order and filters
 * included. `null`: none left, or none open.
 */
export function mailAfterOpen(): { conversation: string; message: string | undefined } | null {
  const { rows, open: openKey } = mailRows();
  const at = rows.findIndex((row) => row.key === openKey);
  if (at < 0) return null;
  // Done as a whole: its other rows (its mails shown at it, `withThreadMails`) go with it.
  const open = rows[at]!.conversation;
  const row =
    rows.slice(at + 1).find((each) => each.conversation !== open) ??
    rows
      .slice(0, at)
      .reverse()
      .find((each) => each.conversation !== open);
  if (!row) return null;
  return { conversation: row.conversation, message: row.message };
}
