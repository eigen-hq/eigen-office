import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  EmojiPicker,
  EmojiPickerActiveName,
  EmojiPickerRows,
  EmojiPickerSearch,
} from '@/components/ui/emoji-picker';
import { AddEmoji } from '@/features/workspaces';
import { rowSizes } from '@/lib/page-row';
import { t } from '@/lib/i18n';
import { useChat } from '../../hooks/useChat';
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
  onShown,
  onPick,
  onClose,
}: {
  /** With the workspace's own – not where the words leave it (a mail). */
  own: boolean;
  /** Its place in the tools' row – `null` while it folds away. */
  tools: HTMLElement | null;
  /** They stand there: what they are in may unfold. */
  onShown: () => void;
  onPick: (emoji: string) => void;
  onClose: () => void;
}) {
  const { key, resolve } = useEmojiData({ own, parted: false });
  const { workspace, notify } = useChat();
  // „+“: the rows are the place to drop a picture for a new one (the user, 2026-12-31).
  const [adding, setAdding] = useState(false);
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
  }, [key, adding]);
  return (
    <EmojiPicker
      // One added makes the picker anew (`key`), not the place it is added in: its name's field, still at it.
      key={adding ? 'adding' : key}
      columns={columns}
      resolveEmojiData={resolve}
      onEmojiSelect={({ emoji }) => onPick(emoji)}
      className="w-full rounded-none bg-background"
      // From the tools' row, too: React's events come from there through the portal.
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        if (adding) setAdding(false);
        else onClose();
      }}
    >
      {adding ? (
        <div className="min-h-0 flex-1 pb-1">
          <AddEmoji workspaceId={workspace.id} onClose={() => setAdding(false)} onNotify={notify} />
        </div>
      ) : (
        <EmojiPickerRows ref={rowsRef} onShown={onShown} />
      )}
      {tools &&
        createPortal(
          <>
            {adding ? (
              <span className="min-w-0 flex-1 truncate px-1.5 text-sm text-muted-foreground">
                {t('Eigenes Emoji hinzufügen')}
              </span>
            ) : (
              <EmojiPickerSearch
                autoFocus
                // Not the message's form's: ↵ with nothing found would send it.
                form=""
                aria-label={t('Emoji suchen')}
                placeholder={t('Emoji suchen …')}
                className="h-full min-w-0 flex-1 border-b-0 px-1.5"
              />
            )}
            <EmojiPickerActiveName />
            {own && (
              <AddOwnEmoji
                adding={adding}
                onChange={(next) => {
                  setAdding(next);
                  if (next) onShown();
                }}
              />
            )}
          </>,
          tools,
        )}
    </EmojiPicker>
  );
}
