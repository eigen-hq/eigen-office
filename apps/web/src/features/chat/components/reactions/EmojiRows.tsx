import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  EmojiPicker,
  EmojiPickerActiveName,
  EmojiPickerRows,
  EmojiPickerSearch,
} from '@/components/ui/emoji-picker';
import { rowSizes } from '@/lib/page-row';
import { t } from '@/lib/i18n';
import { AddOwnEmoji } from './AddOwnEmoji';
import { useEmojiData } from './emoji-data';

/**
 * The emoji beside a field's tools (over them, or under where those stand under it), as wide as the field, each under or over one of the tools'
 * buttons; its search and what else belongs to it stand in the tools' row (`tools`). Loaded once
 * one opens it (`Composer`).
 */
export default function EmojiRows({
  own,
  tools,
  onPick,
  onClose,
}: {
  /** With the workspace's own – not where the words leave it (a mail). */
  own: boolean;
  /** Its place in the tools' row – `null` while it folds away. */
  tools: HTMLElement | null;
  onPick: (emoji: string) => void;
  onClose: () => void;
}) {
  const { key, resolve } = useEmojiData({ own, parted: false });
  const rowsRef = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(1);
  useLayoutEffect(() => {
    const rows = rowsRef.current;
    if (!rows) return;
    const measure = () => {
      const { rem, gap } = rowSizes();
      // An emoji is as wide as a small icon button (1.75rem), the tools' gap between two.
      setColumns(Math.max(1, Math.floor((rows.clientWidth + gap) / (1.75 * rem + gap))));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(rows);
    return () => watch.disconnect();
  }, [key]);
  return (
    <EmojiPicker
      key={key}
      columns={columns}
      resolveEmojiData={resolve}
      onEmojiSelect={({ emoji }) => onPick(emoji)}
      className="w-full rounded-none bg-background"
    >
      <EmojiPickerRows ref={rowsRef} />
      {tools &&
        createPortal(
          <>
            <EmojiPickerSearch
              autoFocus
              // Not the message's form's: ↵ with nothing found would send it.
              form=""
              aria-label={t('Emoji suchen')}
              placeholder={t('Emoji suchen …')}
              className="h-full min-w-0 flex-1 border-b-0 px-1.5"
              onKeyDown={(event) => {
                if (event.key !== 'Escape') return;
                event.preventDefault();
                event.stopPropagation();
                onClose();
              }}
            />
            <EmojiPickerActiveName />
            {own && <AddOwnEmoji onLeave={onClose} />}
          </>,
          tools,
        )}
    </EmojiPicker>
  );
}
