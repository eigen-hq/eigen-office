import { ArrowsInSimpleIcon, ArrowsOutSimpleIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { useAreaWide } from '../hooks/useCommunity';
import { t } from '@/lib/i18n';

/** An area over the whole page and back, left of its „Einstellungen“ (the user, 2026-12-22). */
export function AreaWideButton() {
  const area = useAreaWide();
  if (!area) return null;
  const label = area.wide ? t('Verkleinern') : t('Vergrößern');
  return (
    <Button variant="ghost" size="icon" aria-label={label} title={label} onPress={area.toggle}>
      {area.wide ? <ArrowsInSimpleIcon /> : <ArrowsOutSimpleIcon />}
    </Button>
  );
}
