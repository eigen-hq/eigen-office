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
