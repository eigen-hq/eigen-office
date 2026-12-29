import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  API_PREFIX,
  CLOUD_FOLDER_TYPE,
  cloudFileType,
  cloudPaths,
  isCloudReference,
  isAudioAttachment,
  isPictureAttachment,
  isVideoAttachment,
  type Attachment,
} from '@slider/shared';
import { attachmentUrl, useSoundFile } from '@/lib/api';
import { api } from '@/lib/api-client';
import { AudioPlayer } from './media/MediaPlayer';
import { useActiveWorkspace } from '@/features/workspaces';
import { APP_NAME } from '@/lib/app';
import { formatFileSize } from '@/lib/format';
import { cn } from '@/lib/utils';
import { PageStrip } from '@/components/page-strip';
import type { Attachments, FieldAttachment } from './useAttachments';
import { referenceRoute } from './useFileDrop';
import { Button } from '@/components/ui/button';
import { FileTrigger } from '@/components/ui/file-trigger';
import { Dialog, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FieldError } from '@/components/ui/field';
import { Badge } from '@/components/ui/badge';
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Tag, TagGroup, TagList } from '@/components/ui/tag-group';
import { FilesIcon, FolderIcon, ImageIcon, PaperclipIcon, XIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';
import { showToast } from '@/lib/toast';

/** A file's chip symbol: a Cloud folder or file pointed to, else the clip. */
const chipIcon = (one: Pick<Attachment, 'type' | 'nodeId'>) =>
  !isCloudReference(one) ? PaperclipIcon : one.type === CLOUD_FOLDER_TYPE ? FolderIcon : FilesIcon;

/** The ✕ of a sent file: it waits for hover (always on a phone) – in a picture's corner. */
const OFF_ON_HOVER =
  'opacity-0 group-hover/thumb:opacity-100 focus-visible:opacity-100 max-sm:opacity-100';
const OFF_ON_PICTURE_CLASS = cn('absolute top-0 right-0', OFF_ON_HOVER);

/**
 * The clip of a field: picks files – pasting into the field works too. The focus stays in the
 * field.
 */
export function AttachButton({
  files,
  size = 'icon-sm',
}: {
  files: Attachments;
  /** `icon` among a panel's tools. */
  size?: 'icon' | 'icon-sm';
}) {
  if (!files.enabled) return null;
  return (
    // Never disabled, not even at the limit: a disabled input inside shadcn's `InputGroup` dims
    // the whole field. Past the limit `files.add` refuses with its toast.
    <FileTrigger multiple onFiles={files.add}>
      <Button
        aria-label={t('Datei anhängen')}
        title={t('Dateien anhängen – oder direkt ins Textfeld einfügen')}
        size={size}
        onPointerDown={(event) => event.preventDefault()}
        variant="ghost"
      >
        <PaperclipIcon />
      </Button>
    </FileTrigger>
  );
}

/**
 * Over a conversation while files are dragged onto it (`useFileDrop`): where letting go puts them
 * on the message – as over a mail being written. Its box needs `relative` (or another position).
 */
export function FileDropHint() {
  return (
    // shadcn's empty state as it ships, its dashed outline drawn (as shadcn's outline example).
    <Empty className="pointer-events-none absolute inset-0 z-20 border bg-background">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <PaperclipIcon />
        </EmptyMedia>
        <EmptyTitle>{t('Zum Anhängen loslassen')}</EmptyTitle>
      </EmptyHeader>
    </Empty>
  );
}

/** A picture or video put on a field that can be shown: from the file itself, else as it is up. */
const pictureOf = (one: FieldAttachment): string | null =>
  (isPictureAttachment(one.type) || isVideoAttachment(one.type)) &&
  !(one.attachment && isCloudReference(one.attachment))
    ? (one.preview ?? (one.attachment && attachmentUrl(one.attachment.id)))
    : null;

/** Whether it stands among the field's pictures (`AttachmentPictures`), not its chips. */
// eslint-disable-next-line react-refresh/only-export-components -- read beside the parts
export const hasPicture = (one: FieldAttachment) => pictureOf(one) !== null;

/**
 * The pictures and videos on a message being written, small and a row high, in the row at the field
 * (`Composer`; the user, 2026-12-28): a press shows one large before it is sent, its ✕ takes it off.
 * One on its way up is covered as far as it still has to go.
 */
export function AttachmentPictures({
  files,
  className,
}: {
  files: Attachments;
  className?: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  // Its key changes once it is up (`useAttachments`): the preview stays the same.
  const large = files.items.find((one) => open !== null && pictureOf(one) === open);
  const draw = (one: FieldAttachment, src: string, whole: boolean) => {
    const box = whole
      ? 'max-h-[70dvh] w-full rounded-lg object-contain'
      : 'absolute inset-0 size-full object-cover';
    return isPictureAttachment(one.type) ? (
      <img src={src} alt={whole ? one.name : ''} className={box} />
    ) : (
      <video
        aria-label={whole ? one.name : undefined}
        // Safari draws no first frame for `metadata` alone; a start just past 0 makes it.
        src={`${src}#t=0.001`}
        controls={whole}
        muted={!whole}
        playsInline
        preload="metadata"
        className={box}
      />
    );
  };
  return (
    <>
      <ul aria-label={t('Bilder')} className={cn('flex items-center gap-1', className)}>
        {files.items.map((one) => {
          const src = pictureOf(one);
          if (!src) return null;
          return (
            <li key={one.key} className="flex shrink-0 items-center">
              <Button
                aria-label={t('{{name}} ansehen', { name: one.name })}
                title={one.name}
                aria-busy={one.progress !== null || undefined}
                size="icon"
                variant="secondary"
                className="relative overflow-hidden"
                onPress={() => setOpen(src)}
              >
                {draw(one, src, false)}
                {one.progress !== null && (
                  <span
                    aria-hidden
                    style={{ width: `${Math.round((1 - one.progress) * 100)}%` }}
                    className="absolute inset-y-0 right-0 bg-background/60"
                  />
                )}
              </Button>
              <Button
                aria-label={t('{{name}} löschen', { name: one.name })}
                title={t('Löschen')}
                size="icon-xs"
                variant="ghost"
                onPress={() => files.remove(one.key)}
              >
                <XIcon />
              </Button>
            </li>
          );
        })}
      </ul>
      {large && open && (
        <Dialog
          isOpen
          onOpenChange={(next) => {
            if (!next) setOpen(null);
          }}
          className="sm:max-w-[min(56rem,calc(100%-2rem))]"
        >
          <DialogHeader className="min-w-0">
            <DialogTitle className="truncate pr-8">{large.name}</DialogTitle>
          </DialogHeader>
          {draw(large, open, true)}
        </Dialog>
      )}
    </>
  );
}

/**
 * The files on a field being written, under its words, as shadcn's chips that wrap (`Tag`, its ✕
 * removes – as a mail's, `MailUploads`): each with its size; one on its way up fills as it goes
 * (✕ stops it). `pictures={false}`: those stand elsewhere (`AttachmentPictures`).
 */
export function AttachmentChips({
  files,
  pictures = true,
}: {
  files: Attachments;
  pictures?: boolean;
}) {
  const items = pictures ? files.items : files.items.filter((one) => !pictureOf(one));
  if (items.length === 0 && !files.error) return null;
  const icon = (one: FieldAttachment) =>
    one.attachment
      ? chipIcon(one.attachment)
      : isPictureAttachment(one.type)
        ? ImageIcon
        : PaperclipIcon;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {items.length > 0 && (
        <TagGroup
          aria-label={t('Anhänge')}
          onRemove={(keys) => keys.forEach((key) => files.remove(String(key)))}
        >
          <TagList items={items} className="flex min-w-0 flex-wrap items-center gap-1">
            {(one) => {
              const going = one.progress !== null;
              const pointed = !!one.attachment && isCloudReference(one.attachment);
              const percent = going ? `${Math.round((one.progress ?? 0) * 100)} %` : null;
              const ChipIcon = icon(one);
              return (
                <Tag
                  id={one.key}
                  textValue={one.name}
                  aria-busy={going || undefined}
                  className="relative max-w-full min-w-0 overflow-hidden"
                >
                  {going && (
                    // How far up it is.
                    <span
                      aria-hidden
                      style={{ width: percent ?? undefined }}
                      className="absolute inset-y-0 left-0 bg-foreground/10"
                    />
                  )}
                  <ChipIcon className="relative size-3 shrink-0" />
                  <span
                    className="relative truncate"
                    title={
                      pointed
                        ? t('{{name}} – aus {{appName}}', { name: one.name, appName: APP_NAME })
                        : one.name
                    }
                  >
                    {one.name}
                  </span>
                  {(going || one.type !== CLOUD_FOLDER_TYPE) && (
                    <span className="relative shrink-0 text-muted-foreground">
                      {percent ?? formatFileSize(one.size)}
                    </span>
                  )}
                </Tag>
              );
            }}
          </TagList>
        </TagGroup>
      )}
      {files.error && <FieldError>{files.error}</FieldError>}
    </div>
  );
}

/**
 * The files of something written and sent, under its words: pictures as previews that open in
 * full, other files as chips that download; Cloud files and folders it points to as chips that
 * open them in Cloud.
 */
export function SentAttachments({
  attachments,
  className,
  onDelete,
  pages = false,
}: {
  attachments: readonly Attachment[] | undefined;
  className?: string;
  /** Where they stay on what is kept (a to-do): each with ✕ – it asks first. */
  onDelete?: (one: Attachment) => void;
  /** A document (PDF, office file) shows its pages over its chip, as in Cloud. */
  pages?: boolean;
}) {
  const workspace = useActiveWorkspace();
  if (!attachments?.length) return null;
  const off = (one: Attachment, place: 'picture' | 'beside' | 'chip') =>
    onDelete && (
      <Button
        aria-label={t('{{name}} löschen', { name: one.name })}
        title={t('Löschen')}
        variant={place === 'picture' ? 'secondary' : 'ghost'}
        size="icon-xs"
        onPress={() => onDelete(one)}
        className={cn(
          place === 'picture' && OFF_ON_PICTURE_CLASS,
          place === 'beside' && OFF_ON_HOVER,
        )}
      >
        <XIcon />
      </Button>
    );
  const pictures = attachments.filter(
    (one) => isPictureAttachment(one.type) && !isCloudReference(one),
  );
  const videos = attachments.filter((one) => isVideoAttachment(one.type) && !isCloudReference(one));
  const voices = attachments.filter((one) => isAudioAttachment(one.type) && !isCloudReference(one));
  const others = attachments.filter(
    (one) =>
      (!isPictureAttachment(one.type) &&
        !isVideoAttachment(one.type) &&
        !isAudioAttachment(one.type)) ||
      isCloudReference(one),
  );
  const documents = pages ? others.filter(hasPages) : [];
  const files = others.filter((one) => !documents.includes(one));
  // A file as shadcn's badge that is a link – into Cloud, or its download – its ✕ beside it.
  const chipOf = (one: Attachment) => {
    const inCloud = isCloudReference(one) && workspace;
    const SentIcon = inCloud ? chipIcon(one) : PaperclipIcon;
    return (
      <>
        <Badge
          variant="secondary"
          className="max-w-full min-w-0 shrink"
          title={
            inCloud
              ? t('{{name}} in {{appName}} öffnen', { name: one.name, appName: APP_NAME })
              : t('{{name}} laden', { name: one.name })
          }
          render={(props) =>
            inCloud ? (
              <Link to={referenceRoute(workspace.id, one)} {...props} />
            ) : (
              <a href={attachmentUrl(one.id, true)} download={one.name} {...props} />
            )
          }
        >
          <SentIcon data-icon="inline-start" />
          <span className="truncate">{one.name}</span>
          {one.type !== CLOUD_FOLDER_TYPE && (
            <span className="text-muted-foreground">{formatFileSize(one.size)}</span>
          )}
        </Badge>
        {off(one, 'chip')}
      </>
    );
  };
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      {pictures.length > 0 && (
        <ul aria-label={t('Bilder')} className="flex flex-wrap gap-1.5">
          {pictures.map((one) => (
            <li key={one.id} className="group/thumb relative">
              <a
                href={attachmentUrl(one.id)}
                target="_blank"
                rel="noreferrer"
                title={one.name}
                className="block rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <img
                  src={attachmentUrl(one.id)}
                  alt={one.name}
                  loading="lazy"
                  className={cn(
                    'block max-h-60 max-w-full rounded-sm bg-muted object-contain ring-1 ring-foreground/10',
                    pictures.length > 1 && 'size-28 object-cover',
                  )}
                />
              </a>
              {off(one, 'picture')}
            </li>
          ))}
        </ul>
      )}
      {videos.map((one) => (
        // Its own width, not the bubble's: that one fits its content and would grow once it loads.
        <div key={one.id} className="group/thumb relative w-md max-w-full">
          {/* Safari draws a video on its own layer, past the radius: a clipping wrapper rounds it. */}
          <div className="relative isolate overflow-hidden rounded-lg bg-background ring-1 ring-foreground/10 [transform:translateZ(0)]">
            <video
              aria-label={one.name}
              // Safari draws no first frame for `metadata` alone; a start just past 0 makes it.
              src={`${attachmentUrl(one.id)}#t=0.001`}
              controls
              playsInline
              preload="metadata"
              // Its room held before it loads: the conversation stays scrolled to its end.
              className="block aspect-video max-h-80 w-full bg-background object-contain"
            />
          </div>
          {off(one, 'picture')}
        </div>
      ))}
      {voices.map((one) => (
        <div key={one.id} className="group/thumb flex w-full max-w-xs items-center gap-1">
          <VoiceMessage one={one} />
          {off(one, 'beside')}
        </div>
      ))}
      {documents.map((one) => (
        <div key={one.id} className="flex min-w-0 flex-col items-start gap-1">
          <DocumentPages one={one} />
          <div className="flex max-w-full min-w-0 items-center gap-1">{chipOf(one)}</div>
        </div>
      ))}
      {files.length > 0 && (
        <ul aria-label={t('Dateien')} className="flex min-w-0 flex-wrap gap-1">
          {files.map((one) => (
            <li key={one.id} className="flex max-w-full min-w-0 items-center gap-1">
              {chipOf(one)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Whether a sent file may show as its pages: a PDF or an office file, not a folder. */
function hasPages(one: Attachment): boolean {
  if (one.type === CLOUD_FOLDER_TYPE) return false;
  const kind = cloudFileType(one.name, one.type);
  return kind === 'pdf' || kind === 'document' || kind === 'presentation' || kind === 'spreadsheet';
}

/** A document's preview in a message: an upright page this tall, a slide this wide at most. */
const PAGES_HEIGHT = 400;
const PAGES_WIDTH = 512;

/**
 * A recording's size (5 minutes of voice are ~3.6 MB): loaded as it shows, with its bars. A long
 * song stays flat and loads once it is pressed.
 */
const VOICE_UP_TO_BYTES = 4 * 1024 * 1024;
const VOICE_BARS = 64;

/** Its length as the browser reads it from the file's head – a recorded WebM may not say. */
function lengthOf(url: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio();
    audio.preload = 'metadata';
    const done = () => resolve(Number.isFinite(audio.duration) ? audio.duration * 1000 : 0);
    audio.addEventListener('loadedmetadata', done, { once: true });
    audio.addEventListener('error', () => resolve(0), { once: true });
    audio.src = url;
  });
}

/**
 * How long a voice message is and how loud along the way – an attachment keeps neither. Decoded
 * from its file where that is held; else (or where this browser cannot decode it) the length alone.
 */
async function voiceShape(
  url: string,
  file: File | undefined,
): Promise<{ durationMs: number; peaks: number[] }> {
  if (!file) return { durationMs: await lengthOf(url), peaks: [] };
  try {
    const bytes = await file.arrayBuffer();
    const sound = await new OfflineAudioContext(1, 1, 44_100).decodeAudioData(bytes);
    const samples = sound.getChannelData(0);
    const bars = Math.min(VOICE_BARS, samples.length);
    const levels = Array.from({ length: bars }, (_, bar) => {
      const from = Math.floor((bar * samples.length) / bars);
      const to = Math.floor(((bar + 1) * samples.length) / bars);
      let sum = 0;
      for (let at = from; at < to; at += 1) sum += (samples[at] ?? 0) ** 2;
      return Math.sqrt(sum / Math.max(1, to - from));
    });
    const loudest = Math.max(...levels, 0);
    return {
      durationMs: sound.duration * 1000,
      peaks: loudest > 0 ? levels.map((level) => Math.round((level / loudest) * 100) / 100) : [],
    };
  } catch {
    return { durationMs: await lengthOf(url), peaks: [] };
  }
}

/**
 * A voice message, played in the message (`AudioPlayer`) once its whole file is here – streamed over
 * a slow line, it stood silent at 0:00 while the button said it played. Its length and bars are read
 * from the file too; till then the bars are even.
 */
function VoiceMessage({ one }: { one: Attachment }) {
  const loadsItself = one.size <= VOICE_UP_TO_BYTES;
  const file = useSoundFile(one, loadsItself);
  const shape = useQuery({
    queryKey: ['voice-shape', one.id],
    queryFn: () => voiceShape(attachmentUrl(one.id), loadsItself ? file.data : undefined),
    enabled: !loadsItself || !!file.data,
    staleTime: Infinity,
    retry: false,
  });
  const load = async () => {
    const { isError } = await file.refetch();
    if (isError) showToast(t('Die Sprachnachricht ließ sich nicht laden.'), 'danger');
  };
  return (
    <AudioPlayer
      src={file.data ?? null}
      durationMs={shape.data?.durationMs ?? 0}
      peaks={shape.data?.peaks ?? []}
      loading={file.isFetching}
      onLoad={() => void load()}
      className="w-full"
    />
  );
}

/**
 * A sent document's pages over its chip – Cloud's preview (`PageStrip`), sized to the file's
 * pages: an upload's drawn for it (`/attachments/:id/pages`), a Cloud file's as Cloud draws it.
 * Its room is held while the server draws it; one it cannot show (not drawable, not to be seen)
 * leaves the chip alone.
 */
function DocumentPages({ one }: { one: Attachment }) {
  const base = isCloudReference(one)
    ? `/cloud/nodes/${encodeURIComponent(one.nodeId!)}`
    : `/attachments/${encodeURIComponent(one.id)}`;
  const pages = useQuery({
    queryKey: ['attachment-pages', base],
    queryFn: () => api.get<{ pages: number; ratio?: number }>(`${base}/pages`),
    staleTime: Infinity,
    retry: false,
  });
  const [shape, setShape] = useState<number | null>(null);
  if (pages.isError) return null;
  const guess = cloudFileType(one.name, one.type) === 'presentation' ? 16 / 9 : 210 / 297;
  const ratio = pages.data?.ratio ?? shape ?? guess;
  const small = isCloudReference(one)
    ? `${API_PREFIX}${cloudPaths.thumbnail(one.nodeId!)}`
    : pages.data
      ? `${API_PREFIX}${base}/thumbnail`
      : null;
  return (
    <PageStrip
      count={pages.data?.pages ?? 1}
      ratio={ratio}
      pageSrc={(index) => (pages.data ? `${API_PREFIX}${base}/pages/${index + 1}` : null)}
      small={small}
      onShape={setShape}
      maxHeight={PAGES_HEIGHT}
      maxWidth={PAGES_WIDTH}
    />
  );
}
