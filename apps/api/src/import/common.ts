import { createHash } from 'node:crypto';
import { clampRect } from '@slider/shared';

/** SHA-256 as lower-case hex. */
export const sha256Hex = (data: Uint8Array | string): string =>
  createHash('sha256').update(data).digest('hex');

/**
 * Version of the slide fingerprints (`textHash`, `contentHash`, `renderHash`, shapes) that
 * the deck readers (`odp-deck.ts`, `pdf-deck.ts`) and their SVG previews produce. Bump it with any change there that alters them
 * for the same file (e.g. leaving slide-number fields out of the text hash): the next sync of
 * every deck then rebuilds the previous revision's hashes once from its file, instead of
 * seeing every slide as modified (sync-import.ts).
 */
export const FINGERPRINT_VERSION = 1;

/** Shapes may hang off the slide; anchors only live on it. */
export { clampRect };
