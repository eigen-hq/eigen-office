import { cn } from '@/lib/utils';
import { PushPinIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** A chat or mail pinned to the top of its list („Angepinnt“): filled, in the ink of its row. */
export function PinnedMark({ className }: { className?: string }) {
  return (
    <PushPinIcon
      weight="fill"
      className={cn('size-3.5 shrink-0', className)}
      aria-label={t('Angepinnt')}
      role="img"
    />
  );
}
