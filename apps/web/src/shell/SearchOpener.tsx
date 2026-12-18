import { useEffect, useEffectEvent } from 'react';
import { useNavigate } from 'react-router';
import { isSearchKey } from '@/lib/keyboard';
import { searchKeyLabel } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { overlayOpen } from '@/lib/overlays';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/icon';
import { Kbd } from '@/components/ui/kbd';

export const SEARCH_LABEL = 'Dateien, Bereiche, Chats, Personen und Mails suchen';

/**
 * The apps' search (Cloud, Sender): no field of its own – it opens the search's page, typed into
 * in its head (Cloud's `SearchResults`), as ⇧⌘F does (`useSearchKey`). The page is as wide as the
 * window, not the bar (the user, 2026-12-16: „Dann bin ich ja gar nicht limitiert durch die Breite
 * der Suchleiste“). In the side bar's row a quiet button, in the header (narrow) a magnifier.
 */
export function SearchOpener({
  inBar,
  active = false,
  onOpen,
}: {
  inBar?: boolean;
  /** The search's page is open. */
  active?: boolean;
  onOpen: () => void;
}) {
  if (!inBar)
    return (
      <Button
        aria-label={SEARCH_LABEL}
        title={`Suchen (${searchKeyLabel('main')})`}
        variant="outline"
        size="icon-lg"
        onPress={onOpen}
      >
        <Icon name="search" />
      </Button>
    );
  return (
    <Button
      variant="ghost"
      aria-label={SEARCH_LABEL}
      aria-pressed={active}
      onPress={onOpen}
      // At the row's end, the shortcut before the magnifier – no word (the user, 2026-12-16).
      size="lg"
      // At the row's end, the shortcut before the magnifier – no word (the user, 2026-12-16).
      className={cn('ml-auto gap-2 px-2 text-fg-subtle', active && 'text-fg')}
    >
      <Kbd>{searchKeyLabel('main')}</Kbd>
      <Icon name="search" data-icon="inline-end" />
    </Button>
  );
}

/**
 * In the history entry the search's page was opened into (from Sender, or in Cloud): closing it
 * steps back there, not to Cloud's start (`useBarSearch`).
 */
export const SEARCH_OPENED = { searchOpened: true } as const;

/** From outside Cloud (Sender): its search's page, the same one – nothing typed yet. */
export function useOpenSearchPage(workspaceId: string) {
  const navigate = useNavigate();
  return () => void navigate(`${routes.cloud(workspaceId)}?suche=`, { state: SEARCH_OPENED });
}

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
