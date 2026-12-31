import { useEffect, useRef } from 'react';
import type { AccountAuthor } from '@slider/shared';
import { cn } from '@/lib/utils';
import type { VideoAttach } from '../lib/mesh';
import { movingPart } from '../lib/moving';
import { Badge } from '@/components/ui/badge';
import { UserAvatar } from '@/components/user-avatar';
import { MicrophoneSlashIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/**
 * A stream shown in a `<video>` – silent: voices play in their own `<audio>` (`CallAudio`).
 * Through the server (`attach`) the track goes onto the element itself: the server then sends the
 * picture only while it is shown, and as large as it is shown.
 */
export function StreamVideo({
  stream,
  attach,
  mirrored = false,
  fit = 'cover',
}: {
  stream: MediaStream;
  attach?: VideoAttach;
  mirrored?: boolean;
  fit?: 'cover' | 'contain';
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (attach) {
      attach.attach(video);
      return () => void attach.detach(video);
    }
    if (video.srcObject === stream) return;
    video.srcObject = stream;
    void video.play().catch(() => {});
  }, [stream, attach]);
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted
      className={cn(
        'absolute inset-0 size-full',
        fit === 'contain' ? 'object-contain' : 'object-cover',
        mirrored && '-scale-x-100',
      )}
    />
  );
}

/** Another tab's voice. */
export function CallAudio({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const audio = ref.current;
    if (!audio || audio.srcObject === stream) return;
    audio.srcObject = stream;
    void audio.play().catch(() => {});
  }, [stream]);
  return <audio ref={ref} autoPlay data-call-audio className="hidden" />;
}

/**
 * A person in a call: their camera, or their avatar while it is off; their name and a crossed
 * microphone in the corner; a green rim while they speak.
 */
export function CallTile({
  id,
  author,
  label,
  stream,
  attach,
  mirrored,
  mic,
  speaking,
  connecting,
  big = false,
  bare = false,
  className,
}: {
  /** Whose: the tab's in the call. */
  id: string;
  author: AccountAuthor;
  /** As shown under it (`Du` for oneself). */
  label: string;
  stream: MediaStream | null;
  /** Through the server: the camera's track, shown by attaching it (`StreamVideo`). */
  attach?: VideoAttach;
  mirrored?: boolean;
  mic: boolean;
  speaking: boolean;
  connecting?: boolean;
  /** Without the name in its corner – a small one, only read out. */
  bare?: boolean | undefined;
  big?: boolean;
  className?: string;
}) {
  return (
    <div
      {...movingPart(id)}
      className={cn(
        'relative overflow-hidden rounded-lg bg-muted',
        // Within its edge and over the picture: outside it stood out over the page's head.
        speaking &&
          'after:pointer-events-none after:absolute after:inset-0 after:rounded-lg after:ring-2 after:ring-green-600 after:ring-inset',
        className,
      )}
    >
      {stream ? (
        <StreamVideo stream={stream} attach={attach} mirrored={mirrored} />
      ) : (
        <div className="absolute inset-0 grid place-items-center">
          <UserAvatar author={author} size={big ? 'lg' : 'default'} />
        </div>
      )}
      <Badge variant="secondary" className={cn('absolute inset-x-1 bottom-1', bare && 'sr-only')}>
        {!mic && (
          <MicrophoneSlashIcon className="text-destructive" aria-label={t('Stumm')} role="img" />
        )}
        <span className="truncate">{label}</span>
      </Badge>
      {connecting && (
        <Badge variant="secondary" className="absolute top-1 left-1">
          {t('Verbindet …')}
        </Badge>
      )}
    </div>
  );
}
