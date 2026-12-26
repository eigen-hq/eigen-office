/** The picture formats every browser shows, by their first bytes. */
const IMAGE_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
} as const;

/** One of the formats above by the first bytes, else null. */
export function imageKind(bytes: Uint8Array): keyof typeof IMAGE_TYPES | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes[0] === 0x89 && ascii(1, 4) === 'PNG') return 'png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (ascii(0, 4) === 'GIF8') return 'gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  return null;
}

/** A picture's media type by its first bytes – the four formats above, else null. */
export const imageMediaType = (bytes: Uint8Array): string | null => {
  const kind = imageKind(bytes);
  return kind ? IMAGE_TYPES[kind] : null;
};
