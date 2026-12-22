import { MagnifyingGlassIcon } from '@phosphor-icons/react';
import { Empty } from '../Empty';

/** A tab of „Bibliothek“ whose search finds nothing. */
export function NoHits({ label }: { label: string }) {
  return (
    <Empty
      icon={MagnifyingGlassIcon}
      title="Keine Treffer"
      message={`Kein Eintrag unter „${label}“ passt zu deiner Suche.`}
    />
  );
}
