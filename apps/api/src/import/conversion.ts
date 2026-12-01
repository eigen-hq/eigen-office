/*
 * Files turned into PDFs on the server – text documents as review decks (`plain-pages.ts`), PDFs
 * read in workers (`pdf-jobs.ts`) – and how such a run ends when it does not make one.
 */

/** Documents that become a review deck: text, Markdown, CSV. */
export const DOCUMENT_KINDS = ['txt', 'md', 'csv'] as const;
export type OfficeDocumentKind = (typeof DOCUMENT_KINDS)[number];

export const isDocumentKind = (extension: string): extension is OfficeDocumentKind =>
  (DOCUMENT_KINDS as readonly string[]).includes(extension);

/** A document as a PDF, for files that are no deck yet (an upload, a file picked in a cloud). */
export type DocumentToPdf = (bytes: Uint8Array, kind: OfficeDocumentKind) => Promise<Uint8Array>;

/**
 * A run cut off by shutdown – not a failure of the deck. Imports and re-renders let it through
 * instead of falling back to the SVG preview, so the next start resumes them.
 */
export class ConversionAborted extends Error {
  constructor() {
    super('Conversion stopped: the server is shutting down');
    this.name = 'ConversionAborted';
  }
}

/** The file was read, but made no PDF: it is broken, or not what its name says. */
export class ConversionFailed extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConversionFailed';
  }
}

/** A run cut off after its time, or by a busy server – worth another try. */
export class ConversionTimedOut extends Error {
  constructor(timeoutMs: number) {
    super(`Conversion timed out after ${timeoutMs} ms`);
    this.name = 'ConversionTimedOut';
  }
}
