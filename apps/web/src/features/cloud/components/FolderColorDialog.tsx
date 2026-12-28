import { useId, useState } from 'react';
import type { CloudAreaColor, CloudNode } from '@slider/shared';
import { AreaColorPicker } from '@/components/area-color-picker';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { t } from '@/lib/i18n';

/**
 * „Farbe“: a folder's colour – none (the plain folder), one on offer, or one of
 * one's own.
 */
export function FolderColorDialog({
  node,
  onClose,
  onPick,
}: {
  node: CloudNode;
  onClose: () => void;
  onPick: (color: CloudAreaColor | null) => void;
}) {
  const label = useId();
  const [color, setColor] = useState<CloudAreaColor | null>(node.color ?? null);
  return (
    <ConfirmDialog
      onClose={onClose}
      title={t('Farbe des Ordners')}
      tone="primary"
      confirmLabel={t('Sichern')}
      onConfirm={() => onPick(color)}
    >
      <div className="flex flex-col gap-2">
        <span id={label} className="truncate text-xs text-muted-foreground">
          {node.name}
        </span>
        <AreaColorPicker value={color} onChange={setColor} labelledBy={label} none />
      </div>
    </ConfirmDialog>
  );
}
