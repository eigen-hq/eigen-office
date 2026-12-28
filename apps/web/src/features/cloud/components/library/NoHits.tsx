import { MagnifyingGlassIcon } from '@phosphor-icons/react';
import { Empty } from '../Empty';
import { t } from '@/lib/i18n';

/** A tab of „Bibliothek“ whose search finds nothing. */
export function NoHits({ label }: { label: string }) {
  return (
    <Empty
      icon={MagnifyingGlassIcon}
      title={t('Keine Treffer')}
      message={t('Kein Eintrag unter „{{label}}“ passt zu deiner Suche.', { label })}
    />
  );
}
