import type { PhotoProvider, StockPhoto } from '@slider/shared';
import { useEffect, useRef } from 'react';
import { PhotoGrid, usePhotoTerm } from '@/features/viewer';
import { useCoverPhotos, type CoverPhotosAt } from '@/lib/api';
import { IconButton } from '@/ui';

/**
 * „Foto suchen“ for a page's „Hintergrundbild“: the workspace's photo service, as for a slide's
 * picture (`PhotoGrid`) – in the page under its head, its field typed into at once; Esc or ✕
 * closes it, a photo taken does too. Loaded only when wanted: it brings the viewer's grid along.
 */
export function PageCoverPhotos({
  at,
  source,
  take,
  onClose,
  onError,
}: {
  /** The page's workspace's service, or (a head without a file) the workspace's. */
  at: CoverPhotosAt;
  source: PhotoProvider;
  take: (photo: StockPhoto) => Promise<void>;
  onClose: () => void;
  onError: (message: string) => void;
}) {
  const asked = usePhotoTerm();
  const search = useCoverPhotos(at, asked.term);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Opened from the head: where it opens shown, its field typed into.
    panel.current?.scrollIntoView({ block: 'nearest' });
    panel.current?.querySelector('input')?.focus({ preventScroll: true });
  }, []);
  return (
    <section
      ref={panel}
      aria-label="Hintergrundbild suchen"
      className="relative flex flex-col gap-3"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        onClose();
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-body font-medium text-fg">Hintergrundbild suchen</h2>
        <IconButton icon="close" label="Schließen" size="compact" onClick={onClose} />
      </div>
      <PhotoGrid
        large={false}
        autoFocus={false}
        asked={asked}
        search={search}
        columns={5}
        take={take}
        source={source}
        onError={onError}
      />
    </section>
  );
}
