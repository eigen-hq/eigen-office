import { MAX_MEDIA_DURATION_MS } from '@slider/shared';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { SegmentedControl, type Segment } from '@/components/segmented-control';
import { cn } from '@/lib/utils';
import { formatDuration } from '@/lib/format';
import { canShareScreen, PICTURE_BOX, recordsBareScreen, type VideoSource } from './lib/recording';
import { useRecorder, type Recording } from './useRecorder';
import { VideoEditor } from './VideoEditor';
import { photoOf } from './lib/recording-file';
import { COVER_GLOW } from '@/lib/cover-fade';
import { isModKey } from '@/lib/keyboard';
import { showToast } from '@/lib/toast';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import {
  ArrowCounterClockwiseIcon,
  CameraIcon,
  PaperPlaneTiltIcon,
  PauseIcon,
  PictureInPictureIcon,
  PlayIcon,
  RecordIcon,
  ScreencastIcon,
  SquareIcon,
  VideoCameraIcon,
  XIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

interface RecorderPanelProps {
  /** What it is opened for; the camera unless asked. */
  initialSource?: VideoSource;
  /** The finished recording, or `null` while there is none (again). */
  onChange: (recording: Recording | null) => void;
  /** Whether a recording is running or paused – it isn't finished (`onChange`) until stopped. */
  onRecordingChange?: (recording: boolean) => void;
  /**
   * Closes the recorder, a take (running or finished) goes with it: the ✕ at the top right, there
   * all the time.
   */
  onDiscard?: () => void;
  /**
   * Sends while recording: the take ends and goes at once (the composer sends it).
   * Without it the running take has a stop button there instead.
   */
  onSend?: () => void;
  /**
   * A finished video is cut before it goes (`VideoEditor`): its main button (`doneLabel`) hands
   * the file over as kept (`onDone`).
   */
  editor: { doneLabel: string; onDone: (file: Blob) => void };
  /** A photo by the camera instead of a video. */
  onPhoto: (file: File) => void;
  /**
   * On a page's head (`OnHeadStage`): the picture whole in the middle, blurred to both sides, its
   * buttons where the head has its tabs and tools.
   */
  inHead?: boolean;
}

/** The camera first, as the button that opens it shows one; then the screen, then both. */
const VIDEO_SOURCES: readonly Segment<VideoSource>[] = [
  { value: 'camera', label: t('Kamera'), icon: VideoCameraIcon },
  { value: 'screen', label: t('Bildschirm'), icon: ScreencastIcon },
  {
    value: 'both',
    label: t('Beides'),
    icon: PictureInPictureIcon,
    title: t('Bildschirm mit Kamera in der Ecke'),
  },
];

/** Opened for the screen, from the phone's camera: that one is there already – with oneself or not. */
const SCREEN_SOURCES: readonly Segment<VideoSource>[] = [
  { value: 'screen', label: t('Bildschirm'), icon: ScreencastIcon },
  { value: 'both', label: t('Mit Kamera'), icon: PictureInPictureIcon },
];

/** What the start button records – told by its icon alone, the label is always „Aufnahme starten“. */
const IDLE_ICONS = {
  camera: VideoCameraIcon,
  screen: ScreencastIcon,
  both: PictureInPictureIcon,
} as const satisfies Record<VideoSource, PhosphorIcon>;

/**
 * Records a video message (BER-116): record → stop → watch, cut → send or record again. Five
 * minutes at most; compressed while recording. Keyboard: Space starts, pauses and resumes
 * (afterwards: plays and pauses the recording), ↵ stops.
 *
 * It picks its picture first: the camera (the default), the shared screen or both (camera
 * bubble in the corner).
 */
export function RecorderPanel({ initialSource = 'camera', ...props }: RecorderPanelProps) {
  const [source, setSource] = useState<VideoSource>(initialSource);
  // Remount per source: the previous camera or screen goes off.
  return (
    <RecorderBody
      key={source}
      {...props}
      sources={initialSource === 'screen' ? SCREEN_SOURCES : VIDEO_SOURCES}
      source={source}
      onSourceChange={setSource}
    />
  );
}

function RecorderBody({
  onChange,
  onRecordingChange,
  onDiscard,
  onSend,
  editor,
  onPhoto,
  inHead = false,
  sources,
  source,
  onSourceChange,
}: Omit<RecorderPanelProps, 'initialSource'> & {
  sources: readonly Segment<VideoSource>[];
  source: VideoSource;
  onSourceChange: (source: VideoSource) => void;
}) {
  const { state, stream, levels, elapsedMs, start, stop, pause, resume, reset } = useRecorder(
    'video',
    { source },
  );
  const [screenSupported] = useState(canShareScreen);
  const rootRef = useRef<HTMLDivElement>(null);
  const recordButtonRef = useRef<HTMLButtonElement>(null);
  const recording = state.status === 'recorded' ? state.recording : null;
  const paused = state.status === 'paused';
  const recordingNow = state.status === 'recording' || paused;
  const hasTake = !!recording || recordingNow;

  // Takes the keyboard on opening: Space and ↵ work right away.
  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
  }, []);

  // Starting and stopping swap the buttons: the one that had the focus is disabled, then gone,
  // and the focus would drop to <body> – where Space and ↵ no longer reach the panel. So it moves
  // on to the new record button (stop while recording), else to the panel itself.
  const holdsFocus = useRef(false);
  const phase = recording ? 'recorded' : recordingNow ? 'recording' : 'idle';
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (!holdsFocus.current || (active && active !== document.body)) return;
    // A start still waiting for the camera is disabled: the panel holds the keys meanwhile.
    const button = recordButtonRef.current;
    (button && !button.disabled ? button : rootRef.current)?.focus({ preventScroll: true });
  }, [phase]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Tab moves the focus as usual: a finished recording must never go with a key press.
    if (isModKey(event) || event.altKey || event.nativeEvent.isComposing) return;
    // Only the panel itself and its record button – other buttons and fields keep their keys.
    if (event.target !== rootRef.current && event.target !== recordButtonRef.current) return;
    const player = rootRef.current?.querySelector<HTMLMediaElement>('audio, video');
    if (event.key === ' ') {
      event.preventDefault();
      if (state.status === 'recording') pause();
      else if (paused) resume();
      else if (state.status === 'idle' || state.status === 'ready') void start();
      else if (recording && player) {
        if (player.paused) void player.play().catch(() => undefined);
        else player.pause();
      }
      return;
    }
    if (event.key === 'Enter') {
      if (recordingNow) stop();
      else if (player && !player.paused) {
        player.pause();
        player.currentTime = 0;
      } else return;
      event.preventDefault();
    }
  };

  const report = useEffectEvent((value: Recording | null) => onChange(value));
  useEffect(() => report(recording), [recording]);
  const reportRecording = useEffectEvent((value: boolean) => onRecordingChange?.(value));
  useEffect(() => reportRecording(recordingNow), [recordingNow]);

  const remaining = MAX_MEDIA_DURATION_MS - elapsedMs;
  // Recording again keeps the place: the take goes, the start comes back.
  const again = (
    <Button
      aria-label={t('Neu aufnehmen')}
      variant="ghost"
      size="icon-sm"
      onPress={reset}
      title={t('Neu aufnehmen')}
    >
      <ArrowCounterClockwiseIcon />
    </Button>
  );

  const takePhoto = async () => {
    const picture = rootRef.current?.querySelector('video');
    const file = picture?.videoWidth ? await photoOf(picture) : null;
    if (file) onPhoto(file);
    else showToast(t('Das Foto ließ sich nicht aufnehmen.'), 'danger');
  };

  const IdleIcon = IDLE_ICONS[source];
  const startButton = (
    <Button
      ref={recordButtonRef}
      onPress={() => void start()}
      isDisabled={state.status === 'requesting'}
      title={t('Aufnahme starten (Leertaste), höchstens 5 Minuten')}
    >
      {state.status === 'requesting' ? <Spinner /> : <IdleIcon />}
      {state.status === 'requesting' ? requestingLabel(source) : t('Aufnahme starten')}
    </Button>
  );

  const choice = !hasTake && screenSupported && (
    <SegmentedControl
      label={t('Bildquelle')}
      segments={sources}
      value={source}
      onChange={onSourceChange}
    />
  );
  const closeButton = (variant: 'secondary' | 'ghost') =>
    onDiscard && (
      <Button
        aria-label={hasTake ? t('Videonachricht löschen') : t('Videoaufnahme schließen')}
        title={hasTake ? t('Löschen und schließen') : t('Schließen')}
        variant={variant}
        size="icon"
        className="ml-auto"
        onPress={onDiscard}
      >
        <XIcon />
      </Button>
    );
  const preview = (
    <>
      <CameraPreview
        stream={stream}
        source={source}
        recording={recordingNow}
        refused={state.status === 'error'}
      />
      {state.status === 'error' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-12 text-center text-sm">
          <p role="alert">{state.message}</p>
          <Button variant="secondary" onPress={reset}>
            {t('Erneut')}
          </Button>
        </div>
      )}
    </>
  );
  // As the voice memo's bar (`VoiceMemoBar`): pause on the left, send (or stop) on the right.
  const takeState = recordingNow && (
    <>
      <Button
        ref={recordButtonRef}
        size="icon"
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
        {formatDuration(elapsedMs)} / {formatDuration(MAX_MEDIA_DURATION_MS)}
      </span>
      <LiveLevels levels={levels} paused={paused} />
    </>
  );
  const takeEnd = recordingNow && (
    <>
      {onSend ? (
        // The plane sends, as the composer's own. The take can end first, to be cut before it
        // goes.
        <span className="flex shrink-0 items-center gap-1">
          <Button
            size="icon"
            variant="ghost"
            aria-label={t('Aufnahme beenden')}
            title={t('Beenden und schneiden')}
            onPress={stop}
          >
            <SquareIcon />
          </Button>
          <Button
            size="icon"
            aria-label={t('Senden')}
            title={t('Senden')}
            onPress={() => {
              stop();
              onSend();
            }}
          >
            <PaperPlaneTiltIcon />
          </Button>
        </span>
      ) : (
        <Button
          variant="destructive"
          size="icon"
          aria-label={t('Aufnahme beenden')}
          title={t('Aufnahme beenden (↵)')}
          onPress={stop}
        >
          <SquareIcon />
        </Button>
      )}
    </>
  );
  const cutter = recording && (
    <VideoEditor
      blob={recording.blob}
      url={recording.url}
      durationMs={recording.durationMs}
      peaks={recording.peaks}
      doneLabel={editor.doneLabel}
      whole={source !== 'camera'}
      onDone={editor.onDone}
      actions={
        <>
          {again}
          {inHead && closeButton('ghost')}
        </>
      }
      {...(inHead && { pictureClass: 'max-h-[calc(100cqh-6.625rem)]' })}
    />
  );

  return (
    <div
      ref={rootRef}
      role="group"
      tabIndex={-1}
      aria-label={t('Videokommentar – Leertaste: Aufnahme starten/pausieren, ↵: beenden')}
      onKeyDown={onKeyDown}
      onFocus={() => {
        holdsFocus.current = true;
      }}
      onBlur={(event) => {
        // To somewhere else on the page – not to nowhere (a button removed or disabled under it).
        const to = event.relatedTarget;
        if (to && !event.currentTarget.contains(to)) holdsFocus.current = false;
      }}
      className={
        inHead
          ? 'absolute inset-0 isolate outline-none'
          : // 16:9 and no higher than a phone's camera takes at most: the conversation stays over it.
            'relative mx-auto w-full max-w-[calc(60dvh*16/9)] rounded-lg outline-none'
      }
    >
      {inHead ? (
        <>
          {cutter ? (
            <div className="mx-auto w-[min(100%,calc((100cqh-6.625rem)*16/9))]">{cutter}</div>
          ) : (
            <>
              {/* Whole, from edge to edge of the head: what is seen is what is taken. Its buttons stand to
                  both sides of it, on a narrow page in a row under it. */}
              <div className="relative mx-auto aspect-video h-[calc(100cqh-2.25rem)] max-w-full @3xl:h-[100cqh]">
                {preview}
              </div>
              <div className="absolute inset-x-0 bottom-0 flex h-8 items-center gap-2 pointer-coarse:h-9">
                {/* On a ground of its own where it reaches onto the picture. */}
                {takeState ? (
                  <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg pr-2 @3xl:max-w-[max(14rem,calc(50cqw-50cqh*16/9-0.5rem))] @3xl:bg-background @[61rem]:bg-transparent">
                    {takeState}
                  </div>
                ) : (
                  choice && (
                    <div className="min-w-0 rounded-lg px-2.5 @3xl:bg-background @[71rem]:bg-transparent">
                      {choice}
                    </div>
                  )
                )}
                <div className="ml-auto flex shrink-0 items-center gap-2">
                  {takeEnd || (
                    <>
                      {source === 'camera' && (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={t('Foto aufnehmen')}
                          title={t('Foto aufnehmen')}
                          isDisabled={!stream}
                          onPress={() => void takePhoto()}
                        >
                          <CameraIcon />
                        </Button>
                      )}
                      <Button
                        ref={recordButtonRef}
                        variant="ghost"
                        size="icon"
                        aria-label={t('Aufnahme starten')}
                        title={t('Aufnahme starten (Leertaste), höchstens 5 Minuten')}
                        isDisabled={state.status === 'requesting' || state.status === 'error'}
                        onPress={() => void start()}
                      >
                        {state.status === 'requesting' ? <Spinner /> : <RecordIcon />}
                      </Button>
                    </>
                  )}
                  {closeButton('ghost')}
                </div>
              </div>
            </>
          )}
          {/* Last: the keys and the photo take the first picture, the sharp one. */}
          <Surroundings stream={stream} url={recording?.url} />
        </>
      ) : (
        <>
          {/* On the picture in every state, dark in both themes as the phone's (`CameraTray`): what is
              filmed – no choice where there is only the camera (`canShareScreen`) – and the way out. */}
          <div className="dark pointer-events-none absolute inset-x-2 top-2 z-10 flex items-center gap-2 text-foreground *:pointer-events-auto">
            {choice && <div className="min-w-0 rounded-lg bg-background px-1">{choice}</div>}
            {closeButton('secondary')}
          </div>
          {cutter || (
            <div className="dark relative text-foreground">
              {preview}
              {recordingNow ? (
                <div className="absolute inset-x-2 bottom-2 flex items-center gap-2 rounded-lg bg-background p-1">
                  {takeState}
                  {takeEnd}
                </div>
              ) : (
                state.status !== 'error' && (
                  <div className="absolute inset-x-2 bottom-2 flex justify-center gap-2">
                    {source === 'camera' && (
                      <Button
                        variant="secondary"
                        isDisabled={!stream}
                        onPress={() => void takePhoto()}
                      >
                        <CameraIcon />
                        {t('Foto aufnehmen')}
                      </Button>
                    )}
                    {startButton}
                  </div>
                )
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** The picture itself, blurred, to both edges of a head and out into the page's ground, as its cover. */
function Surroundings({
  stream,
  url,
}: {
  stream: MediaStream | null;
  /** The take, once there: its first picture. */
  url: string | undefined;
}) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (video.current) video.current.srcObject = url ? null : stream;
  }, [stream, url]);
  return (
    <div aria-hidden className="absolute inset-0 -z-10 bg-background">
      <div
        className="relative size-full overflow-clip mask-no-repeat"
        style={{ maskImage: COVER_GLOW }}
      >
        {/* Past every edge: blurred, it runs out there, not in the head. */}
        <video
          ref={video}
          src={url && `${url}#t=0.001`}
          autoPlay={!url}
          muted
          playsInline
          className="absolute -inset-16 size-[calc(100%+8rem)] max-w-none object-cover blur-2xl"
        />
      </div>
    </div>
  );
}

function requestingLabel(source: VideoSource) {
  return source === 'camera' ? t('Zugriff auf Kamera …') : t('Bildschirm auswählen …');
}

// Anchored right and clipped: in a narrow panel the oldest bars drop off instead of running under the time.
export function LiveLevels({ levels, paused }: { levels: readonly number[]; paused: boolean }) {
  const bars = Array.from({ length: 40 }, (_, i) => levels[levels.length - 40 + i] ?? 0);
  return (
    <div
      aria-hidden
      className={cn(
        'flex h-6 min-w-0 flex-1 items-center justify-end gap-0.5 overflow-hidden',
        paused && 'opacity-40',
      )}
    >
      {bars.map((level, index) => (
        <span
          key={index}
          className="min-w-0.5 flex-1 rounded-full bg-destructive/80"
          style={{ height: `${Math.max(8, Math.round(level * 100))}%` }}
        />
      ))}
    </div>
  );
}

/** What the screen's place says while its picture does not show. */
function screenHint(source: VideoSource, bare: boolean, recording: boolean) {
  if (!bare) return t('Bildschirm wählst du beim Start');
  if (source === 'both')
    return t(
      'Du bist mit im Bild, solange du hier bleibst. In anderen Apps laufen nur Bildschirm und Ton weiter.',
    );
  return recording
    ? t('Dein Bildschirm wird aufgenommen, auch in anderen Apps. Zum Beenden komm hierher zurück.')
    : t('Dein ganzer Bildschirm, auch in anderen Apps');
}

/**
 * The picture to come: the camera live (alone or as the bubble of „Beides“), the screen only once
 * it is picked at the start.
 */
function CameraPreview({
  stream,
  source,
  recording,
  refused,
}: {
  stream: MediaStream | null;
  source: VideoSource;
  recording: boolean;
  /** Why there is none stands in the picture's place: nothing else does. */
  refused: boolean;
}) {
  // A callback ref: the preview's video element changes between the full frame and the bubble.
  const videoRef = useCallback(
    (video: HTMLVideoElement | null) => {
      if (video && video.srcObject !== stream) video.srcObject = stream;
    },
    [stream],
  );
  // Before recording, "Beides" shows the layout: the screen to come, the camera as its bubble.
  const bubbleOnly = source === 'both' && !recording && !refused;
  const [bare] = useState(recordsBareScreen);
  // On the screen it records (`recordsBareScreen`) none shows: words in its place.
  const noPicture = source === 'screen' && !refused && (!recording || bare);
  const screenToCome = bubbleOnly || noPicture;
  const showsScreen = source !== 'camera' && recording && !bare;

  return (
    // No ground of its own: rounded to whole pixels the video can be a hair narrower, and it showed as a line.
    <div className={cn('relative overflow-hidden rounded-lg', PICTURE_BOX)}>
      {screenToCome ? (
        <div className="size-full bg-muted" />
      ) : stream ? (
        // Not mirrored: the preview shows exactly what the recording will show.
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className={cn('size-full', showsScreen ? 'object-contain' : 'object-cover')}
        />
      ) : (
        <div className="size-full bg-muted" />
      )}
      {bubbleOnly && (
        <div className="absolute right-[4%] bottom-[6%] flex aspect-[4/3] h-[40%] items-center justify-center overflow-hidden rounded-[10.5%/14%] bg-background text-muted-foreground">
          {stream ? (
            <video ref={videoRef} autoPlay muted playsInline className="size-full object-cover" />
          ) : (
            <VideoCameraIcon className="size-4 shrink-0" />
          )}
        </div>
      )}
      {screenToCome && (
        <div
          className={cn(
            'absolute inset-0 flex flex-col items-center gap-1.5 px-4 text-center text-muted-foreground',
            // Above the bubble of „Beides“, in the middle otherwise.
            bubbleOnly ? 'justify-start pt-[12%]' : 'justify-center',
          )}
        >
          <ScreencastIcon className="size-4 shrink-0" />
          <span className="text-xs">{screenHint(source, bare, recording)}</span>
        </div>
      )}
    </div>
  );
}
