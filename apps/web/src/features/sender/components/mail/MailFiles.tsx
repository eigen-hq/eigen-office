import {
  API_PREFIX,
  cloudFileType,
  MAIL_LISTED_FILES,
  type MailThreadSummary,
} from '@slider/shared';
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
} from '@/components/ui/avatar';
import { FILE_KINDS } from '@/features/cloud';
import { SQUARE_AVATAR } from '@/lib/avatar-shape';

/**
 * A mail conversation's files in Post's list („Anhang“, the user 2026-12-19): shadcn's avatar
 * group, one small avatar per file – its kind's symbol, as Cloud's – at most
 * `MAIL_LISTED_FILES`; more, the last says how many more („+2“).
 */
export function MailFiles({ thread }: { thread: MailThreadSummary }) {
  const count = thread.attachments ?? 0;
  const files = thread.files ?? [];
  if (count === 0) return null;
  const shown = count > MAIL_LISTED_FILES ? files.slice(0, MAIL_LISTED_FILES - 1) : files;
  const more = count - shown.length;
  return (
    // shadcn's avatar group as it ships (the user, 2026-12-19): grey, overlapping, `sm` – square
    // as the senders' (`SQUARE_AVATAR`).
    // Each file's kind by its symbol, at the size shadcn gives a symbol in a `sm` group
    // (`AvatarGroupCount`'s `size-3`).
    <AvatarGroup
      aria-label={`${count} ${count === 1 ? 'Anhang' : 'Anhänge'}`}
      title={files.map((file) => file.name).join(', ')}
    >
      {shown.map((file) => {
        const type = cloudFileType(file.name, file.type);
        const kind = FILE_KINDS[type];
        return (
          <Avatar key={file.id} size="sm" className={SQUARE_AVATAR}>
            {/* A picture or a PDF shows itself, drawn small on the server (its first page; the
                user, 2026-12-19); loading or broken, its kind's symbol stands. */}
            {(type === 'image' || type === 'pdf') && (
              <AvatarImage
                src={`${API_PREFIX}/mail/threads/${thread.id}/attachments/${file.id}/preview`}
                alt=""
                loading="lazy"
              />
            )}
            <AvatarFallback>
              <kind.icon className="size-3" />
            </AvatarFallback>
          </Avatar>
        );
      })}
      {more > 0 && (
        // shadcn writes the count `text-sm` at every size: `text-xs` as its own `sm` avatars.
        <AvatarGroupCount className="rounded-[25%] text-xs">+{more}</AvatarGroupCount>
      )}
    </AvatarGroup>
  );
}
