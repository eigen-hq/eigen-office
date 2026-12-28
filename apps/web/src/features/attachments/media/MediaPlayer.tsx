import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { formatDuration } from '@/lib/format';
import { Waveform } from './Waveform';
import { Button } from '@/components/ui/button';
import { PauseIcon, PlayIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/**
 * Voice note with play/pause, waveform scrubber and time. Uses the stored duration – a stream's
 * own duration can be unknown until it has loaded completely.
 */
export function AudioPlayer({
  src,
  durationMs,
  peaks,
  className,
}: {
  src: string;
  durationMs: number;
  peaks: readonly number[];
  className?: string;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [positionMs, setPositionMs] = useState(0);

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
    if (audio.paused) void audio.play().catch(() => setPlaying(false));
    else audio.pause();
  };

  const seek = (fraction: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = (fraction * durationMs) / 1000;
    setPositionMs(fraction * durationMs);
  };

  const progress = durationMs > 0 ? Math.min(1, positionMs / durationMs) : 0;

  return (
    <div className={cn('flex items-center gap-2 rounded-lg bg-muted py-1 pr-2.5 pl-1', className)}>
      <audio
        ref={audioRef}
        src={src}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setPositionMs(0);
        }}
      />
      <Button size="icon-sm" aria-label={playing ? t('Pause') : t('Abspielen')} onPress={toggle}>
        {playing ? <PauseIcon /> : <PlayIcon />}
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
