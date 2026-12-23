import { useState } from 'react';
import { emojiNameOf, isEmojiName, MAX_EMOJI_NAME, type WorkspaceEmoji } from '@slider/shared';
import { useAddWorkspaceEmoji, useDeleteWorkspaceEmoji } from '@/lib/api';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TextField } from '@/components/ui/text-field';
import { type ShowToast } from '@/lib/toast';
import { TrashIcon } from '@phosphor-icons/react';

/** „Emoji löschen?“ – in „Bibliothek“, the one place for the workspace's own. */
export function DeleteEmoji({
  workspaceId,
  emoji,
  onClose,
  onNotify,
}: {
  workspaceId: string;
  emoji: WorkspaceEmoji;
  onClose: () => void;
  onNotify: ShowToast;
}) {
  const remove = useDeleteWorkspaceEmoji(workspaceId);
  return (
    <ConfirmDialog
      title={`Emoji „:${emoji.name}:“ löschen?`}
      description="Reaktionen damit verschwinden, in Nachrichten steht dann nur noch sein Name."
      confirmLabel="Löschen"
      confirmIcon={TrashIcon}
      onClose={onClose}
      onConfirm={() => {
        remove.mutate(emoji.name, { onError: (error) => onNotify(error.message, 'danger') });
        onClose();
      }}
    />
  );
}

/** The picture picked, and the name it gets – first the file's. */
export function NewEmoji({
  workspaceId,
  picture,
  preview,
  onClose,
  onNotify,
}: {
  workspaceId: string;
  picture: File;
  preview: string;
  onClose: () => void;
  onNotify: ShowToast;
}) {
  const [typed, setTyped] = useState(() => emojiNameOf(picture.name.replace(/\.[^.]+$/, '')));
  const add = useAddWorkspaceEmoji(workspaceId);
  // Capitals and spaces are put right, not refused.
  const name = emojiNameOf(typed);

  return (
    <form
      noValidate
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!isEmojiName(name) || add.isPending) return;
        add.mutate(
          { name, picture },
          { onSuccess: onClose, onError: (error) => onNotify(error.message, 'danger') },
        );
      }}
    >
      <img src={preview} alt="" className="size-5 object-contain" />
      <TextField aria-label="Name des Emoji" value={typed} onChange={setTyped} autoFocus>
        <Input maxLength={MAX_EMOJI_NAME} placeholder="Name" />
      </TextField>
      <Button type="submit" isDisabled={!isEmojiName(name) || add.isPending}>
        Hinzufügen
      </Button>
      <Button variant="ghost" onPress={onClose}>
        Abbrechen
      </Button>
    </form>
  );
}
