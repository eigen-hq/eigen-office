import type { PhotoProvider, StockPhoto } from '@slider/shared';
import { useEffect, useRef } from 'react';
import { PhotoGrid, usePhotoTerm } from '@/features/viewer';
import { useBackdropPhotos } from '@/lib/api';

export { PhotoCredit } from '@/features/viewer';

/**
 * „Foto suchen“ for the background picture: the photo service's search, as for a slide's picture
 * (`PhotoGrid`) – in the page under its row, its field typed into at once; Esc closes it. Loaded
 * only when wanted (`AppearanceChoices`): it brings the viewer's photo grid along.
 */
export function BackdropPhotos({
  source,
  take,
  onClose,
  onError,
}: {
  source: PhotoProvider;
  take: (photo: StockPhoto) => Promise<void>;
  onClose: () => void;
  onError: (message: string) => void;
}) {
  const asked = usePhotoTerm();
  const search = useBackdropPhotos(asked.term, true);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    panel.current?.querySelector('input')?.focus();
  }, []);
  return (
    <div
      ref={panel}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        onClose();
      }}
    >
      <PhotoGrid
        large={false}
        autoFocus={false}
        asked={asked}
        search={search}
        columns={4}
        take={take}
        source={source}
        onError={onError}
      />
    </div>
  );
}
