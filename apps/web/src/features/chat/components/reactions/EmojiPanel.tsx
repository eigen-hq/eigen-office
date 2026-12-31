import { useState } from 'react';
import {
  EmojiPicker,
  EmojiPickerContent,
  EmojiPickerFooter,
  EmojiPickerSearch,
} from '@/components/ui/emoji-picker';
import { AddEmoji } from '@/features/workspaces';
import { t } from '@/lib/i18n';
import { useChat } from '../../hooks/useChat';
import { AddOwnEmoji } from './AddOwnEmoji';
import { useEmojiData } from './emoji-data';

/**
 * All emoji, the workspace's own first, searched by their German names – loaded once one opens it
 * (`EmojiPopover`).
 */
export default function EmojiPanel({ onPick }: { onPick: (emoji: string) => void }) {
  const { workspace, notify } = useChat();
  const { key, resolve } = useEmojiData({ own: true, parted: true });
  const [adding, setAdding] = useState(false);
  return (
    <EmojiPicker
      // One added makes the picker anew (`key`), not the place it is added in: its name's field, still at it.
      key={adding ? 'adding' : key}
      resolveEmojiData={resolve}
      onEmojiSelect={({ emoji }) => onPick(emoji)}
      className="w-full"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !adding) return;
        event.preventDefault();
        event.stopPropagation();
        setAdding(false);
      }}
    >
      {adding ? (
        <div className="min-h-0 flex-1 p-2">
          <AddEmoji workspaceId={workspace.id} onClose={() => setAdding(false)} onNotify={notify} />
        </div>
      ) : (
        <>
          <EmojiPickerSearch
            autoFocus
            aria-label={t('Emoji suchen')}
            placeholder={t('Emoji suchen …')}
          />
          <EmojiPickerContent />
        </>
      )}
      <EmojiPickerFooter note={adding ? t('Eigenes Emoji hinzufügen') : undefined}>
        <AddOwnEmoji adding={adding} onChange={setAdding} />
      </EmojiPickerFooter>
    </EmojiPicker>
  );
}
