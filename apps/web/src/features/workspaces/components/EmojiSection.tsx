import { useState } from 'react';
import {
  emojiNameOf,
  isEmojiName,
  MAX_EMOJI_NAME,
  type Workspace,
  type WorkspaceEmoji,
} from '@slider/shared';
import { useAddWorkspaceEmoji, useDeleteWorkspaceEmoji, useWorkspaceEmoji } from '@/lib/api';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { SettingGroup, SettingRow, SettingValue } from '@/components/setting-rows';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field';
import { FileTrigger } from '@/components/ui/file-trigger';
import { Input } from '@/components/ui/input';
import { TextField } from '@/components/ui/text-field';
import { type ShowToast } from '@/lib/toast';
import { TrashIcon, UploadSimpleIcon } from '@phosphor-icons/react';
import { EMOJI_PICTURES } from '../lib/emoji-pictures';
import { atLeast } from '../lib/roles';

/**
 * „Emoji“: the workspace's own, for messages and reactions. Members add a picture under a name;
 * whoever added one, or an admin, deletes it.
 */
export function EmojiSection({
  workspace,
  onNotify,
}: {
  workspace: Workspace;
  onNotify: ShowToast;
}) {
  const list = useWorkspaceEmoji(workspace.id);
  const [picked, setPicked] = useState<{ picture: File; preview: string } | null>(null);
  const [deleting, setDeleting] = useState<WorkspaceEmoji | null>(null);

  return (
    <SettingGroup id="emoji" title="Emoji">
      {atLeast(workspace.role, 'member') && (
        <SettingRow
          label="Eigenes Emoji"
          hint="Ein Bild für alle im Workspace, in Nachrichten und als Reaktion. Ein bewegtes GIF steht still."
        >
          {picked ? (
            <NewEmoji
              workspaceId={workspace.id}
              {...picked}
              onClose={() => {
                URL.revokeObjectURL(picked.preview);
                setPicked(null);
              }}
              onNotify={onNotify}
            />
          ) : (
            <FileTrigger
              accept={EMOJI_PICTURES}
              onFiles={([file]) =>
                file && setPicked({ picture: file, preview: URL.createObjectURL(file) })
              }
            >
              <Button variant="outline">
                <UploadSimpleIcon data-icon="inline-start" />
                Hochladen
              </Button>
            </FileTrigger>
          )}
        </SettingRow>
      )}
      {list.isLoadingError && <FieldError>{list.error.message}</FieldError>}
      {list.data?.map((emoji) => (
        <SettingRow
          key={emoji.name}
          words={emoji.name}
          label={
            <>
              <img src={emoji.url} alt="" draggable={false} className="size-5 object-contain" />
              <span className="truncate">{`:${emoji.name}:`}</span>
            </>
          }
        >
          <div className="flex min-w-0 items-center gap-2">
            {emoji.by && <SettingValue>{emoji.by}</SettingValue>}
            {emoji.canDelete && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={`:${emoji.name}: löschen`}
                title="Löschen"
                onPress={() => setDeleting(emoji)}
              >
                <TrashIcon />
              </Button>
            )}
          </div>
        </SettingRow>
      ))}
      {deleting && (
        <DeleteEmoji
          workspaceId={workspace.id}
          emoji={deleting}
          onClose={() => setDeleting(null)}
          onNotify={onNotify}
        />
      )}
    </SettingGroup>
  );
}

/** „Emoji löschen?“ – here and in „Bibliothek“. */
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
