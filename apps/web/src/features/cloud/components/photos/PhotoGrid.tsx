import {
  PROVIDER_LABELS,
  STOCK_HOMES,
  stockLink,
  type PhotoProvider,
  type StockPhoto,
} from '@slider/shared';
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { PhotoPages } from '@/lib/api';
import { isModKey } from '@/lib/keyboard';
import { cn, Spinner, TextField } from '@/ui';
import { useTypeIntoField } from './useTypeIntoField';
import type { usePhotoTerm } from './photo-term';

/**
 * The workspace's photo service (Unsplash, Pexels) searched – a page's cover: the photos found,
 * small, each with its photographer. `useSearch` asks the service, `onError` says what went wrong.
 */
export function PhotoGrid({
  large,
  autoFocus,
  asked: { query, setQuery, term },
  search,
  columns,
  take,
  source,
  onError,
  slots,
}: {
  large: boolean;
  autoFocus: boolean;
  /**
   * Where its field and its credit stand instead of over and under the photos – a page's head
   * (`PageCoverPhotos`); the photos then as tall as the page, which scrolls them.
   */
  slots?: { field: HTMLElement | null; credit: HTMLElement | null };
  /** {@link usePhotoTerm}. */
  asked: ReturnType<typeof usePhotoTerm>;
  /** The photos for its term, page by page (empty: at random). */
  search: PhotoPages;
  columns: number;
  take: (photo: StockPhoto) => Promise<void>;
  source: PhotoProvider;
  onError: (message: string) => void;
}) {
  const [picking, setPicking] = useState<string | null>(null);

  const photos = allPhotos(search);
  // Near the grid's end the next page comes (`usePhotoPages`): what follows is there before one
  // reaches it, no button, no spinner – the photos just go on.
  const endRef = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = search;
  useEffect(() => {
    const end = endRef.current;
    if (!end || !hasNextPage || isFetchingNextPage) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) void fetchNextPage();
      },
      { root: slots ? null : gridRef.current, rootMargin: '600px 0px' },
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, slots, photos.length]);
  // The service the photos came from – what was asked, until there are some.
  const shownSource = photos[0]?.credit.source ?? source;
  // The photo the arrows are on – the photos' one stop for Tab; back to the first for a new search.
  const [cursor, setCursor] = useState({ term, index: 0 });
  const current = cursor.term === term ? Math.min(cursor.index, photos.length - 1) : 0;
  const gridRef = useRef<HTMLDivElement>(null);
  const focusPhoto = (index: number) => {
    const next = Math.max(0, Math.min(photos.length - 1, index));
    setCursor({ term, index: next });
    gridRef.current?.querySelectorAll<HTMLButtonElement>('button[data-photo]')[next]?.focus();
  };
  const onGridKeyDown = (event: ReactKeyboardEvent) => {
    if (isModKey(event) || event.altKey) return;
    const step: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -columns,
      ArrowDown: columns,
      Home: -photos.length,
      End: photos.length,
    };
    const by = step[event.key];
    if (by === undefined) return;
    // Not the viewer's: ← → and Home/End would turn the slides.
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'ArrowUp' && current < columns) fieldRef.current?.focus();
    else focusPhoto(current + by);
  };

  // Opened by hand, focus outside a field: typing writes the search, Tab and ↓ go into the
  // photos. Space, Delete, ← → and ⌘ keys stay with the editor and the picture.
  const fieldRef = useRef<HTMLInputElement>(null);
  useTypeIntoField(fieldRef, autoFocus, (event) => {
    const unfocused = event.target === document.body || event.target === document.documentElement;
    const intoPhotos =
      unfocused &&
      photos.length > 0 &&
      ((event.key === 'Tab' && !event.shiftKey) || event.key === 'ArrowDown') &&
      !isModKey(event) &&
      !event.altKey;
    if (!intoPhotos) return false;
    event.preventDefault();
    event.stopPropagation();
    focusPhoto(current);
    return true;
  });
  // Typed already: the caret after it.
  useEffect(() => {
    const field = fieldRef.current;
    if (autoFocus && field && document.activeElement === field)
      field.setSelectionRange(field.value.length, field.value.length);
  }, [autoFocus]);

  const pick = async (photo: StockPhoto) => {
    if (picking) return;
    setPicking(photo.id);
    try {
      await take(photo);
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Das Foto ließ sich nicht holen.');
    } finally {
      setPicking(null);
    }
  };

  const field = (
    <TextField
      ref={fieldRef}
      icon="search"
      autoFocus={autoFocus}
      aria-label="Fotos suchen"
      placeholder="Fotos suchen, z. B. Teamarbeit"
      value={query}
      onChange={(event) => setQuery(event.target.value)}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowDown' || photos.length === 0) return;
        event.preventDefault();
        focusPhoto(current);
      }}
      trailing={search.isFetching && !isFetchingNextPage ? <Spinner size="sm" /> : undefined}
    />
  );
  const credit = (
    <p className="text-caption text-fg-subtle">
      Fotos von{' '}
      <a
        href={stockLink(STOCK_HOMES[shownSource], shownSource)}
        target="_blank"
        rel="noopener noreferrer"
        className="underline decoration-fg-subtle/50 underline-offset-2 hover:text-fg"
      >
        {PROVIDER_LABELS[shownSource]}
      </a>
    </p>
  );
  return (
    <div
      className="flex flex-col gap-2"
      // `typing`: opened by hand, it takes Tab from the editor (`EditingProvider`).
      data-stock-search={autoFocus ? 'typing' : ''}
    >
      {slots ? slots.field && createPortal(field, slots.field) : field}
      {search.isError && (
        <p className="text-caption text-danger">
          {search.error instanceof Error ? search.error.message : 'Die Suche ging nicht.'}
        </p>
      )}
      {term && search.isSuccess && photos.length === 0 && (
        <p className="text-caption text-fg-subtle">Nichts gefunden – andere Wörter?</p>
      )}
      {photos.length > 0 && (
        <div
          ref={gridRef}
          data-stock-results=""
          onKeyDown={onGridKeyDown}
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
          className={cn(
            'grid content-start gap-2',
            !slots && 'overflow-y-auto pr-0.5',
            !slots && (large ? 'max-h-[min(560px,60vh)]' : 'max-h-80'),
          )}
        >
          {photos.map((photo, index) => (
            <div
              key={photo.id}
              // 4:3 by its padding, not `aspect-ratio`: in the scrolling grid that gave way and
              // the tiles slid over each other.
              className="group relative h-0 overflow-hidden rounded-thumb pb-[75%]"
              style={{ backgroundColor: photo.color ?? undefined }}
            >
              <button
                type="button"
                data-photo=""
                tabIndex={index === current ? 0 : -1}
                onFocus={() => setCursor({ term, index })}
                title={photo.description ?? `Foto von ${photo.credit.name}`}
                aria-label={`Foto von ${photo.credit.name} nehmen`}
                disabled={picking !== null}
                onClick={() => void pick(photo)}
                className="absolute inset-0 outline-none focus-visible:ring-2 focus-visible:ring-fg/60 focus-visible:ring-inset"
              >
                <img
                  src={photo.thumbUrl}
                  alt=""
                  loading="lazy"
                  draggable={false}
                  className={cn(
                    'size-full object-cover transition-opacity',
                    picking && picking !== photo.id && 'opacity-40',
                  )}
                />
              </button>
              {/* Who took it, linked – on hover, like Unsplash itself shows it. */}
              <a
                href={stockLink(photo.credit.profileUrl, photo.credit.source)}
                // The arrows walk the photos; the credit is for the pointer.
                tabIndex={-1}
                target="_blank"
                rel="noopener noreferrer"
                className="absolute inset-x-0 bottom-0 truncate bg-scrim dark-ink px-1.5 py-0.5 text-tiny leading-4 text-fg opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
              >
                {photo.credit.name}
              </a>
              {picking === photo.id && (
                <span className="absolute inset-0 flex items-center justify-center bg-scrim">
                  <Spinner size="sm" label="Foto wird geholt" />
                </span>
              )}
            </div>
          ))}
          {hasNextPage && <div ref={endRef} aria-hidden className="col-span-full h-px" />}
        </div>
      )}
      {slots ? slots.credit && createPortal(credit, slots.credit) : credit}
    </div>
  );
}

/** Every page's photos in order, each once – a service may show one again on a later page. */
function allPhotos(search: PhotoPages): StockPhoto[] {
  const seen = new Set<string>();
  return (search.data?.pages ?? [])
    .flatMap((page) => page.photos)
    .filter((photo) => !seen.has(photo.id) && seen.add(photo.id));
}
