export const ODP_MIME = 'application/vnd.oasis.opendocument.presentation';
export const OTP_MIME = 'application/vnd.oasis.opendocument.presentation-template';

/**
 * Whether bytes are an ODP, told by the first zip entry: ODF puts an uncompressed `mimetype`
 * part first, so its name and the media type sit at fixed offsets.
 */
export function isOdpBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 38 + ODP_MIME.length) return false;
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04)
    return false;
  const text = new TextDecoder().decode(bytes.subarray(30, 38 + OTP_MIME.length));
  return text.startsWith(`mimetype${ODP_MIME}`);
}
