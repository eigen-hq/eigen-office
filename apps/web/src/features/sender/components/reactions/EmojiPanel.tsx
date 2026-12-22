import { useMemo } from 'react';
import { defaultEmojiDataResolver, type EmojiDataResolver } from 'frimousse';
import {
  EmojiPicker,
  EmojiPickerContent,
  EmojiPickerFooter,
  EmojiPickerSearch,
} from '@/components/ui/emoji-picker';
import { Button } from '@/components/ui/button';
import { useOwnEmoji } from '@/lib/workspace-emoji';
import { PlusIcon } from '@phosphor-icons/react';

/** The own ones' category: before all of the system's (0 and up). */
const OWN = -1;

/**
 * All emoji, searched by their German names – loaded once one opens it (`EmojiPopover`). `own`:
 * the workspace's first, picked as `:name:`.
 */
export default function EmojiPanel({
  own,
  onPick,
  onAdd,
}: {
  own: boolean;
  onPick: (emoji: string) => void;
  /** To where the workspace's own are added. */
  onAdd: () => void;
}) {
  const { urls, canAdd } = useOwnEmoji();
  const names = own ? [...urls.keys()].join(' ') : '';
  const resolve = useMemo<EmojiDataResolver>(
    () => async (locale, options) => {
      const data = await defaultEmojiDataResolver(locale, options);
      if (!names) return data;
      return {
        ...data,
        categories: [{ index: OWN, label: 'Eigene' }, ...data.categories],
        emojis: [
          ...names.split(' ').map((name) => ({
            emoji: `:${name}:`,
            category: OWN,
            version: 0,
            label: name,
            tags: [],
          })),
          ...data.emojis,
        ],
      };
    },
    [names],
  );
  return (
    // Its data is read once as it opens: other own ones, a new picker.
    <EmojiPicker
      key={names}
      resolveEmojiData={resolve}
      onEmojiSelect={({ emoji }) => onPick(emoji)}
    >
      <EmojiPickerSearch autoFocus aria-label="Emoji suchen" placeholder="Emoji suchen …" />
      <EmojiPickerContent />
      <EmojiPickerFooter>
        {own && canAdd && (
          <Button
            onPress={onAdd}
            variant="ghost"
            size="icon-sm"
            className="ml-auto"
            aria-label="Eigenes Emoji hinzufügen"
            title="Eigenes Emoji hinzufügen"
          >
            <PlusIcon />
          </Button>
        )}
      </EmojiPickerFooter>
    </EmojiPicker>
  );
}
