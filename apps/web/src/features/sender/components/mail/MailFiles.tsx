import { cloudFileType, MAIL_LISTED_FILES, type MailThreadSummary } from '@slider/shared';
import { Avatar, AvatarFallback, AvatarGroup } from '@/components/ui/avatar';
import { SQUARE_AVATAR } from '@/lib/avatar-shape';
import { cn } from '@/lib/utils';
import { FILE_KINDS } from '@/features/cloud';

/**
 * A mail conversation's files in Post's list („Anhang“, the user 2026-12-19): shadcn's avatar
 * group, one small avatar per file – its kind's symbol and tint, as Cloud draws it – at most
 * `MAIL_LISTED_FILES`; more, „+N“ after them says how many more.
 */
export function MailFiles({ thread }: { thread: MailThreadSummary }) {
  const count = thread.attachments ?? 0;
  const files = thread.files ?? [];
  if (count === 0) return null;
  const shown = count > MAIL_LISTED_FILES ? files.slice(0, MAIL_LISTED_FILES - 1) : files;
  const more = count - shown.length;
  return (
    // Small, as the side bar's avatars (`size-4`, the user approved it below shadcn's sizes): each
    // file a tinted square with its kind's symbol, overlapping a little; more – „+2“ in the
    // list's quiet type.
    <span
      aria-label={`${count} ${count === 1 ? 'Anhang' : 'Anhänge'}`}
      title={files.map((file) => file.name).join(', ')}
      className="flex items-center gap-1"
    >
      <AvatarGroup className="-space-x-1 *:data-[slot=avatar]:ring-1">
        {shown.map((file, index) => {
          const kind = FILE_KINDS[cloudFileType(file.name, file.type)];
          return (
            <Avatar key={index} className={cn(SQUARE_AVATAR, 'size-4! after:hidden')}>
              <AvatarFallback className={cn(kind.tile, kind.ink)}>
                <kind.icon className="size-3" />
              </AvatarFallback>
            </Avatar>
          );
        })}
      </AvatarGroup>
      {more > 0 && <span className="text-xs text-muted-foreground tabular-nums">+{more}</span>}
    </span>
  );
}
