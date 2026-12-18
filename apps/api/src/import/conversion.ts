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
