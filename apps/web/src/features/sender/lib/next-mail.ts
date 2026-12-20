/**
 * The mail to open once the open one leaves the list (done, put off): the row below it, else the
 * one above – as the list shows them (`data-mail-thread`, `MailInbox`), its order and filters
 * included. `null`: none left, or none open.
 */
export function mailAfterOpen(): { conversation: string; message: string | undefined } | null {
  const rows = [...document.querySelectorAll<HTMLElement>('[data-mail-list] [data-mail-thread]')];
  const at = rows.findIndex((row) => row.dataset.mailOpen !== undefined);
  if (at < 0) return null;
  const row = rows[at + 1] ?? rows[at - 1];
  const conversation = row?.dataset.mailConversation ?? row?.dataset.mailThread;
  if (!row || !conversation) return null;
  return { conversation, message: row.dataset.mailMessage };
}
