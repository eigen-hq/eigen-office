import type { MailAttachment } from '@slider/shared';
import { formatFileSize } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { PendingUpload } from '../../hooks/useMailUploads';
import { Tag, TagGroup, TagList } from '@/components/ui/tag-group';
import { PaperclipIcon } from '@phosphor-icons/react';

/**
 * The files on a mail being written, as shadcn's chips that wrap (`Tag`, its ✕ removes): each with
 * its size; one on its way up fills as it goes (✕ stops it).
 */
export function MailUploads({
  uploads,
  pending,
  onRemove,
  className,
}: {
  uploads: readonly MailAttachment[];
  pending: readonly PendingUpload[];
  onRemove: (id: string) => void;
  className?: string;
}) {
  if (uploads.length + pending.length === 0) return null;
  const chips = [
    ...uploads.map((one) => ({ id: one.id, name: one.name, size: one.size, progress: undefined })),
    ...pending.map((one) => ({
      id: one.key,
      name: one.name,
      size: one.size,
      progress: one.progress,
    })),
  ];
  return (
    <TagGroup
      aria-label="Anhänge"
      onRemove={(keys) => keys.forEach((key) => onRemove(String(key)))}
    >
      <TagList items={chips} className={cn('flex min-w-0 flex-wrap items-center gap-1', className)}>
        {({ id, name, size, progress }) => (
          <Tag
            id={id}
            textValue={name}
            aria-busy={progress !== undefined || undefined}
            className="relative max-w-full min-w-0 overflow-hidden"
          >
            {progress !== undefined && (
              // How far up it is.
              <span
                aria-hidden
                style={{ width: `${Math.round(progress * 100)}%` }}
                className="absolute inset-y-0 left-0 bg-foreground/10"
              />
            )}
            <PaperclipIcon className="size-3 shrink-0 relative" />
            <span className="relative truncate">{name}</span>
            <span className="relative shrink-0 text-muted-foreground">
              {progress !== undefined ? `${Math.round(progress * 100)} %` : formatFileSize(size)}
            </span>
          </Tag>
        )}
      </TagList>
    </TagGroup>
  );
}
