/**
 * A mailbox can't be signed in to now – its person must do something first (the cell's mailbox:
 * be signed in to Eigen Office). Nothing is tried until then; the message says why.
 */
export class MailSignInNeeded extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MailSignInNeeded';
  }
}

/**
 * Mailboxes and calendars signed in through Microsoft or Google (OAuth) are no longer read:
 * accounts of other services come through the platform later. Their mails stay here.
 */
export const OAUTH_MAILBOX_GONE =
  'Postfächer und Kalender über die Anmeldung bei Microsoft oder Google liest Eigen Office nicht mehr – die Mails hier bleiben. Mit Passwort (IMAP) lässt sich das Postfach neu hinzufügen.';
