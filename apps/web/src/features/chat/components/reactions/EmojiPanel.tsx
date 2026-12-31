import {
  EmojiPicker,
  EmojiPickerContent,
  EmojiPickerFooter,
  EmojiPickerSearch,
} from '@/components/ui/emoji-picker';
import { t } from '@/lib/i18n';
import { AddOwnEmoji } from './AddOwnEmoji';
import { useEmojiData } from './emoji-data';

/**
 * All emoji, the workspace's own first, searched by their German names – loaded once one opens it
 * (`EmojiPopover`).
 */
export default function EmojiPanel({
  onPick,
  onLeave,
}: {
  onPick: (emoji: string) => void;
  /** On the way to where the workspace's own are added. */
  onLeave: () => void;
}) {
  const { key, resolve } = useEmojiData({ own: true, parted: true });
  return (
    <EmojiPicker key={key} resolveEmojiData={resolve} onEmojiSelect={({ emoji }) => onPick(emoji)}>
      <EmojiPickerSearch
        autoFocus
        aria-label={t('Emoji suchen')}
        placeholder={t('Emoji suchen …')}
      />
      <EmojiPickerContent />
      <EmojiPickerFooter>
        <AddOwnEmoji onLeave={onLeave} />
      </EmojiPickerFooter>
    </EmojiPicker>
  );
}
