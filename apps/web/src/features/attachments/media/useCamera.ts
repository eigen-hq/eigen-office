import { MAX_MEDIA_DURATION_MS } from '@slider/shared';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { holdReload } from '@/lib/app-version';
import { cameraRefusal } from '@/lib/camera-refusal';
import { AUDIO_CONSTRAINTS } from './lib/recording';
import { recordingFile } from './lib/recording-file';
import { collect, recorderFor, withDuration } from './useRecorder';
import { t } from '@/lib/i18n';

type Facing = 'environment' | 'user';

/** What is taken shows things, not only a face: finer than a video message, still under 200 MB in 5 min. */
const PICTURE: MediaTrackConstraints = { width: { ideal: 1920 }, height: { ideal: 1440 } };
const BITRATES: MediaRecorderOptions = {
  videoBitsPerSecond: 4_000_000,
  audioBitsPerSecond: 96_000,
};

const onVisible = (changed: () => void) => {
  document.addEventListener('visibilitychange', changed);
  return () => document.removeEventListener('visibilitychange', changed);
};
const stopAll = (stream: MediaStream | null) =>
  stream?.getTracks().forEach((track) => track.stop());

/**
 * The camera, live, by the browser itself (`getUserMedia`, no library has more for it): `photo()` and
 * a video from `film()` to `cut()`, both as files. On while `on` and the app is seen – a phone shows
 * that it is –, its picture once it is `shown`: starting it held up what was still sliding in. Only a video asks for the microphone; refused, it films without sound (`onSilent`).
 */
export function useCamera(
  on: boolean,
  shown: boolean,
  { onFile, onFail }: { onFile: (file: File) => void; onFail: (why: string) => void },
) {
  const video = useRef<HTMLVideoElement>(null);
  const seen = useSyncExternalStore(onVisible, () => document.visibilityState === 'visible');
  const [facing, setFacing] = useState<Facing>('environment');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [filmedMs, setFilmedMs] = useState<number | null>(null);
  const microphone = useRef<MediaStream | null>(null);
  /** The video being held for: `cut` ends it, also before it has begun. */
  const take = useRef<{ cut: () => void } | null>(null);
  const live = on && seen;

  useEffect(() => {
    if (!live) return;
    let gone = false;
    let got: MediaStream | null = null;
    navigator.mediaDevices
      .getUserMedia({ video: { ...PICTURE, facingMode: facing }, audio: false })
      .then(
        (media) => {
          if (gone) return stopAll(media);
          got = media;
          setRefused(null);
          setStream(media);
        },
        (error: unknown) => {
          if (!gone) setRefused(cameraRefusal(error));
        },
      );
    // Off whenever it goes: closed, another page, the app out of sight.
    return () => {
      gone = true;
      take.current?.cut();
      stopAll(got);
      stopAll(microphone.current);
      microphone.current = null;
      setStream(null);
    };
  }, [live, facing]);

  useEffect(() => {
    const view = video.current;
    if (!view || !stream || !shown) return;
    view.srcObject = stream;
    void view.play().catch(() => {});
  }, [stream, shown]);

  const filming = filmedMs !== null;
  // A new release waits: a reload would lose what is being filmed.
  useEffect(() => (filming ? holdReload() : undefined), [filming]);

  const photo = useCallback(() => {
    const view = video.current;
    if (!view?.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = view.videoWidth;
    canvas.height = view.videoHeight;
    canvas.getContext('2d')?.drawImage(view, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (blob) onFile(recordingFile(blob, 'photo'));
        else onFail(t('Das Foto ließ sich nicht aufnehmen.'));
      },
      'image/jpeg',
      0.9,
    );
  }, [onFile, onFail]);

  const film = useCallback(async () => {
    if (!stream || take.current) return;
    let over = false;
    const mine = { cut: () => void (over = true) };
    take.current = mine;
    const drop = () => {
      if (take.current === mine) take.current = null;
      setFilmedMs(null);
    };
    let silent = false;
    if (!microphone.current) {
      try {
        const sound = await navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS });
        // Closed meanwhile: nobody else would turn it off.
        if (!stream.active) stopAll(sound);
        else microphone.current = sound;
      } catch {
        silent = true;
      }
    }
    // The phone's question took the finger off: the next one held films.
    if (over || !stream.active) return drop();
    try {
      const recorder = recorderFor(
        new MediaStream([
          ...stream.getVideoTracks(),
          ...(microphone.current?.getAudioTracks() ?? []),
        ]),
        'video',
        BITRATES,
      );
      const done = collect(recorder);
      const from = performance.now();
      setFilmedMs(0);
      const timer = window.setInterval(() => {
        const ms = performance.now() - from;
        setFilmedMs(ms);
        if (ms >= MAX_MEDIA_DURATION_MS) mine.cut();
      }, 200);
      mine.cut = () => {
        if (recorder.state !== 'inactive') recorder.stop();
      };
      recorder.start(1000);
      void done.then(async (raw) => {
        window.clearInterval(timer);
        drop();
        if (raw.size === 0) return onFail(t('Das Video ist leer. Bitte erneut versuchen.'));
        onFile(recordingFile(await withDuration(raw, performance.now() - from), 'video'));
        if (silent) onFail(t('Video ohne Ton: kein Zugriff auf das Mikrofon.'));
      });
    } catch {
      drop();
      onFail(t('Das Video ließ sich nicht aufnehmen.'));
    }
  }, [stream, onFile, onFail]);

  return {
    video,
    ready: stream !== null && shown,
    refused,
    mirrored: facing === 'user',
    filmedMs,
    photo,
    film: () => void film(),
    cut: () => take.current?.cut(),
    turn: () => setFacing((was) => (was === 'user' ? 'environment' : 'user')),
  };
}
