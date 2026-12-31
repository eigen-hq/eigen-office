import { useMemo } from 'react';
import { defaultEmojiDataResolver, type EmojiDataResolver } from 'frimousse';
import { useOwnEmoji } from '@/lib/workspace-emoji';
import { EMOJI_SOURCE } from '@/lib/emoji-source';
import { language, t } from '@/lib/i18n';

/** The own ones' category: before all of the system's (0 and up). */
const OWN = -1;

/** Fetches the emoji ahead of the picker, which then finds them at hand (frimousse keeps them). */
export const loadEmojiData = () =>
  defaultEmojiDataResolver(language, { emojibaseUrl: EMOJI_SOURCE });

/**
 * What the emoji picker reads (`resolveEmojiData`), once as it opens – other own ones, a new picker
 * (`key`). `own`: the workspace's first, picked as `:name:`. `parted`: under their categories' names,
 * else one after the other.
 */
export function useEmojiData({ own, parted }: { own: boolean; parted: boolean }) {
  const { urls } = useOwnEmoji();
  const names = own ? [...urls.keys()].join(' ') : '';
  const resolve = useMemo<EmojiDataResolver>(
    () => async (locale, options) => {
      const data = await defaultEmojiDataResolver(locale, options);
      const emojis = names
        ? [
            ...names.split(' ').map((name) => ({
              emoji: `:${name}:`,
              category: OWN,
              version: 0,
              label: name,
              tags: [],
            })),
            ...data.emojis,
          ]
        : data.emojis;
      if (!parted)
        return {
          ...data,
          categories: [{ index: 0, label: t('Emoji') }],
          emojis: emojis.map((emoji) => ({ ...emoji, category: 0 })),
        };
      if (!names) return data;
      return {
        ...data,
        categories: [{ index: OWN, label: t('Eigene') }, ...data.categories],
        emojis,
      };
    },
    [names, parted],
  );
  return { key: names, resolve };
}
