import { lazy, Suspense, useState, type ComponentProps } from 'react';
import { emojiParts } from './emoji-ahead';
import type Rows from './EmojiRows';

const Lazy = lazy(() => import('./EmojiRows'));

/** `EmojiRows`, fetched on its own – mostly ahead (`loadEmoji`). */
export function EmojiRows(props: ComponentProps<typeof Rows>) {
  // Decided once, as it mounts: going from one to the other would make the picker anew.
  const [Ready] = useState(() => emojiParts.rows);
  if (Ready) return <Ready {...props} />;
  return (
    <Suspense>
      <Lazy {...props} />
    </Suspense>
  );
}
