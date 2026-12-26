/**
 * A file that is not a readable text document, or an operation that does not fit it (a paragraph
 * that is there already, …) – an operation's message is German and shown as it is.
 */
export class OdtError extends Error {
  override name = 'OdtError';
}
