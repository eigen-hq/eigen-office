import { cloudFileType, MAIL_LISTED_FILES, type MailThreadSummary } from '@slider/shared';
import { Avatar, AvatarFallback, AvatarGroup, AvatarGroupCount } from '@/components/ui/avatar';
import { FILE_KINDS } from '@/features/cloud';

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
    // shadcn's avatar group as it ships (the user, 2026-12-19): round, grey, overlapping, `sm`.
    // Each file's kind by its symbol, at the size shadcn gives a symbol in a `sm` group
    // (`AvatarGroupCount`'s `size-3`).
    <AvatarGroup
      aria-label={`${count} ${count === 1 ? 'Anhang' : 'Anhänge'}`}
      title={files.map((file) => file.name).join(', ')}
    >
      {shown.map((file, index) => {
        const kind = FILE_KINDS[cloudFileType(file.name, file.type)];
        return (
          <Avatar key={index} size="sm">
            <AvatarFallback>
              <kind.icon className="size-3" />
            </AvatarFallback>
          </Avatar>
        );
      })}
      {more > 0 && (
        // shadcn writes the count `text-sm` at every size: `text-xs` as its own `sm` avatars.
        <AvatarGroupCount className="text-xs">+{more}</AvatarGroupCount>
      )}
    </AvatarGroup>
  );
}
