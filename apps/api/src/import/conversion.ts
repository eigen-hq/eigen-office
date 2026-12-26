/** Reading a PDF was cut off by shutdown – not a failure of the PDF. */
export class ConversionAborted extends Error {
  constructor() {
    super('Conversion stopped: the server is shutting down');
    this.name = 'ConversionAborted';
  }
}
