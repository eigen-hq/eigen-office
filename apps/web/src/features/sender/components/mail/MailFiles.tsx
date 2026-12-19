import { cloudFileType, MAIL_LISTED_FILES, type MailThreadSummary } from '@slider/shared';
import { Avatar, AvatarFallback, AvatarGroup, AvatarGroupCount } from '@/components/ui/avatar';
import { SQUARE_AVATAR } from '@/lib/avatar-shape';
import { cn } from '@/lib/utils';
import { FILE_KINDS } from '@/features/cloud';

/**
 * A mail conversation's files in Post's list („Anhang“, the user 2026-12-19): shadcn's avatar
 * group, one small avatar per file – its kind's symbol and tint, as Cloud draws it – at most
 * `MAIL_LISTED_FILES`; more, the last says how many more („+2“).
 */
export function MailFiles({ thread }: { thread: MailThreadSummary }) {
  const count = thread.attachments ?? 0;
  const files = thread.files ?? [];
  if (count === 0) return null;
  const shown = count > MAIL_LISTED_FILES ? files.slice(0, MAIL_LISTED_FILES - 1) : files;
  const more = count - shown.length;
  return (
    // shadcn's avatar group as it ships – overlapping, each ringed in the page's colour – at
    // shadcn's `sm`, 24px (the user, 2026-12-19); the tint over the page's colour, so none shows through.
    <AvatarGroup
      aria-label={`${count} ${count === 1 ? 'Anhang' : 'Anhänge'}`}
      title={files.map((file) => file.name).join(', ')}
      // As much over each other as shadcn's docs show at its own size (8 of 32px): a quarter.
      className="-space-x-1.5"
    >
      {shown.map((file, index) => {
        const kind = FILE_KINDS[cloudFileType(file.name, file.type)];
        return (
          <Avatar key={index} size="sm" className={cn(SQUARE_AVATAR, 'bg-background after:hidden')}>
            <AvatarFallback className={cn(kind.tile, kind.ink)}>
              <kind.icon className="size-4" />
            </AvatarFallback>
          </Avatar>
        );
      })}
      {more > 0 && (
        <AvatarGroupCount className="rounded-[25%] text-xs tabular-nums">+{more}</AvatarGroupCount>
      )}
    </AvatarGroup>
  );
}
