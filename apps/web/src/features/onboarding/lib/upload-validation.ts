import { MAX_UPLOAD_BYTES } from '@slider/shared';
import { formatBytes } from '@/lib/format';

/**
 * Client-side pre-check before uploading (BER-91). Any file goes – the server keeps ODPs and
 * PDFs, turns pictures and text into PDFs, and tells what it cannot read (a PowerPoint file too).
 * This only spares users an empty or oversized upload that is bound to fail.
 * Returns a German error message, or `null` when the file looks fine.
 */
export function validateUploadFile(file: Pick<File, 'size'>): string | null {
  if (file.size === 0) return 'Die Datei ist leer.';
  if (file.size > MAX_UPLOAD_BYTES) {
    return `Die Datei ist zu groß (${formatBytes(file.size)}). Maximal ${formatBytes(MAX_UPLOAD_BYTES)} sind möglich.`;
  }
  return null;
}
