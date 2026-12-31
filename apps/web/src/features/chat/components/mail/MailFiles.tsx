import { API_PREFIX, cloudFileType, type MailThreadSummary } from '@slider/shared';
import { AvatarMore } from '@/components/avatar-more';
import { Avatar, AvatarFallback, AvatarGroup, AvatarImage } from '@/components/ui/avatar';
import { FILE_KINDS } from '@/features/cloud';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import { SQUARE_AVATAR } from '@/lib/avatar-shape';
import { pluralize } from '@/lib/format';
import { t } from '@/lib/i18n';

/**
 * A mail conversation's files in Post's list („Anhang“, the user 2026-12-19): shadcn's avatar
 * group, one small avatar per file – its kind's symbol, as Cloud's – at most
 * `max` (`MAIL_LISTED_FILES`, fewer in a narrow column); more, the last says how many more („+2“).
 */
export function MailFiles({
  thread,
  max,
}: {
  thread: MailThreadSummary;
  /** Avatars at most, the count („+2“) among them. */
  max: number;
}) {
  const count = thread.attachments ?? 0;
  const files = thread.files ?? [];
  if (count === 0) return null;
  const shown = count > max ? files.slice(0, max - 1) : files;
  const more = count - shown.length;
  return (
    // shadcn's avatar group as it ships (the user, 2026-12-19): grey, overlapping, `sm` – square
    // as the senders' (`SQUARE_AVATAR`).
    // Each file's kind by its symbol, at the size shadcn gives a symbol in a `sm` group
    // (`AvatarGroupCount`'s `size-3`).
    <AvatarGroup aria-label={pluralize(count, t('Anhang'), t('Anhänge'))}>
      {shown.map((file) => {
        const type = cloudFileType(file.name, file.type);
        const kind = FILE_KINDS[type];
        return (
          // Its name on hover and focus – shadcn's tooltip, as the agents' marks (`AgentList`).
          <TooltipTrigger key={file.id}>
            <Avatar size="sm" role="img" aria-label={file.name} className={SQUARE_AVATAR}>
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
            <Tooltip>{file.name}</Tooltip>
          </TooltipTrigger>
        );
      })}
      <AvatarMore
        more={more}
        next={files[shown.length]?.name}
        unnamed={pluralize(more, t('weiterer Anhang'), t('weitere Anhänge'))}
      />
    </AvatarGroup>
  );
}
