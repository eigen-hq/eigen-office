import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { speechOf } from '../lib/video-digest';
import { formatDuration } from '@/lib/format';
import { Progress } from '@/components/ui/progress';
import { PICTURE_BOX } from './lib/recording';
import { cn } from '@/lib/utils';
import {
  canCutVideo,
  cutVideo,
  keptParts,
  mergedCuts,
  partsLength,
  type TimeRange,
} from './lib/cut-video';
import { Button } from '@/components/ui/button';
import { Slider, SliderThumb, SliderTrack } from 'react-aria-components';
import { FieldError } from '@/components/ui/field';
import { Badge } from '@/components/ui/badge';
import { Spinner } from '@/components/ui/spinner';
import { ScissorsIcon, SparkleIcon, XIcon } from '@phosphor-icons/react';

/** A part the AI would cut, and why („Pause“, „Versprecher“). */
export interface SuggestedCut extends TimeRange {
  why: string;
}

/** A cut on the timeline – the AI's says why. */
type Cut = TimeRange & { why?: string };

/** Bars of the waveform over the timeline's width. */
const BARS = 96;
/** Read out: a time on the timeline in whole seconds. */
const TIME_READ: Intl.NumberFormatOptions = {
  style: 'unit',
  unit: 'second',
  unitDisplay: 'long',
  maximumFractionDigits: 0,
};
/** Read out: where start and end stand, in per cent of the take. */
const SHARE_READ: Intl.NumberFormatOptions = { style: 'percent', maximumFractionDigits: 0 };
/** Start and end move by a thousandth of the take. */
const TRIM_STEP = 0.001;
/** A drag shorter than this (px) is a click: it seeks. */
const CLICK_PX = 4;

/** The peaks stretched or thinned to `BARS`, the loudest of each. */
function bars(peaks: readonly number[]): number[] {
  if (peaks.length === 0) return Array.from({ length: BARS }, () => 0.3);
  return Array.from({ length: BARS }, (_, index) => {
    const from = Math.floor((index * peaks.length) / BARS);
    const to = Math.max(from + 1, Math.floor(((index + 1) * peaks.length) / BARS));
    return Math.max(...peaks.slice(from, Math.min(to, peaks.length)), 0);
  });
}

/**
 * A recorded video cut before it goes (a message in the chats): its start and end drawn in, parts
 * in between marked by dragging and cut out (⌫), the AI's suggestions where one asks it (Beta).
 * The preview plays as it will be – over what is cut. `onDone` gets the file as kept: cut in the
 * browser when anything is cut (a bar shows how far), else the take itself.
 */
export function VideoEditor({
  blob,
  url,
  durationMs,
  peaks,
  doneLabel,
  onDone,
  onlyWhenCut = false,
  autoCut,
  actions,
}: {
  blob: Blob;
  url: string;
  durationMs: number;
  peaks: readonly number[];
  /** The main button's words („Anhängen“). */
  doneLabel: string;
  /** The file as kept, how long it is now and which of the peaks are left. */
  onDone: (file: Blob, kept: { durationMs: number; peaks: number[] }) => void;
  /** The main button only once something is cut (the take itself goes on its own). */
  onlyWhenCut?: boolean;
  /** The AI's cuts from the recording's speech – none offered without it. */
  autoCut?: (speech: Blob, signal: AbortSignal) => Promise<SuggestedCut[]>;
  /** Buttons beside the main one (again, the bin). */
  actions?: ReactNode;
}) {
  const duration = durationMs / 1000;
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [trim, setTrim] = useState<TimeRange>({ start: 0, end: duration });
  const [cuts, setCuts] = useState<Cut[]>([]);
  const [selection, setSelection] = useState<TimeRange | null>(null);
  const [at, setAt] = useState(0);
  const [progress, setProgress] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const work = useRef<AbortController | null>(null);
  const [cuttable] = useState(canCutVideo);

  const removed: Cut[] = [
    { start: 0, end: trim.start },
    ...cuts,
    { start: trim.end, end: duration },
  ];
  const kept = keptParts(duration, removed);
  const keptLength = partsLength(kept);
  const untouched = kept.length === 1 && kept[0]!.start <= 0.05 && kept[0]!.end >= duration - 0.05;

  // Whatever runs stops with the editor.
  useEffect(() => () => work.current?.abort(), []);

  // The preview plays as it will be: over what is cut, to the end drawn in.
  const keptRef = useRef(kept);
  useLayoutEffect(() => {
    keptRef.current = kept;
  });
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let frame = 0;
    const follow = () => {
      const now = video.currentTime;
      const parts = keptRef.current;
      const last = parts.at(-1);
      if (!video.paused && parts.length > 0) {
        const inside = parts.find((part) => now >= part.start - 0.02 && now < part.end);
        if (!inside) {
          const next = parts.find((part) => part.start > now);
          if (next) video.currentTime = next.start;
          else {
            video.pause();
            if (last) video.currentTime = last.end;
          }
        }
      }
      setAt(video.currentTime);
      frame = requestAnimationFrame(follow);
    };
    const onPlay = () => {
      const parts = keptRef.current;
      const last = parts.at(-1);
      // At the end (or before the start) it plays from the start drawn in.
      if (
        parts[0] &&
        last &&
        (video.currentTime >= last.end - 0.05 || video.currentTime < parts[0].start)
      )
        video.currentTime = parts[0].start;
    };
    video.addEventListener('play', onPlay);
    frame = requestAnimationFrame(follow);
    return () => {
      cancelAnimationFrame(frame);
      video.removeEventListener('play', onPlay);
    };
  }, []);

  const timeAt = (clientX: number) => {
    const box = trackRef.current?.getBoundingClientRect();
    if (!box || box.width === 0) return 0;
    return Math.min(duration, Math.max(0, ((clientX - box.left) / box.width) * duration));
  };
  const seek = (time: number) => {
    const video = videoRef.current;
    if (video) video.currentTime = time;
    setAt(time);
  };

  // The playhead's thumb: the timeline's focus (a press on it lands there, ⌫ Space Esc ← → work).
  const playhead = useRef<HTMLInputElement>(null);
  const drag = useRef<{ from: number; x: number } | null>(null);
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (progress !== null || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    playhead.current?.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { from: timeAt(event.clientX), x: event.clientX };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const now = drag.current;
    if (!now || Math.abs(event.clientX - now.x) < CLICK_PX) return;
    const time = timeAt(event.clientX);
    setSelection({ start: Math.min(now.from, time), end: Math.max(now.from, time) });
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const now = drag.current;
    drag.current = null;
    if (now && Math.abs(event.clientX - now.x) < CLICK_PX) {
      setSelection(null);
      seek(now.from);
    }
  };
  // Start and end drawn in (React Aria's thumbs, a thousandth of the take apart – so the end
  // reaches the take's end exactly): half a second apart at least, the video shows the frame
  // where the one moved stands.
  const startThumb = useRef<HTMLInputElement>(null);
  const endThumb = useRef<HTMLInputElement>(null);
  const share = (time: number) => (duration > 0 ? Math.round((time / duration) * 1000) / 1000 : 0);
  const trimTo = (edge: 'start' | 'end', time: number) => {
    const next =
      edge === 'start'
        ? Math.max(0, Math.min(time, trim.end - 0.5))
        : Math.min(duration, Math.max(time, trim.start + 0.5));
    setTrim((old) => ({ ...old, [edge]: next }));
    seek(next);
  };
  const onTrim = ([start = 0, end = 1]: number[]) => {
    if (Math.abs(start - share(trim.start)) > TRIM_STEP / 2) trimTo('start', start * duration);
    else if (Math.abs(end - share(trim.end)) > TRIM_STEP / 2) trimTo('end', end * duration);
  };

  const cutSelection = () => {
    if (!selection) return;
    setCuts((old) => mergedCuts([...old, selection]));
    setSelection(null);
  };
  const restore = (cut: Cut) => setCuts((old) => old.filter((one) => one !== cut));

  // The timeline's keys, on its thumbs (not on a cut's ✕): ← → move the playhead or the edge
  // picked by a second (⇧ five), Space plays, ⌫ cuts the part marked, Esc lets go of it.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const thumb = event.target;
    if (thumb !== playhead.current && thumb !== startThumb.current && thumb !== endThumb.current)
      return;
    if (event.key === 'Backspace' || event.key === 'Delete') {
      if (!selection) return;
      cutSelection();
    } else if (event.key === 'Escape' && selection) {
      setSelection(null);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const step = (event.shiftKey ? 5 : 1) * (event.key === 'ArrowLeft' ? -1 : 1);
      if (thumb === startThumb.current) trimTo('start', trim.start + step);
      else if (thumb === endThumb.current) trimTo('end', trim.end + step);
      else seek(Math.min(duration, Math.max(0, at + step)));
    } else if (event.key === ' ') {
      const video = videoRef.current;
      if (video?.paused) void video.play().catch(() => undefined);
      else video?.pause();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const askAi = async () => {
    if (!autoCut) return;
    setError(null);
    setNote(null);
    setAsking(true);
    const controller = new AbortController();
    work.current = controller;
    try {
      const speech = await speechOf(blob, controller.signal);
      const suggested = await autoCut(speech, controller.signal);
      if (controller.signal.aborted) return;
      if (suggested.length === 0) setNote('Die KI fand nichts zum Herausschneiden.');
      setCuts((old) => {
        const merged = mergedCuts([...old, ...suggested]);
        // A merged cut keeps the reason of an AI cut inside it.
        return merged.map((cut) => ({
          ...cut,
          why: suggested.find((one) => one.start >= cut.start && one.end <= cut.end)?.why,
        }));
      });
    } catch (caught) {
      if (!controller.signal.aborted)
        setError(caught instanceof Error ? caught.message : 'Die KI konnte nicht schneiden.');
    } finally {
      if (work.current === controller) work.current = null;
      setAsking(false);
    }
  };

  const done = async () => {
    setError(null);
    // The peaks of the parts kept – the waveform of what stays.
    const keptPeaks = peaks.filter((_, index) => {
      const time = ((index + 0.5) / peaks.length) * duration;
      return kept.some((part) => time >= part.start && time < part.end);
    });
    const result = { durationMs: Math.round(keptLength * 1000), peaks: keptPeaks };
    if (untouched) return onDone(blob, { durationMs, peaks: [...peaks] });
    const controller = new AbortController();
    work.current = controller;
    setProgress(0);
    try {
      videoRef.current?.pause();
      const file = await cutVideo(blob, kept, {
        onProgress: setProgress,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) onDone(file, result);
    } catch (caught) {
      if (!controller.signal.aborted)
        setError(
          caught instanceof Error ? caught.message : 'Die Aufnahme ließ sich nicht schneiden.',
        );
    } finally {
      if (work.current === controller) work.current = null;
      setProgress(null);
    }
  };

  const percent = (time: number) => `${(time / duration) * 100}%`;
  const shownCuts = [
    ...(trim.start > 0 ? [{ start: 0, end: trim.start }] : []),
    ...cuts,
    ...(trim.end < duration ? [{ start: trim.end, end: duration }] : []),
  ];

  return (
    <div className="flex flex-col gap-2">
      <div className="relative isolate overflow-hidden rounded-lg bg-background [transform:translateZ(0)]">
        <video
          ref={videoRef}
          // Safari draws no first frame for `metadata` alone; a start just past 0 makes it.
          src={`${url}#t=0.001`}
          controls
          playsInline
          preload="metadata"
          className={cn(
            'block bg-background object-contain pointer-coarse:max-sm:object-cover',
            PICTURE_BOX,
          )}
        />
      </div>

      {cuttable && (
        // Pressed: seeks; dragged: marks a part (⌫ cuts it). The thumbs on it are React Aria's.
        <div
          ref={trackRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => {
            drag.current = null;
          }}
          onKeyDownCapture={onKeyDown}
          className={cn(
            'relative h-12 cursor-crosshair touch-none rounded-lg bg-muted select-none has-focus-visible:ring-2 has-focus-visible:ring-ring/50',
            progress !== null && 'pointer-events-none opacity-60',
          )}
        >
          <div aria-hidden className="absolute inset-x-1.5 inset-y-2 flex items-center gap-px">
            {bars(peaks).map((peak, index) => (
              <span
                key={index}
                className="min-w-0 flex-1 rounded-full bg-muted-foreground"
                style={{ height: `${Math.max(8, peak * 100)}%` }}
              />
            ))}
          </div>
          {shownCuts.map((cut) => (
            <div
              key={`${cut.start}-${cut.end}`}
              title={'why' in cut && cut.why ? cut.why : undefined}
              className="absolute inset-y-0 bg-background/80"
              style={{ left: percent(cut.start), width: percent(cut.end - cut.start) }}
            >
              {cuts.includes(cut as Cut) && cut.end - cut.start > duration * 0.03 && (
                <Button
                  aria-label="Schnitt zurücknehmen"
                  title={'why' in cut && cut.why ? `${cut.why} – zurücknehmen` : 'Zurücknehmen'}
                  variant="secondary"
                  size="icon-xs"
                  onPointerDown={(event) => event.stopPropagation()}
                  onPress={() => restore(cut as Cut)}
                  className="absolute inset-0 m-auto"
                >
                  <XIcon />
                </Button>
              )}
            </div>
          ))}
          {selection && (
            <div
              className="pointer-events-none absolute inset-y-0 bg-accent ring-1 ring-foreground ring-inset"
              style={{
                left: percent(selection.start),
                width: percent(selection.end - selection.start),
              }}
            />
          )}
          <Slider
            aria-label="Zeitleiste – Ziehen markiert einen Teil, ⌫ schneidet ihn heraus"
            value={at}
            onChange={seek}
            minValue={0}
            maxValue={duration}
            step={0.01}
            formatOptions={TIME_READ}
            isDisabled={progress !== null}
            className="pointer-events-none absolute inset-0"
          >
            <SliderTrack className="h-full">
              <SliderThumb
                inputRef={playhead}
                className="top-1/2 h-full w-0.5 bg-foreground outline-none"
              />
            </SliderTrack>
          </Slider>
          <Slider
            aria-label="Anfang und Ende"
            value={[share(trim.start), share(trim.end)]}
            onChange={onTrim}
            minValue={0}
            maxValue={1}
            step={TRIM_STEP}
            formatOptions={SHARE_READ}
            isDisabled={progress !== null}
            className="pointer-events-none absolute inset-0"
          >
            <SliderTrack className="h-full">
              {(['start', 'end'] as const).map((edge, index) => (
                <SliderThumb
                  key={edge}
                  index={index}
                  inputRef={edge === 'start' ? startThumb : endThumb}
                  aria-label={edge === 'start' ? 'Anfang' : 'Ende'}
                  className={cn(
                    'pointer-events-auto top-1/2 flex h-full w-3 cursor-ew-resize items-center justify-center rounded-md bg-foreground outline-none data-focus-visible:ring-2 data-focus-visible:ring-ring/50',
                    // Inside the bar: the start's handle right of its line, the end's left of it.
                    edge === 'start'
                      ? 'translate-x-1/2 rounded-r-none'
                      : '-translate-x-1/2 rounded-l-none',
                  )}
                >
                  <span className="h-4 w-0.5 rounded-full bg-background" />
                </SliderThumb>
              ))}
            </SliderTrack>
          </Slider>
        </div>
      )}

      {progress !== null ? (
        <div className="flex items-center gap-3">
          <Progress
            aria-label="Wird geschnitten"
            value={progress === null ? undefined : progress * 100}
            isIndeterminate={progress === null}
            className="flex-1"
          />
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
            {Math.round(progress * 100)} %
          </span>
          <Button variant="ghost" onPress={() => work.current?.abort()}>
            Abbrechen
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {cuttable && selection ? (
            <Button variant="outline" onPress={cutSelection}>
              <ScissorsIcon data-icon="inline-start" />
              Herausschneiden
            </Button>
          ) : cuttable && autoCut ? (
            <Button
              variant="outline"
              onPress={() => void askAi()}
              isDisabled={asking}
              title="Pausen und Versprecher markieren – jeder Schnitt lässt sich zurücknehmen"
            >
              {asking ? (
                <Spinner aria-label="Die KI hört zu" data-icon="inline-start" />
              ) : (
                <SparkleIcon data-icon="inline-start" />
              )}
              KI-Schnitt
              <Badge variant="secondary">Beta</Badge>
            </Button>
          ) : null}
          {/* Uncut, the player tells its length. On a phone a line of its own over the buttons. */}
          <span
            className={cn(
              'min-w-0 flex-1 truncate text-xs text-muted-foreground tabular-nums',
              !untouched && 'max-sm:order-first max-sm:basis-full',
            )}
          >
            {!untouched && `${formatDuration(keptLength * 1000)} von ${formatDuration(durationMs)}`}
          </span>
          <span className="ml-auto flex items-center gap-2">
            {actions}
            {(!onlyWhenCut || !untouched) && (
              <Button onPress={() => void done()} isDisabled={asking}>
                {doneLabel}
              </Button>
            )}
          </span>
        </div>
      )}
      {error ? (
        <FieldError>{error}</FieldError>
      ) : (
        note && (
          <p role="status" className="text-xs text-muted-foreground">
            {note}
          </p>
        )
      )}
    </div>
  );
}
