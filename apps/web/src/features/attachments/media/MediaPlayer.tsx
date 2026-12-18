import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { formatDuration } from '@/lib/format';
import { Waveform } from './Waveform';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/icon';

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
    <div
      className={cn(
        'relative z-(--z-raised) flex items-center gap-2 rounded-control bg-well-dark py-1 pr-2.5 pl-1',
        className,
      )}
    >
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
      <Button
        size="icon-sm"
        aria-label={playing ? 'Pause' : 'Abspielen'}
        onPress={toggle}
        className="rounded-full"
      >
        <Icon name={playing ? 'pause' : 'playArrow'} />
      </Button>
      <Waveform peaks={peaks} progress={progress} onSeek={seek} label="Position in der Aufnahme" />
      <span className="shrink-0 text-caption text-fg-subtle tabular-nums">
        {playing || positionMs > 0 ? formatDuration(positionMs) : formatDuration(durationMs)}
      </span>
    </div>
  );
}

export function VideoPlayer({ src, className }: { src: string; className?: string }) {
  // Safari draws a native video (and its controls) on its own layer and ignores the element's
  // own radius – a clipping wrapper with its own stacking context rounds it everywhere.
  return (
    <div
      className={cn(
        'relative isolate z-(--z-raised) overflow-hidden rounded-control bg-canvas [transform:translateZ(0)]',
        className,
      )}
    >
      <video
        // Safari shows no first frame for `preload="metadata"`; a start time just past 0 makes it
        // load and draw one, so a stopped recording has its picture instead of a black box.
        src={`${src}#t=0.001`}
        controls
        playsInline
        preload="metadata"
        className="block max-h-72 w-full bg-canvas object-contain"
      />
    </div>
  );
}
