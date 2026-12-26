import { cn } from '@/lib/utils';
import { loudestOf } from './lib/recording';
import { Slider, SliderThumb, SliderTrack } from 'react-aria-components';

/** Fallback when a recording has no peaks: a calm, even line of bars. */
const FLAT = Array.from({ length: 32 }, () => 0.35);

interface WaveformProps {
  peaks: readonly number[];
  /** 0–1: bars left of it are drawn in the accent. */
  progress: number;
  onSeek: (fraction: number) => void;
  label: string;
}

/**
 * Bars drawn, whatever the length: a peak comes per 100 ms, so a short take is stretched to them
 * (not drawn as dashes) and a long one is thinned to them – more bars than fit (each needs 4 px)
 * would run out of the card over the time.
 */
const BARS = 40;

/** The peaks over `BARS`: a short take's bars between their two neighbours, a long one's loudest. */
function fitPeaks(peaks: readonly number[]): readonly number[] {
  if (peaks.length === 0) return FLAT;
  if (peaks.length === 1) return Array.from({ length: BARS }, () => peaks[0]!);
  if (peaks.length >= BARS) return loudestOf(peaks, BARS);
  return Array.from({ length: BARS }, (_, index) => {
    const at = (index * (peaks.length - 1)) / (BARS - 1);
    const from = Math.floor(at);
    const to = Math.min(peaks.length - 1, from + 1);
    return peaks[from]! + (peaks[to]! - peaks[from]!) * (at - from);
  });
}

/**
 * Audio waveform as bars (Figma Desktop-7 voice note), the seek bar too: React Aria's Slider over
 * it (a press or drag on it seeks, ← → too).
 */
export function Waveform({ peaks, progress, onSeek, label }: WaveformProps) {
  const fitted = fitPeaks(peaks);
  const bars = fitted.map((peak, index) => (
    <span
      key={index}
      aria-hidden
      className={cn(
        'min-w-0.5 flex-1 rounded-full',
        (index + 0.5) / fitted.length <= progress ? 'bg-foreground' : 'bg-border',
      )}
      style={{ height: `${Math.max(12, Math.round(peak * 100))}%` }}
    />
  ));
  return (
    <Slider
      aria-label={label}
      value={progress}
      onChange={onSeek}
      minValue={0}
      maxValue={1}
      step={0.01}
      formatOptions={{ style: 'percent' }}
      className="flex min-w-0 flex-1"
    >
      <SliderTrack className="relative flex h-7 min-w-0 flex-1 cursor-pointer items-center gap-0.5 overflow-hidden rounded-sm has-focus-visible:ring-1 has-focus-visible:ring-ring">
        {bars}
        <SliderThumb className="top-1/2 h-full w-0 outline-none" />
      </SliderTrack>
    </Slider>
  );
}
