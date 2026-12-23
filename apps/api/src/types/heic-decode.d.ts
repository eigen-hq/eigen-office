/** `heic-decode` ships no types: libheif (WASM) reading a HEIC/HEIF's first picture as RGBA. */
declare module 'heic-decode' {
  function decode(input: {
    buffer: Uint8Array | ArrayBuffer;
  }): Promise<{ width: number; height: number; data: Uint8ClampedArray }>;
  namespace decode {
    /** Every picture's size, each decoded only when asked for; `dispose` frees them. */
    function all(input: { buffer: Uint8Array | ArrayBuffer }): Promise<
      {
        width: number;
        height: number;
        decode(): Promise<{ width: number; height: number; data: Uint8ClampedArray }>;
      }[] & { dispose(): void }
    >;
  }
  export default decode;
}
