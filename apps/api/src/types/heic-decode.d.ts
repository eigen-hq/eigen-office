/** `heic-decode` ships no types: libheif (WASM) reading a HEIC/HEIF's first picture as RGBA. */
declare module 'heic-decode' {
  function decode(input: {
    buffer: Uint8Array | ArrayBuffer;
  }): Promise<{ width: number; height: number; data: Uint8ClampedArray }>;
  export default decode;
}
