import { ImageIcon } from '@phosphor-icons/react';
import { ActionMenu, type MenuAction } from '@/components/action-menu';
import { Badge } from '@/components/ui/badge';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';

/**
 * What changes a picture, on the picture itself (the user, 2026-12-28): „Ändern“ comes as the pointer
 * is over it or the keys are on it, a press anywhere on it opens what can be done – the picture clear
 * then: a banner shows on it as the menu goes over it. On touch, where nothing hovers, the word
 * stands at its foot. Its place: a `relative` box around the picture.
 */
export function PictureChange({
  label,
  title,
  actions,
  busy = false,
  className,
}: {
  /** What it changes: „Profilbild ändern“. */
  label: string;
  /** Where the picture shows, on hover – where that does not go without saying. */
  title?: string;
  actions: readonly MenuAction[];
  /** On its way up: shown without a pointer too, nothing else to pick till then. */
  busy?: boolean;
  /** The picture's corners. */
  className: string;
}) {
  return (
    <ActionMenu
      label={label}
      actions={busy ? actions.map((action) => ({ ...action, disabled: true })) : actions}
      className="absolute inset-0"
      align="start"
      triggerPlain
      {...(title && { triggerTitle: title })}
      triggerClassName={cn('group/picture block size-full overflow-hidden', className)}
      triggerChip={
        <span
          className={cn(
            'flex size-full items-center justify-center bg-background/50 opacity-0 transition-opacity',
            'group-hover/picture:opacity-100 group-focus-visible/picture:opacity-100',
            'pointer-coarse:items-end pointer-coarse:bg-transparent pointer-coarse:pb-2 pointer-coarse:opacity-100',
            busy && 'opacity-100',
          )}
        >
          <Badge variant="secondary">
            {busy ? <Spinner data-icon="inline-start" /> : <ImageIcon data-icon="inline-start" />}
            Ändern
          </Badge>
        </span>
      }
    />
  );
}
