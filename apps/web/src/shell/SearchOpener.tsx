import { useEffect, useEffectEvent } from 'react';
import { isSearchKey } from '@/lib/keyboard';
import { searchKeyLabel } from '@/lib/platform';
import { overlayOpen } from '@/lib/overlays';
import { Button } from '@/components/ui/button';
import { MagnifyingGlassIcon } from '@phosphor-icons/react';

const SEARCH_LABEL = 'Dateien, Bereiche, Chats, Personen und Mails suchen';

/**
 * The apps' search (Cloud, Sender): no field of its own – it opens the search's page, typed into
 * in its head (Cloud's `SearchResults`), as ⇧⌘F does (`useSearchKey`). A magnifier in the narrow
 * header; the side bar has none (the user, 2026-12-22), there ⇧⌘F alone opens it.
 */
export function SearchOpener({ onOpen }: { onOpen: () => void }) {
  return (
    <Button
      aria-label={SEARCH_LABEL}
      title={`Suchen (${searchKeyLabel('main')})`}
      variant="outline"
      size="icon-lg"
      onPress={onOpen}
    >
      <MagnifyingGlassIcon />
    </Button>
  );
}

/**
 * In the history entry the search's page was opened into (from Sender, or in Cloud): closing it
 * steps back there, not to Cloud's start (`useBarSearch`).
 */
export const SEARCH_OPENED = { searchOpened: true } as const;

/** ⇧⌘F anywhere in the app opens the search's page – folded bar or not. */
export function useSearchKey(onOpen: () => void) {
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!isSearchKey(event, 'main') || overlayOpen({ kinds: ['dialog'] })) return;
    event.preventDefault();
    onOpen();
  });
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
