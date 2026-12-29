import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { formatDuration } from '@/lib/format';
import { Waveform } from './Waveform';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { PauseIcon, PlayIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';
import { showToast } from '@/lib/toast';

/**
 * Voice note with play/pause, waveform scrubber and time. Uses the stored duration – a stream's
 * own duration can be unknown until it has loaded completely.
 *
 * `src` is a sound the browser holds whole (a file, a `blob:`), `null` till it does: only then it plays. Meanwhile
 * (`loading`) the button shows it; with neither, a press loads (`onLoad`) and it plays once there –
 * where the browser lets it without a press (an iPhone waits for the next one).
 */
export function AudioPlayer({
  src,
  durationMs,
  peaks,
  loading = false,
  onLoad,
  className,
}: {
  src: File | string | null;
  durationMs: number;
  peaks: readonly number[];
  loading?: boolean;
  onLoad?: () => void;
  className?: string;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [asked, setAsked] = useState(false);

  // A file plays from an address of its own, for as long as this shows it.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !(src instanceof File)) return;
    const url = URL.createObjectURL(src);
    audio.src = url;
    return () => {
      audio.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  }, [src]);

  // Smooth progress while playing; `timeupdate` alone fires only ~4× per second.
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      if (audioRef.current) setPositionMs(audioRef.current.currentTime * 1000);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!src) {
      setAsked(true);
      onLoad?.();
    } else if (audio.paused)
      void audio.play().catch((error: unknown) => {
        setPlaying(false);
        // Paused again before it began: nothing went wrong.
        if (error instanceof DOMException && error.name === 'AbortError') return;
        showToast(t('Die Aufnahme ließ sich nicht abspielen.'), 'danger');
      });
    else audio.pause();
  };

  const seek = (fraction: number) => {
    const audio = audioRef.current;
    if (!audio || !src) return;
    audio.currentTime = (fraction * durationMs) / 1000;
    setPositionMs(fraction * durationMs);
  };

  const progress = durationMs > 0 ? Math.min(1, positionMs / durationMs) : 0;

  return (
    <div className={cn('flex items-center gap-2 rounded-lg bg-muted py-1 pr-2.5 pl-1', className)}>
      <audio
        ref={audioRef}
        src={typeof src === 'string' ? src : undefined}
        autoPlay={asked}
        preload="auto"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setPositionMs(0);
        }}
      />
      <Button
        size="icon-sm"
        aria-label={playing ? t('Pause') : t('Abspielen')}
        isPending={loading}
        onPress={toggle}
      >
        {loading ? <Spinner /> : playing ? <PauseIcon /> : <PlayIcon />}
      </Button>
      <Waveform
        peaks={peaks}
        progress={progress}
        onSeek={seek}
        label={t('Position in der Aufnahme')}
      />
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
        {playing || positionMs > 0 ? formatDuration(positionMs) : formatDuration(durationMs)}
      </span>
    </div>
  );
}
