import { t } from '@/lib/i18n';

/*
 * What an iPhone films is QuickTime (`.MOV`), which not every browser plays – and nothing here
 * knows as a video. Before it goes up it is put into an MP4: the same pictures and sound, only
 * packed anew (Mediabunny), so nothing is lost and it takes a moment.
 */

export const isQuickTime = (type: string) => type === 'video/quicktime';

/** Its name as an MP4. */
export const mp4Name = (name: string) => `${name.replace(/\.(mov|qt)$/i, '') || t('Video')}.mp4`;

/** The QuickTime film as MP4 – as it was where that does not work: then it is a file to save. */
export async function quickTimeToMp4(file: File, signal: AbortSignal): Promise<File> {
  try {
    const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output } =
      await import('mediabunny');
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    try {
      const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
      // The main picture and sound: newer iPhones put a second, spatial sound beside it.
      const conversion = await Conversion.init({ input, output, tracks: 'primary' });
      const lost = conversion.discardedTracks.some(({ reason }) => reason !== 'discarded_by_user');
      if (!conversion.isValid || lost) return file;
      const cancel = () => void conversion.cancel();
      signal.addEventListener('abort', cancel, { once: true });
      try {
        await conversion.execute();
      } finally {
        signal.removeEventListener('abort', cancel);
      }
      const { buffer } = output.target;
      return buffer ? new File([buffer], mp4Name(file.name), { type: 'video/mp4' }) : file;
    } finally {
      input.dispose();
    }
  } catch {
    signal.throwIfAborted();
    return file;
  }
}
