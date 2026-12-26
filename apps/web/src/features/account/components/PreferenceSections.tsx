import { useId } from 'react';
import type { AccentColor } from '@slider/shared';
import { useUpdateMe } from '@/lib/api';
import { SettingRow } from '@/components/settings';
import { ColorSwatches } from '@/components/color-swatches';
import { showToast } from '@/lib/toast';

/**
 * „Deine Farbe“: the ring of your avatar, your own calendar, your caret in pages. Saved to the
 * account.
 */
export function ColorPicker({ color }: { color: AccentColor }) {
  const updateMe = useUpdateMe();
  const labelId = useId();
  const shown = updateMe.isPending ? (updateMe.variables.color ?? color) : color;
  const pick = (next: AccentColor) => {
    if (next === shown) return;
    updateMe.mutate(
      { color: next },
      { onError: () => showToast('Farbe konnte nicht gespeichert werden.', 'danger') },
    );
  };

  return (
    <SettingRow label="Deine Farbe" labelId={labelId}>
      <ColorSwatches
        value={shown}
        onChange={pick}
        labelledBy={labelId}
        disabled={updateMe.isPending}
      />
    </SettingRow>
  );
}
