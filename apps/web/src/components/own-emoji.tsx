import type { ReactNode } from 'react';
import { ownEmojiName, ownEmojiPattern } from '@slider/shared';
import { useOwnEmoji } from '@/lib/workspace-emoji';

/** One of the workspace's own emoji, as high as the words it stands in – a large one's too. */
function OwnEmojiPicture({ name, url }: { name: string; url: string }) {
  return (
    <img
      src={url}
      alt={`:${name}:`}
      title={`:${name}:`}
      draggable={false}
      className="inline-block size-[1.35em] object-contain align-[-0.3em]"
    />
  );
}

/** An emoji alone: the system's, or the workspace's own (`:name:`) as its picture. */
export function EmojiMark({ emoji }: { emoji: string }) {
  const { urls } = useOwnEmoji();
  const name = ownEmojiName(emoji);
  const url = name && urls.get(name);
  return url ? <OwnEmojiPicture name={name} url={url} /> : <>{emoji}</>;
}

/** Plain words with the workspace's own emoji in them as pictures; an unknown `:name:` stays. */
export function OwnEmojiText({ text }: { text: string }) {
  const { urls } = useOwnEmoji();
  if (urls.size === 0 || !text.includes(':')) return <>{text}</>;
  const parts: ReactNode[] = [];
  let at = 0;
  for (const match of text.matchAll(ownEmojiPattern())) {
    const name = match[1]!;
    const url = urls.get(name);
    if (!url) continue;
    parts.push(
      text.slice(at, match.index),
      <OwnEmojiPicture key={match.index} name={name} url={url} />,
    );
    at = match.index + match[0].length;
  }
  return (
    <>
      {parts}
      {text.slice(at)}
    </>
  );
}
