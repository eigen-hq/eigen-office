import type { Author } from '@slider/shared';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { makeProfessionalPicture, useDeletePicture, useMePicture, useSetPicture } from '@/lib/api';
import { authorPicture } from '@/lib/author-picture';
import { drawCrop, loadPicture } from '@/lib/image-crop';
import { CropPanel } from '@/components/crop-panel';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { FileTrigger } from '@/components/ui/file-trigger';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { type ShowToast } from '@/lib/toast';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { SettingHero } from '@/components/settings';
import {
  ArrowClockwiseIcon,
  CameraIcon,
  CheckIcon,
  SparkleIcon,
  TrashIcon,
  UploadSimpleIcon,
} from '@phosphor-icons/react';

/** Width and height a photo is sent at – the server draws the kept picture smaller still. */
const PHOTO_SIDE = 1024;
/** What one wishes for when nothing else is typed – the frame round it is the server's. */
const DEFAULT_WISH = 'Professionelles Bild';

/** The middle square of `source`, `PHOTO_SIDE` wide, as a JPEG – mirrored like the camera's view. */
async function squarePhoto(
  source: CanvasImageSource,
  width: number,
  height: number,
  mirrored = false,
): Promise<Blob> {
  const side = Math.min(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.min(PHOTO_SIDE, side);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Das Bild ließ sich nicht zeichnen.');
  if (mirrored) {
    context.translate(canvas.width, 0);
    context.scale(-1, 1);
  }
  context.drawImage(
    source,
    (width - side) / 2,
    (height - side) / 2,
    side,
    side,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.92));
  if (!blob) throw new Error('Das Bild ließ sich nicht zeichnen.');
  return blob;
}

/** Why the camera could not be had, as the calls say it. */
function cameraRefusal(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'Kein Zugriff auf die Kamera – erlaube es in den Einstellungen des Browsers.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Keine Kamera gefunden.';
  if (name === 'NotReadableError')
    return 'Die Kamera wird gerade von einem anderen Programm benutzt.';
  return 'Die Kamera ließ sich nicht starten.';
}

const message = (error: unknown) =>
  error instanceof Error && error.message ? error.message : 'Das ging nicht.';

/** „Profibild mit KI“ under the row: camera, the photo with a wish, the portrait – taken or not. */
type Step =
  | { kind: 'camera' }
  | { kind: 'photo'; photo: Blob }
  | { kind: 'making'; photo: Blob }
  | { kind: 'made'; photo: Blob; made: Blob };

/**
 * Who one is, at the top of „Konto“, with one's own picture – shown wherever one's avatar is: „Hochladen“ (its
 * square chosen in the side panel first, `CropPanel` – as a photo picked for the AI), or
 * „Profibild mit KI“ – the camera opens in the page, the photo goes to the image model with a wish
 * („Professionelles Bild“), the portrait shows beside it and is kept only with „Übernehmen“. The
 * AI only where a workspace's image model goes after a photo (`MePicture.ai`).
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
  const [step, setStep] = useState<Step | null>(null);
  const [wish, setWish] = useState(DEFAULT_WISH);
  const uploadButton = useRef<HTMLButtonElement>(null);
  const making = useRef<AbortController | null>(null);
  useEffect(() => () => making.current?.abort(), []);

  // `mutateAsync`: cut and left for another page at once, a refusal is still said.
  const keep = (picture: Blob, after?: () => void) =>
    void setPicture.mutateAsync(picture).then(
      () => after?.(),
      (error: unknown) => onNotify(message(error), 'danger'),
    );

  // A picked file is cut to its square in the side panel first (`CropPanel`), then goes on.
  const [cutting, setCutting] = useState<{
    image: HTMLImageElement;
    next: (square: Blob) => void;
  } | null>(null);
  const picked = async (file: File | undefined, next: (square: Blob) => void) => {
    if (!file) return;
    try {
      setCutting({ image: await loadPicture(file), next });
    } catch (error) {
      onNotify(message(error), 'danger');
    }
  };
  const stopCutting = (image: HTMLImageElement) => {
    URL.revokeObjectURL(image.src);
    setCutting(null);
  };

  const make = (photo: Blob) => {
    making.current?.abort();
    const controller = new AbortController();
    making.current = controller;
    setStep({ kind: 'making', photo });
    makeProfessionalPicture(photo, wish.trim() || DEFAULT_WISH, controller.signal).then(
      (made) => {
        if (!controller.signal.aborted) setStep({ kind: 'made', photo, made });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setStep({ kind: 'photo', photo });
        onNotify(message(error), 'danger');
      },
    );
  };

  const cancel = () => {
    making.current?.abort();
    setStep(null);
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
        <FileTrigger
          accept={['image/*']}
          onFiles={([file]) => void picked(file, (square) => keep(square))}
        >
          <Button
            ref={uploadButton}
            variant="outline"
            isPending={setPicture.isPending && step === null}
            isDisabled={busy}
          >
            {setPicture.isPending && step === null ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <UploadSimpleIcon data-icon="inline-start" />
            )}
            {url ? 'Bild ersetzen' : 'Bild hochladen'}
          </Button>
        </FileTrigger>
        {own.data?.ai && step === null && (
          <Button variant="ghost" isDisabled={busy} onPress={() => setStep({ kind: 'camera' })}>
            <SparkleIcon data-icon="inline-start" />
            Mit KI
          </Button>
        )}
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
        image={cutting?.image ?? null}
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
          const { image, next } = cutting;
          setCutting(null);
          drawCrop(image, crop, PHOTO_SIDE, 'image/jpeg')
            .then(next, (error: unknown) => onNotify(message(error), 'danger'))
            .finally(() => URL.revokeObjectURL(image.src));
        }}
        onClose={() => cutting && stopCutting(cutting.image)}
      />

      {step?.kind === 'camera' && (
        <CameraShot
          onShot={(photo) => setStep({ kind: 'photo', photo })}
          onPickFile={(file) =>
            // Cut by pressing the camera's „Abbrechen“: called off it stays.
            void picked(file, (photo) =>
              setStep((now) => (now?.kind === 'camera' ? { kind: 'photo', photo } : now)),
            )
          }
          onCancel={cancel}
          onRefused={(why) => {
            setStep(null);
            onNotify(why, 'danger');
          }}
        />
      )}

      {(step?.kind === 'photo' || step?.kind === 'making') && (
        <div className="flex flex-col gap-3 px-2">
          <div className="flex flex-wrap items-start gap-4">
            <Square blob={step.photo} label="Dein Foto" />
            {step.kind === 'making' && (
              <div className="flex size-48 flex-col items-center justify-center gap-2 rounded-xl bg-muted text-sm text-muted-foreground">
                <Spinner />
                Die KI macht dein Bild …
              </div>
            )}
          </div>
          <form
            className="flex max-w-xl flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (step.kind === 'photo') make(step.photo);
            }}
          >
            <TextField
              value={wish}
              isDisabled={step.kind === 'making'}
              onChange={setWish}
              className="flex-1"
            >
              <Label>Wie soll es werden?</Label>
              <Input maxLength={300} />
            </TextField>
            <Button type="submit" size="lg" isDisabled={step.kind === 'making'}>
              <SparkleIcon data-icon="inline-start" />
              Profibild machen
            </Button>
          </form>
          <div className="flex gap-2">
            <Button
              variant="ghost"
              onPress={() => {
                making.current?.abort();
                setStep({ kind: 'camera' });
              }}
            >
              Neues Foto
              <CameraIcon data-icon="inline-end" />
            </Button>
            <Button variant="ghost" onPress={cancel}>
              Abbrechen
            </Button>
          </div>
        </div>
      )}

      {step?.kind === 'made' && (
        <div className="flex flex-col gap-3 px-2">
          <div className="flex flex-wrap items-start gap-4">
            <Square blob={step.photo} label="Dein Foto" />
            <Square blob={step.made} label="Profibild" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              isPending={setPicture.isPending}
              isDisabled={setPicture.isPending}
              onPress={() => keep(step.made, () => setStep(null))}
            >
              {setPicture.isPending ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <CheckIcon data-icon="inline-start" />
              )}
              Übernehmen
            </Button>
            <Button
              variant="outline"
              isDisabled={setPicture.isPending}
              onPress={() => make(step.photo)}
            >
              <ArrowClockwiseIcon data-icon="inline-start" />
              Nochmal
            </Button>
            <Button variant="ghost" isDisabled={setPicture.isPending} onPress={cancel}>
              Abbrechen
            </Button>
          </div>
        </div>
      )}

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

/** A photo or picture, square, with what it is under it. */
function Square({ blob, label }: { blob: Blob; label: string }) {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  return (
    <figure className="flex flex-col gap-1.5">
      <img
        src={url}
        alt={label}
        // Once drawn it stays shown: the link is let go then.
        onLoad={() => URL.revokeObjectURL(url)}
        className="size-48 rounded-xl bg-muted object-cover"
      />
      <figcaption className="text-xs text-muted-foreground">{label}</figcaption>
    </figure>
  );
}

/** The camera's view in the page, mirrored as in a mirror; „Foto machen“ takes its middle square. */
function CameraShot({
  onShot,
  onPickFile,
  onCancel,
  onRefused,
}: {
  onShot: (photo: Blob) => void;
  onPickFile: (file: File) => void;
  onCancel: () => void;
  onRefused: (why: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const refuse = useEffectEvent(onRefused);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let gone = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      refuse('Dieser Browser kann keine Kamera zeigen.');
      return;
    }
    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 1280 } },
        audio: false,
      })
      .then(
        (got) => {
          if (gone) return got.getTracks().forEach((track) => track.stop());
          stream = got;
          if (video.current) video.current.srcObject = got;
        },
        (error: unknown) => {
          if (!gone) refuse(cameraRefusal(error));
        },
      );
    // Off whenever the view goes: a shot, „Abbrechen“, leaving the page.
    return () => {
      gone = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const shoot = async () => {
    const view = video.current;
    if (!view || !view.videoWidth) return;
    try {
      onShot(await squarePhoto(view, view.videoWidth, view.videoHeight, true));
    } catch (error) {
      onRefused(message(error));
    }
  };

  return (
    <div className="flex flex-col gap-3 px-2">
      <div className="relative size-64 overflow-hidden rounded-xl bg-muted">
        <video
          ref={video}
          autoPlay
          playsInline
          muted
          onLoadedData={() => setReady(true)}
          className="size-full -scale-x-100 object-cover"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button isDisabled={!ready} onPress={() => void shoot()}>
          <CameraIcon data-icon="inline-start" />
          Foto machen
        </Button>
        <FileTrigger accept={['image/*']} onFiles={([file]) => file && onPickFile(file)}>
          <Button variant="ghost">
            <UploadSimpleIcon data-icon="inline-start" />
            Foto auswählen
          </Button>
        </FileTrigger>
        <Button variant="ghost" onPress={onCancel}>
          Abbrechen
        </Button>
      </div>
    </div>
  );
}
