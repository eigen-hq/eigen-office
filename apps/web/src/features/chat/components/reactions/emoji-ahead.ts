import { whenIdle } from '@/lib/when-idle';
import type EmojiPanel from './EmojiPanel';
import type EmojiRows from './EmojiRows';

/** The picker's two looks once fetched: opened then, one is there at once (React's lazy would come a moment later even so). */
export const emojiParts: { rows: typeof EmojiRows | null; panel: typeof EmojiPanel | null } = {
  rows: null,
  panel: null,
};

let asked: Promise<unknown> | null = null;

/**
 * Fetches the picker and the emoji themselves, once: ahead when the page stands, or as one goes into
 * a field with tools – so the rows open with their emoji, not the emoji after them (the user,
 * 2026-12-31).
 */
export function loadEmoji(): void {
  asked ??= Promise.all([
    import('./EmojiRows').then((module) => (emojiParts.rows = module.default)),
    import('./EmojiPanel').then((module) => (emojiParts.panel = module.default)),
    import('./emoji-data').then((module) => module.loadEmojiData()),
  ]).catch(() => {
    // No connection: asked for again the next time, the picker opened says so itself.
    asked = null;
  });
}
whenIdle(loadEmoji);
