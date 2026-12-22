import {
  EmojiPicker,
  EmojiPickerContent,
  EmojiPickerFooter,
  EmojiPickerSearch,
} from '@/components/ui/emoji-picker';

/** All emoji, searched by their German names – loaded once one opens it (`EmojiPopover`). */
export default function EmojiPanel({ onPick }: { onPick: (emoji: string) => void }) {
  return (
    <EmojiPicker onEmojiSelect={({ emoji }) => onPick(emoji)}>
      <EmojiPickerSearch autoFocus aria-label="Emoji suchen" placeholder="Emoji suchen …" />
      <EmojiPickerContent />
      <EmojiPickerFooter />
    </EmojiPicker>
  );
}
