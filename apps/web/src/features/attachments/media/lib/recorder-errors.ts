import type { MediaKind } from '@slider/shared';
import { t } from '@/lib/i18n';

/** German copy for a recorder that could not start (permissions, missing or busy devices). */

const DEVICE_NAMES: Record<MediaKind, string> = {
  audio: t('Mikrofon'),
  video: t('Kamera und Mikrofon'),
};

export function describeError(error: unknown, kind: MediaKind): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return t('Kein Zugriff auf {{deviceNames}}. Bitte im Browser erlauben und erneut versuchen.', {
      deviceNames: DEVICE_NAMES[kind],
    });
  if (name === 'NotFoundError' || name === 'OverconstrainedError')
    return t('{{value}} gefunden.', {
      value: kind === 'audio' ? t('Kein Mikrofon') : t('Keine Kamera'),
    });
  if (name === 'NotReadableError')
    return t('{{deviceNames}} wird gerade von einer anderen App benutzt.', {
      deviceNames: DEVICE_NAMES[kind],
    });
  return t('Die Aufnahme ist fehlgeschlagen. Bitte erneut versuchen.');
}

/** `null`: the person closed the browser's share dialog – no error, just not shared. */
export function describeScreenError(error: unknown): string | null {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'AbortError') return null;
  if (name === 'NotReadableError')
    return t('Der Bildschirm lässt sich gerade nicht teilen. Bitte erneut versuchen.');
  return t('Bildschirm teilen ist fehlgeschlagen. Bitte erneut versuchen.');
}
