/**
 * The mail to open once the open one leaves the list (done, put off): the next row of another
 * conversation below it, else above – as the list shows them (`data-mail-thread`, `MailInbox`), its order and filters
 * included. `null`: none left, or none open.
 */
export function mailAfterOpen(): { conversation: string; message: string | undefined } | null {
  const rows = [...document.querySelectorAll<HTMLElement>('[data-mail-list] [data-mail-thread]')];
  const at = rows.findIndex((row) => row.dataset.mailOpen !== undefined);
  if (at < 0) return null;
  // Done as a whole: its other rows (its mails shown at it, `withThreadMails`) go with it.
  const of = (row: HTMLElement) => row.dataset.mailConversation ?? row.dataset.mailThread;
  const open = of(rows[at]!);
  const row =
    rows.slice(at + 1).find((each) => of(each) !== open) ??
    rows
      .slice(0, at)
      .reverse()
      .find((each) => of(each) !== open);
  const conversation = row && of(row);
  if (!row || !conversation) return null;
  return { conversation, message: row.dataset.mailMessage };
}
