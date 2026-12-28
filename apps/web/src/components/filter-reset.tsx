import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/**
 * At the foot of every „Filter“ menu while its icon is filled (the user, 2026-12-28): back to how the
 * list stands unfiltered.
 */
export function FilterReset({ onReset }: { onReset: () => void }) {
  const label = t('Auf Standard zurücksetzen');
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuGroup aria-label={label}>
        <DropdownMenuItem id=":standard" textValue={label} onAction={onReset}>
          <ArrowCounterClockwiseIcon />
          <span>{label}</span>
        </DropdownMenuItem>
      </DropdownMenuGroup>
    </>
  );
}
