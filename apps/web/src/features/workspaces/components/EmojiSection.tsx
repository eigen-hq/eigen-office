import { useState } from 'react';
import { emojiNameOf, isEmojiName, MAX_EMOJI_NAME, type WorkspaceEmoji } from '@slider/shared';
import { useAddWorkspaceEmoji, useDeleteWorkspaceEmoji } from '@/lib/api';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TextField } from '@/components/ui/text-field';
import { type ShowToast } from '@/lib/toast';
import { TrashIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** „Emoji löschen?“ – in „Bibliothek“, the one place for the workspace's own. */
export function DeleteEmoji({
  workspaceId,
  emojis,
  onClose,
  onNotify,
}: {
  workspaceId: string;
  emojis: readonly WorkspaceEmoji[];
  onClose: () => void;
  onNotify: ShowToast;
}) {
  const remove = useDeleteWorkspaceEmoji(workspaceId);
  return (
    <ConfirmDialog
      title={
        emojis.length === 1
          ? t('Emoji „:{{name}}:“ löschen?', { name: emojis[0]?.name })
          : t('{{emojis}} Emojis löschen?', { emojis: emojis.length })
      }
      description={t(
        'Reaktionen damit verschwinden, in Nachrichten steht dann nur noch {{value}} Name.',
        { value: emojis.length === 1 ? t('sein') : t('ihr') },
      )}
      confirmLabel={t('Löschen')}
      confirmIcon={TrashIcon}
      onClose={onClose}
      onConfirm={() => {
        // Each one refused says so (`mutate`'s own callbacks come for the last alone).
        for (const { name } of emojis)
          void remove.mutateAsync(name).catch((error: Error) => onNotify(error.message, 'danger'));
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
      <TextField aria-label={t('Name des Emoji')} value={typed} onChange={setTyped} autoFocus>
        <Input maxLength={MAX_EMOJI_NAME} placeholder={t('Name')} />
      </TextField>
      <Button type="submit" isDisabled={!isEmojiName(name) || add.isPending}>
        {t('Hinzufügen')}
      </Button>
      <Button variant="ghost" onPress={onClose}>
        {t('Abbrechen')}
      </Button>
    </form>
  );
}
