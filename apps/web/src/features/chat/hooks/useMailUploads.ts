import { useEffect, useRef, useState } from 'react';
import {
  MAX_MAIL_ATTACHED_BYTES,
  MAX_MAIL_UPLOAD_BYTES,
  MAX_MAIL_UPLOADS,
  type MailUpload,
} from '@slider/shared';
import { dropMailUpload, uploadMailFile, useKeepMailFile } from '@/lib/api';
import { orWait } from '@/lib/outbox';
import type { ShowToast } from '@/lib/toast';
import { t } from '@/lib/i18n';

/** Sent now, the mail would go without the files still on their way. */
export const STILL_UPLOADING = t(
  'Nicht gesendet: Die Anhänge werden noch hochgeladen. Sende noch einmal, sobald sie da sind.',
);

/** A file on its way up: shown at once, with how far it is. */
export interface PendingUpload {
  key: string;
  name: string;
  size: number;
  progress: number;
}

/**
 * The files put on a mail being written: added (picked, dropped, pasted) they show at once and go
 * up; up, they are the draft's (`onChange` keeps them with its words). Too big, too many or
 * refused: said, not put on.
 */
export function useMailUploads({
  accountId,
  uploads,
  onChange,
  notify,
}: {
  accountId: string;
  uploads: readonly MailUpload[];
  onChange: (uploads: MailUpload[]) => void;
  notify: ShowToast;
}) {
  const [pending, setPending] = useState<PendingUpload[]>([]);
  // The list as last handed on – files that land one after another add to each other.
  const latest = useRef<readonly MailUpload[]>(uploads);
  useEffect(() => {
    latest.current = uploads;
  }, [uploads]);
  // Up, a file goes to the draft as it is by then – not as it was when the file was picked.
  const changed = useRef(onChange);
  useEffect(() => {
    changed.current = onChange;
  });
  const keep = useKeepMailFile(accountId);
  const inFlight = useRef(new Map<string, AbortController>());
  useEffect(() => {
    const flying = inFlight.current;
    return () => {
      for (const controller of flying.values()) controller.abort();
    };
  }, []);

  const add = (files: readonly File[]) => {
    let size =
      latest.current.reduce((sum, one) => sum + one.size, 0) +
      pending.reduce((sum, one) => sum + one.size, 0);
    let count = latest.current.length + pending.length;
    for (const file of files) {
      if (file.size > MAX_MAIL_UPLOAD_BYTES) {
        notify(
          t('„{{name}}“ ist zu groß – höchstens 20 MB je Datei.', { name: file.name }),
          'danger',
        );
        continue;
      }
      if (size + file.size > MAX_MAIL_ATTACHED_BYTES) {
        notify(t('Zusammen höchstens 25 MB Anhänge je Mail.'), 'danger');
        break;
      }
      if (count >= MAX_MAIL_UPLOADS) {
        notify(
          t('Höchstens {{maxMailUploads}} Anhänge je Mail.', { maxMailUploads: MAX_MAIL_UPLOADS }),
          'danger',
        );
        break;
      }
      size += file.size;
      count += 1;
      const key = crypto.randomUUID();
      const controller = new AbortController();
      inFlight.current.set(key, controller);
      setPending((now) => [...now, { key, name: file.name, size: file.size, progress: 0 }]);
      const settle = () => {
        inFlight.current.delete(key);
        setPending((now) => now.filter((one) => one.key !== key));
      };
      orWait(
        () =>
          uploadMailFile(
            accountId,
            key,
            file,
            (progress) =>
              setPending((now) => now.map((one) => (one.key === key ? { ...one, progress } : one))),
            controller.signal,
          ),
        () => keep(key, file),
      ).then(
        (upload) => {
          settle();
          // Taken off just as it got there: neither on the mail nor left behind.
          if (controller.signal.aborted) return void dropMailUpload(upload.id);
          const next = [...latest.current, upload];
          latest.current = next;
          changed.current(next);
        },
        (error: unknown) => {
          settle();
          if (controller.signal.aborted) return;
          const why = error instanceof Error ? error.message : t('Fehler');
          notify(t('„{{name}}“ nicht angehängt: {{why}}', { name: file.name, why }), 'danger');
        },
      );
    }
  };

  /** A file taken off – or one still on its way, stopped. */
  const remove = (id: string) => {
    const flying = inFlight.current.get(id);
    if (flying) {
      flying.abort();
      return;
    }
    const next = latest.current.filter((one) => one.id !== id);
    latest.current = next;
    onChange(next);
    void dropMailUpload(id);
  };

  return { pending, add, remove };
}
