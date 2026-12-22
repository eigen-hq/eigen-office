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
import { SettingGroup, SettingRow, useSettingHit } from '@/components/settings';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field';
import { FileTrigger } from '@/components/ui/file-trigger';
import { Input } from '@/components/ui/input';
import { TextField } from '@/components/ui/text-field';
import { type ShowToast } from '@/lib/toast';
import { PlusIcon, TrashIcon } from '@phosphor-icons/react';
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
    <SettingGroup
      id="emoji"
      title="Emoji"
      named={false}
      note="Für Nachrichten und Reaktionen. Bewegte GIFs stehen still."
    >
      {picked && (
        <SettingRow label="Neu">
          <NewEmoji
            workspaceId={workspace.id}
            {...picked}
            onClose={() => {
              URL.revokeObjectURL(picked.preview);
              setPicked(null);
            }}
            onNotify={onNotify}
          />
        </SettingRow>
      )}
      {list.isLoadingError && <FieldError className="px-2">{list.error.message}</FieldError>}
      <div className={EMOJI_TILES}>
        {atLeast(workspace.role, 'member') && !picked && (
          <FileTrigger
            accept={EMOJI_PICTURES}
            onFiles={([file]) =>
              file && setPicked({ picture: file, preview: URL.createObjectURL(file) })
            }
          >
            <Button
              variant="ghost"
              aria-label="Eigenes Emoji hochladen"
              className={`${EMOJI_TILE} font-normal text-muted-foreground`}
            >
              <PlusIcon className="size-8" />
              <span>Hochladen</span>
            </Button>
          </FileTrigger>
        )}
        {list.data?.map((emoji) => (
          <EmojiTile key={emoji.name} emoji={emoji} onDelete={() => setDeleting(emoji)} />
        ))}
      </div>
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

/** Tiles two rows high, on the row grid, as many beside each other as there is room for. */
const EMOJI_TILES = 'grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-1';
const EMOJI_TILE = 'relative flex h-17 min-w-0 flex-col items-center justify-center gap-1 px-2';

/** One of them: its picture over its name; deleting waits in its corner. */
function EmojiTile({ emoji, onDelete }: { emoji: WorkspaceEmoji; onDelete: () => void }) {
  if (!useSettingHit(emoji.name)) return null;
  const name = `:${emoji.name}:`;
  return (
    <div
      data-setting-row=""
      title={emoji.by ? `${name} von ${emoji.by}` : name}
      className={`group ${EMOJI_TILE}`}
    >
      <img src={emoji.url} alt="" draggable={false} className="size-8 object-contain" />
      <span className="max-w-full truncate text-sm text-muted-foreground">{name}</span>
      {emoji.canDelete && (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={`${name} löschen`}
          title="Löschen"
          className="absolute top-0 right-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
          onPress={onDelete}
        >
          <TrashIcon />
        </Button>
      )}
    </div>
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
