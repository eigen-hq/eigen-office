import { PlusIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { useOwnEmoji } from '@/lib/workspace-emoji';
import { t } from '@/lib/i18n';

/** At the picker's end, for who may: a place to drop a picture in the emoji's place (`AddEmoji`), and back. */
export function AddOwnEmoji({
  adding,
  onChange,
}: {
  adding: boolean;
  onChange: (adding: boolean) => void;
}) {
  const { canAdd } = useOwnEmoji();
  if (!canAdd) return null;
  return (
    <Button
      onPress={() => onChange(!adding)}
      aria-pressed={adding}
      // It stands in a picker made anew then: the focus stays on it.
      autoFocus={adding}
      variant={adding ? 'secondary' : 'ghost'}
      size="icon-sm"
      className="ml-auto"
      aria-label={t('Eigenes Emoji hinzufügen')}
      title={t('Eigenes Emoji hinzufügen')}
    >
      <PlusIcon />
    </Button>
  );
}
