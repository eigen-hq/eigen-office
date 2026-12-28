import { MAX_MEDIA_DURATION_MS } from '@slider/shared';
import { useEffect, useEffectEvent, useRef, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';
import { formatDuration } from '@/lib/format';
import { isModKey } from '@/lib/keyboard';
import { AudioPlayer } from './MediaPlayer';
import { LiveLevels } from './RecorderPanel';
import { useRecorder, type Recording } from './useRecorder';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { PaperPlaneTiltIcon, PauseIcon, PlayIcon, TrashIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/**
 * A voice memo right in a reply field, like a messenger's: recording starts at once, pause on the
 * left, send on the right. It takes the field's place – the memo is the reply – and the field's
 * send button sends it, no dialog. Keyboard on the bar: Space pauses and resumes (afterwards
 * plays), ↵ stops (the memo stays to listen to, the bin drops it), then sends.
 */
export function VoiceMemoBar({
  onChange,
  onRecordingChange,
  onDiscard,
  onSend,
  onSendNow,
}: {
  /** The finished memo, or `null` while there is none. */
  onChange: (recording: Recording | null) => void;
  /** Running or paused: not finished (`onChange`) until stopped. */
  onRecordingChange: (recording: boolean) => void;
  /** The bin: the memo goes, the bar closes. */
  onDiscard: () => void;
  /** ↵ on the finished memo. */
  onSend: () => void;
  /** Send while recording: the memo ends and goes once it is there (the draft sends it). */
  onSendNow: () => void;
}) {
  const { state, levels, elapsedMs, start, stop, pause, resume, reset } = useRecorder('audio', {
    autoStart: true,
  });
  const rootRef = useRef<HTMLDivElement>(null);
  const recording = state.status === 'recorded' ? state.recording : null;
  const paused = state.status === 'paused';
  const recordingNow = state.status === 'recording' || paused;

  // Takes the keyboard: Space and ↵ work right after the click on the mic.
  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
  }, []);
  // Stopping removes the stop button under the focus: the bar keeps it, so Space plays next.
  useEffect(() => {
    if (recording && !rootRef.current?.contains(document.activeElement))
      rootRef.current?.focus({ preventScroll: true });
  }, [recording]);

  const report = useEffectEvent((value: Recording | null) => onChange(value));
  useEffect(() => report(recording), [recording]);
  const reportRecording = useEffectEvent((value: boolean) => onRecordingChange(value));
  useEffect(() => reportRecording(recordingNow), [recordingNow]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== rootRef.current || event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && recording && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      onSend();
      return;
    }
    if (isModKey(event) || event.altKey) return;
    const player = rootRef.current.querySelector('audio');
    if (event.key === ' ') {
      event.preventDefault();
      if (state.status === 'recording') pause();
      else if (paused) resume();
      else if (recording && player) {
        if (player.paused) void player.play().catch(() => undefined);
        else player.pause();
      }
    } else if (event.key === 'Enter' && recordingNow) {
      event.preventDefault();
      stop();
    }
  };

  const remaining = MAX_MEDIA_DURATION_MS - elapsedMs;
  const discard = (
    <Button
      aria-label={t('Sprachmemo löschen')}
      title={t('Löschen')}
      variant="ghost"
      size="icon-sm"
      onPress={onDiscard}
    >
      <TrashIcon />
    </Button>
  );

  return (
    <div
      ref={rootRef}
      role="group"
      tabIndex={-1}
      aria-label={t('Sprachmemo – Leertaste: pausieren/fortsetzen, ↵: beenden')}
      onKeyDown={onKeyDown}
      className="flex min-w-0 items-center gap-1.5 rounded-lg outline-none"
    >
      {/* While it records: pause and send – paused (or done) it can be thrown away. */}
      {(!recordingNow || paused) && discard}
      {state.status === 'error' ? (
        <>
          <FieldError className="min-w-0 flex-1">{state.message}</FieldError>
          <Button
            size="sm"
            variant="ghost"
            onPress={() => {
              reset();
              void start();
            }}
          >
            {t('Erneut')}
          </Button>
        </>
      ) : recording ? (
        <AudioPlayer
          src={recording.url}
          durationMs={recording.durationMs}
          peaks={recording.peaks}
          // In the field's frame already: no box of its own.
          className="min-w-0 flex-1 bg-transparent p-0"
        />
      ) : recordingNow ? (
        <>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={paused ? t('Aufnahme fortsetzen') : t('Aufnahme pausieren')}
            title={paused ? t('Fortsetzen (Leertaste)') : t('Pausieren (Leertaste)')}
            onPress={paused ? resume : pause}
          >
            {paused ? <PlayIcon /> : <PauseIcon />}
          </Button>
          <span aria-hidden className="size-2 shrink-0 rounded-full bg-destructive" />
          <span
            className={cn(
              'shrink-0 text-xs tabular-nums',
              remaining < 30_000 ? 'text-destructive' : 'text-muted-foreground',
            )}
            title={t('Höchstens 5 Minuten')}
          >
            {formatDuration(elapsedMs)}
          </span>
          <LiveLevels levels={levels} paused={paused} />
          <Button
            size="icon-sm"
            aria-label={t('Antwort senden')}
            title={t('Senden')}
            onPress={() => {
              stop();
              onSendNow();
            }}
            variant="ghost"
          >
            <PaperPlaneTiltIcon />
          </Button>
        </>
      ) : (
        <p
          role="status"
          className="flex min-w-0 flex-1 items-center gap-2 text-xs text-muted-foreground"
        >
          <Spinner />
          {t('Zugriff auf Mikrofon …')}
        </p>
      )}
    </div>
  );
}
