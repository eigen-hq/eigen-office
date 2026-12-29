import { t } from '@/lib/i18n';

/**
 * The end of a recording's file name by its type – the server (Bun) takes a file's type from it,
 * not from what the browser says: `.webm` would be a video.
 */
const RECORDING_ENDS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'video/mp4': 'mp4',
  'audio/webm': 'weba',
  'audio/mp4': 'm4a',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
};

const NOUNS = { photo: t('Foto'), video: t('Aufnahme'), audio: t('Sprachnachricht') };

/**
 * A recording as the file put on the message: a (cut) video „Aufnahme 2026-11-24 21.05.mp4“, a
 * voice message „Sprachnachricht 2026-11-24 21.05.weba“, a photo „Foto 2026-11-24 21.05.jpg“.
 */
export function recordingFile(blob: Blob, kind: keyof typeof NOUNS): File {
  const type = blob.type.split(';')[0]?.trim() || `${kind}/webm`;
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}.${pad(now.getMinutes())}`;
  return new File([blob], `${NOUNS[kind]} ${stamp}.${RECORDING_ENDS[type] ?? 'webm'}`, { type });
}

/** What a playing picture shows just now, as the photo put on the message; `null` where that fails. */
export function photoOf(video: HTMLVideoElement): Promise<File | null> {
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d')?.drawImage(video, 0, 0);
  return new Promise((resolve) =>
    canvas.toBlob((blob) => resolve(blob && recordingFile(blob, 'photo')), 'image/jpeg', 0.9),
  );
}
