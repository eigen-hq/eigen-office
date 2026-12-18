/** Thrown for a PDF that cannot be read: password protected (`encrypted`) or broken (`corrupt`). */
export class PdfFileError extends Error {
  constructor(
    readonly code: 'encrypted' | 'corrupt',
    message: string,
  ) {
    super(message);
    this.name = 'PdfFileError';
  }
}
