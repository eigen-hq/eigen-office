import type { PhotoProvider, StockPhoto } from '@slider/shared';
import { useEffect, useRef } from 'react';
import { PhotoGrid } from './photos/PhotoGrid';
import { usePhotoTerm } from './photos/photo-term';
import { useCoverPhotos, type CoverPhotosAt } from '@/lib/api';
import { useCoverPhotoHead } from '../hooks/useCoverPhotoHead';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/icon';

/**
 * „Foto suchen“ for a page's „Hintergrundbild“: the workspace's photo service, as for a slide's
 * picture (`PhotoGrid`) – in the page under its head, its field typed into at once; Esc or ✕
 * closes it, a photo taken does too. Loaded only when wanted: it brings the viewer's grid along.
 * On a Cloud page (`useCoverPhotoHead`) its field stands in the head's toolbar, its credit at the
 * path beside „Hintergrundbild suchen“, only the photos in the page.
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
  const head = useCoverPhotoHead();
  const slots = head ? { field: head.field, credit: head.credit } : undefined;
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  const open = head?.open;
  const done = head?.done;
  useEffect(() => {
    if (!open || !done) return;
    open(() => close.current());
    return done;
  }, [open, done]);
  useEffect(() => {
    // Opened from the head: where it opens shown, its field typed into.
    panel.current?.scrollIntoView({ block: 'nearest' });
    (slots?.field ?? panel.current)?.querySelector('input')?.focus({ preventScroll: true });
  }, [slots?.field]);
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
      {!slots && (
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-body font-medium text-fg">Hintergrundbild suchen</h2>
          <Button
            aria-label="Schließen"
            size="icon-sm"
            onPress={onClose}
            variant="ghost"
            title="Schließen"
          >
            <Icon name="close" />
          </Button>
        </div>
      )}
      <PhotoGrid
        large={false}
        autoFocus={false}
        asked={asked}
        search={search}
        columns={5}
        take={take}
        source={source}
        onError={onError}
        slots={slots}
      />
    </section>
  );
}
