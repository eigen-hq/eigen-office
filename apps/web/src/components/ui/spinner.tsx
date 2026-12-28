import { cn } from '@/lib/utils';

import { SpinnerGapIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

function Spinner({ className, ...props }: React.ComponentProps<'svg'>) {
  return (
    <SpinnerGapIcon
      data-slot="spinner"
      role="status"
      aria-label={t('Lädt')}
      className={cn('size-4 animate-spin', className)}
      {...props}
    />
  );
}

export { Spinner };
