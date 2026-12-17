/*
 * A picture's width and height from its header, without decoding it (profile pictures, Cloud's
 * pictures, attachments' pages).
 */

const startsWith = (bytes: Uint8Array, ...prefix: number[]) =>
  prefix.every((byte, i) => bytes[i] === byte);
const ascii = (bytes: Uint8Array, from: number, to: number) =>
  String.fromCharCode(...bytes.subarray(from, to));
const u32le = (bytes: Uint8Array, offset: number) =>
  offset + 4 <= bytes.length
    ? new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset, true)
    : 0;

/** The sizes of BMP's info header (`BITMAPCOREHEADER`, `BITMAPINFOHEADER`, V4, V5). */
const BMP_INFO_HEADER_SIZES = new Set([12, 40, 108, 124]);

/**
 * A BMP – not just two bytes `BM`, which any text may start with (a CSV row "BMW,Audi,…"): the
 * info header has one of its known sizes, and the file and pixel offset fields fit the file.
 */
function isBmp(bytes: Uint8Array): boolean {
  if (bytes.length < 26 || ascii(bytes, 0, 2) !== 'BM') return false;
  const fileSize = u32le(bytes, 2);
  const pixelOffset = u32le(bytes, 10);
  const infoSize = u32le(bytes, 14);
  return (
    BMP_INFO_HEADER_SIZES.has(infoSize) &&
    fileSize <= bytes.length &&
    pixelOffset >= 14 + infoSize &&
    pixelOffset < bytes.length
  );
}

/**
 * Width and height from the picture's header, without decoding it; `null` when the header does
 * not tell (then the picture is not decoded either).
 */
export function imageSize(bytes: Uint8Array): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const at = (offset: number, read: (offset: number) => number) =>
    offset >= 0 && offset < bytes.length - 3 ? read(offset) : 0;
  const u16be = (o: number) => at(o, (x) => view.getUint16(x));
  const u16le = (o: number) => at(o, (x) => view.getUint16(x, true));
  const u32be = (o: number) => at(o, (x) => view.getUint32(x));
  const i32le = (o: number) => at(o, (x) => Math.abs(view.getInt32(x, true)));
  const u24le = (o: number) => at(o, (x) => view.getUint16(x, true) + (bytes[x + 2]! << 16));
  let size: { width: number; height: number } | null = null;
  if (startsWith(bytes, 0x89, 0x50, 0x4e, 0x47)) size = { width: u32be(16), height: u32be(20) };
  else if (ascii(bytes, 0, 4) === 'GIF8') size = { width: u16le(6), height: u16le(8) };
  else if (isBmp(bytes)) {
    // `BITMAPCOREHEADER` (12 bytes) has 16-bit sides, the others 32-bit.
    size =
      u32le(bytes, 14) === 12
        ? { width: u16le(18), height: u16le(20) }
        : { width: i32le(18), height: i32le(22) };
  } else if (ascii(bytes, 0, 4) === 'RIFF') {
    const chunk = ascii(bytes, 12, 16);
    if (chunk === 'VP8X') size = { width: u24le(24) + 1, height: u24le(27) + 1 };
    else if (chunk === 'VP8 ') size = { width: u16le(26) & 0x3fff, height: u16le(28) & 0x3fff };
    else if (chunk === 'VP8L') {
      const bits = at(21, (x) => view.getUint32(x, true));
      size = { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
  } else if (startsWith(bytes, 0xff, 0xd8)) {
    // Walk the JPEG markers to the frame header (SOF0–SOF15, not DHT/JPG/DAC).
    let offset = 2;
    while (offset < bytes.length - 9 && bytes[offset] === 0xff) {
      const marker = bytes[offset + 1]!;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        size = { width: u16be(offset + 7), height: u16be(offset + 5) };
        break;
      }
      offset += 2 + u16be(offset + 2);
    }
  }
  return size && size.width > 0 && size.height > 0 ? size : null;
}
