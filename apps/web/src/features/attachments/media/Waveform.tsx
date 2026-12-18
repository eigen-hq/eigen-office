import { BareSlider, BareSliderThumb, BareSliderTrack } from '@/ui';
import { cn } from '@/lib/utils';

/** Fallback when a recording has no peaks: a calm, even line of bars. */
const FLAT = Array.from({ length: 32 }, () => 0.35);

interface WaveformProps {
  peaks: readonly number[];
  /** 0–1: bars left of it are drawn in the accent. */
  progress?: number;
  /** Makes the waveform a scrubber. */
  onSeek?: (fraction: number) => void;
  label?: string;
  className?: string;
}

/**
 * Bars drawn, whatever the length: a peak comes per 100 ms, so a short take is stretched to them
 * (not drawn as dashes) and a long one is thinned to them – more bars than fit (each needs 4 px)
 * would run out of the card over the time.
 */
const BARS = 40;

/** The peaks over `BARS`: a short take's bars between their two neighbours, a long one's loudest. */
function fitPeaks(peaks: readonly number[], bars = BARS): readonly number[] {
  if (peaks.length === 0) return FLAT;
  if (peaks.length === bars) return peaks;
  if (peaks.length === 1) return Array.from({ length: bars }, () => peaks[0]!);
  if (peaks.length > bars) {
    return Array.from({ length: bars }, (_, index) => {
      const from = Math.floor((index * peaks.length) / bars);
      const to = Math.max(from + 1, Math.floor(((index + 1) * peaks.length) / bars));
      return Math.max(...peaks.slice(from, to));
    });
  }
  return Array.from({ length: bars }, (_, index) => {
    const at = (index * (peaks.length - 1)) / (bars - 1);
    const from = Math.floor(at);
    const to = Math.min(peaks.length - 1, from + 1);
    return peaks[from]! + (peaks[to]! - peaks[from]!) * (at - from);
  });
}

/**
 * Audio waveform as bars (Figma Desktop-7 voice note); with `onSeek` the seek bar too: React
 * Aria's Slider over it (a press or drag on it seeks, ← → too).
 */
export function Waveform({ peaks, progress = 0, onSeek, label, className }: WaveformProps) {
  const fitted = fitPeaks(peaks);
  const bars = fitted.map((peak, index) => (
    <span
      key={index}
      aria-hidden
      className={cn(
        'min-w-[2px] flex-1 rounded-full transition-colors duration-100',
        (index + 0.5) / fitted.length <= progress
          ? 'bg-(--card-accent,var(--color-fg))'
          : 'bg-handle',
      )}
      style={{ height: `${Math.max(12, Math.round(peak * 100))}%` }}
    />
  ));
  const shape = 'flex h-7 min-w-0 flex-1 items-center gap-[2px] overflow-hidden';
  if (!onSeek) return <div className={cn(shape, className)}>{bars}</div>;
  return (
    <BareSlider
      aria-label={label}
      value={progress}
      onChange={onSeek}
      minValue={0}
      maxValue={1}
      step={0.01}
      formatOptions={{ style: 'percent' }}
      className={cn('flex min-w-0 flex-1', className)}
    >
      <BareSliderTrack
        className={cn(
          shape,
          'relative cursor-pointer rounded-badge has-focus-visible:ring-1 has-focus-visible:ring-border-focus',
        )}
      >
        {bars}
        <BareSliderThumb className="top-1/2 h-full w-0 outline-none" />
      </BareSliderTrack>
    </BareSlider>
  );
}
