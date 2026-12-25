import type { Author } from '@slider/shared';
import { useRef, useState } from 'react';
import { useDeletePicture, useMePicture, useSetPicture } from '@/lib/api';
import { authorPicture } from '@/lib/author-picture';
import { drawCrop, loadPicture } from '@/lib/image-crop';
import { CropPanel } from '@/components/crop-panel';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { FileTrigger } from '@/components/ui/file-trigger';
import { type ShowToast } from '@/lib/toast';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { SettingHero } from '@/components/settings';
import { TrashIcon, UploadSimpleIcon } from '@phosphor-icons/react';

/** Width and height a photo is sent at – the server draws the kept picture smaller still. */
const PHOTO_SIDE = 1024;

const message = (error: unknown) =>
  error instanceof Error && error.message ? error.message : 'Das ging nicht.';

/**
 * Who one is, at the top of „Konto“, with one's own picture – shown wherever one's avatar is:
 * „Hochladen“, its square chosen in the side panel first (`CropPanel`).
 */
export function ProfilePicture({
  author,
  name,
  detail,
  onNotify,
}: {
  author: Author;
  name: string;
  /** Under the name: the address one is signed in with. */
  detail: string;
  onNotify: ShowToast;
}) {
  const own = useMePicture();
  const setPicture = useSetPicture();
  const deletePicture = useDeletePicture();
  const [deleting, setDeleting] = useState(false);
  const uploadButton = useRef<HTMLButtonElement>(null);

  // `mutateAsync`: cut and left for another page at once, a refusal is still said.
  const keep = (picture: Blob) =>
    void setPicture
      .mutateAsync(picture)
      .catch((error: unknown) => onNotify(message(error), 'danger'));

  // A picked file is cut to its square in the side panel first (`CropPanel`), then goes up.
  const [cutting, setCutting] = useState<HTMLImageElement | null>(null);
  const picked = async (file: File | undefined) => {
    if (!file) return;
    try {
      setCutting(await loadPicture(file));
    } catch (error) {
      onNotify(message(error), 'danger');
    }
  };
  const stopCutting = (image: HTMLImageElement) => {
    URL.revokeObjectURL(image.src);
    setCutting(null);
  };

  const url = own.data?.url ?? undefined;
  const busy = setPicture.isPending || deletePicture.isPending;

  return (
    <>
      <SettingHero
        words={`Profil Bild Avatar Foto Name E-Mail ${name} ${detail}`}
        src={url ?? authorPicture(author)}
        onPicture={busy ? undefined : () => uploadButton.current?.click()}
        name={<span className="truncate">{name}</span>}
        line={detail}
      >
        <FileTrigger accept={['image/*']} onFiles={([file]) => void picked(file)}>
          <Button
            ref={uploadButton}
            variant="outline"
            isPending={setPicture.isPending}
            isDisabled={busy}
          >
            {setPicture.isPending ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <UploadSimpleIcon data-icon="inline-start" />
            )}
            {url ? 'Bild ersetzen' : 'Bild hochladen'}
          </Button>
        </FileTrigger>
        {url && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Bild löschen"
            title="Bild löschen"
            isDisabled={busy}
            onPress={() => setDeleting(true)}
          >
            <TrashIcon />
          </Button>
        )}
      </SettingHero>

      <CropPanel
        title="Bild zuschneiden"
        image={cutting}
        round
        cover
        returnFocusTo={uploadButton}
        preview={(picture) =>
          ([64, 32, 24] as const).map((size) => (
            <span
              key={size}
              className="shrink-0 overflow-hidden rounded-full bg-muted"
              style={{ width: size, height: size }}
            >
              {picture}
            </span>
          ))
        }
        onApply={(crop) => {
          if (!cutting) return;
          setCutting(null);
          drawCrop(cutting, crop, PHOTO_SIDE, 'image/jpeg')
            .then(keep, (error: unknown) => onNotify(message(error), 'danger'))
            .finally(() => URL.revokeObjectURL(cutting.src));
        }}
        onClose={() => cutting && stopCutting(cutting)}
      />

      {deleting && (
        <ConfirmDialog
          onClose={() => setDeleting(false)}
          title="Bild löschen?"
          description="Dein Avatar zeigt dann wieder das Bild, das zu deinem Namen gehört."
          confirmLabel="Löschen"
          confirmIcon={TrashIcon}
          pending={deletePicture.isPending}
          error={deletePicture.error?.message}
          onConfirm={() => deletePicture.mutate(undefined, { onSuccess: () => setDeleting(false) })}
        />
      )}
    </>
  );
}
