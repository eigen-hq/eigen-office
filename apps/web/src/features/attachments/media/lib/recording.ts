import { MAX_MEDIA_PEAKS, type MediaKind } from '@slider/shared';

/*
 * Recording settings for voice and video messages (BER-116). Everything is compressed on the
 * device while recording – the server stores the bytes as they are – so the bitrates here decide
 * how much of the workspace's storage a recording costs.
 */

/**
 * Formats in order of preference. Opus is made for speech; AAC is for browsers that cannot record
 * it. Video is MP4 (H.264/AAC) wherever the browser records it: Safari records
 * WebM nowadays but cannot play it back, and a recording must play for every viewer, not only
 * in the browser that made it. WebM is the fallback for browsers without MP4 recording (Firefox).
 */
const RECORDER_FORMATS: Record<MediaKind, readonly string[]> = {
  audio: [
    'audio/webm;codecs=opus',
    'audio/ogg;codecs=opus',
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
  ],
  video: [
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
  ],
};

/**
 * Bits per second. A voice message is nothing but its sound: 96 kbit/s mono (≈ 720 KB per minute)
 * – 24 sounded thin (the user, 2026-12-27). 720p at 1.5 Mbit/s + audio ≈ 11 MB per minute.
 */
export const RECORDER_BITRATES: Record<MediaKind, MediaRecorderOptions> = {
  audio: { audioBitsPerSecond: 96_000 },
  video: { videoBitsPerSecond: 1_500_000, audioBitsPerSecond: 64_000 },
};

export const AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  channelCount: 1,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

/**
 * A voice message: nothing plays that could echo, and the browser's echo filter dulls the voice – off
 * where the browser levels the voice by itself. Safari has no `autoGainControl`: there the
 * echo filter is what makes the voice loud, without it one gets the bare, far too quiet microphone.
 */
export const voiceConstraints = (): MediaTrackConstraints => ({
  ...AUDIO_CONSTRAINTS,
  echoCancellation: !navigator.mediaDevices.getSupportedConstraints().autoGainControl,
});

/** The quietest a voice shows in the live meter, and how loud fills it (dB under full scale). */
const METER_FROM_DB = -60;
const METER_TO_DB = -12;

/**
 * How high a bar of the live meter stands (0–1) for a level (RMS of the samples): in decibels, as one
 * hears – speech is 1 to 10 % of full scale, a line that hardly moves.
 */
export const meterHeight = (rms: number): number =>
  Math.min(
    1,
    Math.max(0, (20 * Math.log10(rms || 1e-6) - METER_FROM_DB) / (METER_TO_DB - METER_FROM_DB)),
  );

/** A face in a message: 720p at 30 fps looks sharp without huge files. */
export const VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  width: { ideal: 1280 },
  height: { ideal: 720 },
  frameRate: { ideal: 30, max: 30 },
  facingMode: 'user',
};

/** Where a video message's picture comes from: the camera, the shared screen, or both. */
export type VideoSource = 'camera' | 'screen' | 'both';

/**
 * The picture's box, the same while filming and after, so the panel does not jump. A phone held
 * upright films upright: there it takes the whole width, cut a little above and below, instead of
 * standing as a strip in a wide frame (the user, 2026-12-24) – as high as leaves room for the panel's
 * other rows, the field and the bar under it (22rem).
 */
export const PICTURE_BOX =
  'aspect-video w-full pointer-coarse:max-sm:aspect-3/4 pointer-coarse:max-sm:max-h-[calc(100dvh-22rem)]';

/** Screens carry text: 1080p at 24 fps reads crisp, and 2.5 Mbit/s ≈ 19 MB per minute. */
export const SCREEN_MAX_SIZE = { width: 1920, height: 1080 } as const;
export const SCREEN_FRAME_RATE = 24;
export const SCREEN_BITRATES: MediaRecorderOptions = {
  videoBitsPerSecond: 2_500_000,
  audioBitsPerSecond: 64_000,
};

/** The box a screen is recorded in: upright for an upright one (a phone's). */
export const screenBox = (screen: { width: number; height: number }) =>
  screen.height > screen.width
    ? { width: SCREEN_MAX_SIZE.height, height: SCREEN_MAX_SIZE.width }
    : SCREEN_MAX_SIZE;

export const screenConstraints = (): DisplayMediaStreamOptions => {
  const box = screenBox(window.screen);
  return {
    video: {
      width: { ideal: box.width },
      height: { ideal: box.height },
      frameRate: { ideal: SCREEN_FRAME_RATE, max: 30 },
    },
    // The voice comes from the microphone; tab audio would only double it.
    audio: false,
  };
};

/** The first format this browser can record, or `null` (then the browser picks). */
export function pickRecorderFormat(kind: MediaKind): string | null {
  return RECORDER_FORMATS[kind].find((type) => MediaRecorder.isTypeSupported(type)) ?? null;
}

/** `levels` (at least one) in `count` buckets, the loudest of each. */
export function loudestOf(levels: readonly number[], count: number): number[] {
  return Array.from({ length: count }, (_, index) => {
    const from = Math.floor((index * levels.length) / count);
    const to = Math.max(from + 1, Math.floor(((index + 1) * levels.length) / count));
    return Math.max(...levels.slice(from, to));
  });
}

/** Peak bars for the waveform: the loudest level per bucket, scaled so the loudest bar is 1. */
export function downsamplePeaks(levels: readonly number[]): number[] {
  if (levels.length === 0) return [];
  const result = loudestOf(levels, Math.min(MAX_MEDIA_PEAKS, levels.length));
  const loudest = Math.max(...result);
  if (loudest <= 0) return result.map(() => 0);
  return result.map((peak) => Math.round((peak / loudest) * 100) / 100);
}

/** Whether the recorder can run at all in this browser (needs a secure context). */
export const canRecord = () =>
  typeof window !== 'undefined' &&
  typeof MediaRecorder !== 'undefined' &&
  !!navigator.mediaDevices?.getUserMedia;

/** Whether this browser can share a screen: computers, iPhone and iPad from iOS 27, no Android. */
export const canShareScreen = () =>
  typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;

/**
 * An iPhone or iPad holds camera and canvas still as soon as another app is in front, the screen goes on
 * (WebKit, `updateCaptureSourceToPageMutedState`): there the screen is recorded as it is, never drawn
 * together with the camera – whose picture is in it by standing on the screen.
 */
export const recordsBareScreen = () =>
  /iPhone|iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
