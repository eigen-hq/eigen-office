import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
} from 'react';
import {
  attachmentLimit,
  isCloudReference,
  isPictureAttachment,
  isVideoAttachment,
  MAX_ATTACHMENTS,
  type Attachment,
} from '@slider/shared';
import { dropAttachment, uploadAttachment, useKeepAttachment } from '@/lib/api';
import { orWait } from '@/lib/outbox';
import { isQuickTime, mp4Name, quickTimeToMp4 } from './lib/quicktime';
import type { VideoSource } from './media/lib/recording';
import { t } from '@/lib/i18n';

/** A file put on what is being written: up already (`id`), or on its way (`progress`). */
export interface FieldAttachment {
  /** The upload's id. */
  key: string;
  name: string;
  type: string;
  size: number;
  /** 0–1 while it goes up; `null` once up. */
  progress: number | null;
  /** A picture's or video's preview from the file itself (`blob:`), shown at once. */
  preview: string | null;
  /** Up: what is sent along. */
  attachment: Attachment | null;
}

/** One that is up already, as the field shows it. */
const asField = (attachment: Attachment): FieldAttachment => ({
  key: attachment.id,
  name: attachment.name,
  type: attachment.type,
  size: attachment.size,
  progress: null,
  preview: null,
  attachment,
});

/**
 * The files on a field when one comes back to it (another conversation picked and back), by the
 * field's key – for this tab's life; never sent, the server sweeps them after a week.
 */
const kept = new Map<string, FieldAttachment[]>();
/** The fields on screen: what lands for one that went and came back is shown by the new one. */
const fields = new Set<(field: string, list: FieldAttachment[]) => void>();
function keepFiles(field: string, list: FieldAttachment[]): void {
  if (list.length > 0) kept.set(field, list);
  else kept.delete(field);
  for (const hear of fields) hear(field, list);
}

/**
 * What was copied, as files to put on a field: screenshots, copied pictures, files copied in the
 * Finder or Explorer. Copied text that comes with pictures (a spreadsheet's cells, a Word
 * passage) stays a normal paste of text.
 */
function filesFromClipboard(data: DataTransfer | null): File[] {
  if (!data || data.files.length === 0) return [];
  if (data.types.includes('text/html') || data.types.includes('text/rtf')) return [];
  return [...data.files];
}

/**
 * The files put on a field being written – pasted into it or picked with the clip, several at
 * once: each shows at once and goes up into the workspace (`POST …/attachments`); sent, their
 * ids go along (`ids`) and the field is cleared (`clear`). Too big, too many or refused: said
 * (`error`, or `onError` where the page has toasts), not put on. `keep`: kept by this key when
 * the field goes and comes back.
 */
export function useAttachments({
  workspaceId,
  keep,
  onError,
}: {
  workspaceId: string | null | undefined;
  keep?: string;
  /** `again`: puts the refused file on once more – a recording is nowhere else. */
  onError?: (text: string, again?: () => void) => void;
}) {
  const [items, setItems] = useState<FieldAttachment[]>(() => (keep && kept.get(keep)) || []);
  const [error, setError] = useState<string | null>(null);
  const [filming, setFilming] = useState<VideoSource | null>(null);
  const current = useRef(items);
  const flying = useRef(new Map<string, AbortController>());
  const keepRef = useRef(keep);
  const wait = useKeepAttachment(workspaceId ?? '');

  const update = useCallback((next: FieldAttachment[]) => {
    current.current = next;
    setItems(next);
    const key = keepRef.current;
    if (key) keepFiles(key, next);
  }, []);

  // Another field's key (another conversation in the same composer): its files.
  const [field, setField] = useState(keep);
  if (field !== keep) {
    setField(keep);
    setFilming(null);
    setItems((keep && kept.get(keep)) || []);
  }
  useLayoutEffect(() => {
    keepRef.current = keep;
    current.current = items;
  });
  useEffect(() => {
    const hear = (key: string, list: FieldAttachment[]) => {
      if (key !== keepRef.current) return;
      current.current = list;
      setItems(list);
    };
    fields.add(hear);
    return () => {
      fields.delete(hear);
    };
  }, []);

  // Gone without being kept: what is still going up stops, the previews go.
  useEffect(() => {
    const inFlight = flying.current;
    return () => {
      if (keepRef.current) return;
      for (const controller of inFlight.values()) controller.abort();
      for (const one of current.current) if (one.preview) URL.revokeObjectURL(one.preview);
    };
  }, []);

  const say = useCallback(
    (text: string, again?: () => void) => {
      if (onError) onError(text, again);
      else setError(text);
    },
    [onError],
  );

  const addAgain = useRef<(files: readonly File[]) => void>(() => undefined);
  const add = useCallback(
    (files: readonly File[]) => {
      if (files.length === 0 || !workspaceId) return;
      setError(null);
      let count = current.current.length;
      for (const file of files) {
        // An iPhone's film goes up as MP4 (`lib/quicktime.ts`).
        const film = isQuickTime(file.type);
        const type = film ? 'video/mp4' : file.type || 'application/octet-stream';
        if (file.size > attachmentLimit(type)) {
          say(
            isVideoAttachment(type)
              ? t('„{{name}}“ ist zu groß – höchstens 200 MB je Video.', { name: file.name })
              : t('„{{name}}“ ist zu groß – höchstens 25 MB je Datei.', { name: file.name }),
          );
          continue;
        }
        if (count >= MAX_ATTACHMENTS) {
          say(
            t('Höchstens {{maxAttachments}} Dateien auf einmal.', {
              maxAttachments: MAX_ATTACHMENTS,
            }),
            () => addAgain.current([file]),
          );
          break;
        }
        count += 1;
        const key = crypto.randomUUID();
        const controller = new AbortController();
        flying.current.set(key, controller);
        const field = keepRef.current;
        const item: FieldAttachment = {
          key,
          name: film ? mp4Name(file.name) : file.name || t('Datei'),
          type,
          size: file.size,
          progress: 0,
          // An iPhone's film shows once it is up, as the MP4: not every browser plays the original.
          preview:
            isPictureAttachment(type) || (isVideoAttachment(type) && !film)
              ? URL.createObjectURL(file)
              : null,
          attachment: null,
        };
        update([...current.current, item]);
        // Lands in the field it was put on, though another is shown meanwhile.
        const change = (map: (list: FieldAttachment[]) => FieldAttachment[]) => {
          if (field) keepFiles(field, map(kept.get(field) ?? []));
          else update(map(current.current));
        };
        const ready = film ? quickTimeToMp4(file, controller.signal) : Promise.resolve(file);
        ready
          .then((up) =>
            orWait(
              () =>
                uploadAttachment(
                  workspaceId,
                  key,
                  up,
                  (progress) =>
                    change((list) =>
                      list.map((one) => (one.key === key ? { ...one, progress } : one)),
                    ),
                  controller.signal,
                ),
              () => wait(key, up),
            ),
          )
          .then(
            (attachment) => {
              flying.current.delete(key);
              // Taken off just as it got there: not left behind.
              if (controller.signal.aborted) return void dropAttachment(attachment.id);
              change((list) =>
                list.map((one) =>
                  one.key === key
                    ? { ...one, key: attachment.id, progress: null, attachment }
                    : one,
                ),
              );
            },
            (reason: unknown) => {
              flying.current.delete(key);
              change((list) => list.filter((one) => one.key !== key));
              if (item.preview) URL.revokeObjectURL(item.preview);
              if (controller.signal.aborted) return;
              const why = reason instanceof Error ? reason.message : t('Fehler');
              say(t('„{{name}}“ nicht angehängt: {{why}}', { name: item.name, why }), () =>
                addAgain.current([file]),
              );
            },
          );
      }
    },
    [say, update, wait, workspaceId],
  );
  useEffect(() => {
    addAgain.current = add;
  }, [add]);

  /**
   * Cloud files and folders dropped on the field (`useCloudDrop`): pointed to, not copied – no
   * upload, nothing to wait for. Each once.
   */
  const point = useCallback(
    (refs: readonly Attachment[]) => {
      if (refs.length === 0 || !workspaceId) return;
      setError(null);
      const fresh = refs.filter((ref) => !current.current.some((one) => one.key === ref.id));
      const room = MAX_ATTACHMENTS - current.current.length;
      if (fresh.length > room)
        say(
          t('Höchstens {{maxAttachments}} Dateien auf einmal.', {
            maxAttachments: MAX_ATTACHMENTS,
          }),
        );
      const added = fresh.slice(0, Math.max(0, room)).map(asField);
      if (added.length > 0) update([...current.current, ...added]);
    },
    [say, update, workspaceId],
  );

  /** A file taken off – or one still on its way, stopped. */
  const remove = useCallback(
    (key: string) => {
      setError(null);
      const one = current.current.find((each) => each.key === key);
      if (!one) return;
      flying.current.get(key)?.abort();
      if (one.preview) URL.revokeObjectURL(one.preview);
      update(current.current.filter((each) => each.key !== key));
      // A Cloud file pointed to stays where it is; only an upload of one's own goes.
      if (one.attachment && !isCloudReference(one.attachment))
        void dropAttachment(one.attachment.id);
    },
    [update],
  );

  /** Out of the field, kept up: it went with a message of its own (a voice message). */
  const take = useCallback(
    (key: string) => update(current.current.filter((each) => each.key !== key)),
    [update],
  );

  /** Sent: the field is empty again (the files are the message's now – not dropped). */
  const clear = useCallback(() => {
    setError(null);
    for (const one of current.current) if (one.preview) URL.revokeObjectURL(one.preview);
    update([]);
  }, [update]);

  /** Back into the field (the message was refused): as they were. */
  const restore = useCallback(
    (list: readonly Attachment[]) => {
      if (list.length === 0) return;
      update([...list.map(asField), ...current.current]);
    },
    [update],
  );

  const onPaste = useCallback(
    (event: ClipboardEvent<HTMLElement>) => {
      const files = filesFromClipboard(event.clipboardData);
      if (files.length === 0 || !workspaceId) return;
      event.preventDefault();
      add(files);
    },
    [add, workspaceId],
  );

  const ready = items.flatMap((one) => (one.attachment ? [one.attachment] : []));
  return {
    items,
    /** What is up, to send along. */
    ready,
    ids: ready.map((one) => one.id),
    /** Files still going up: nothing is sent before they are. */
    busy: items.some((one) => one.progress !== null),
    enabled: !!workspaceId,
    workspaceId: workspaceId ?? null,
    error,
    /** The recorder is open over the field, for this picture first – by „+“ or the camera's screen button. */
    filming,
    setFilming,
    add,
    point,
    remove,
    take,
    clear,
    restore,
    onPaste,
  };
}

export type Attachments = ReturnType<typeof useAttachments>;
