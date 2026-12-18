import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from '@/components/ui/carousel';

/**
 * A file's pages one at a time – shadcn's carousel (Embla): dragged or swiped, stepped with the
 * arrows over it or ← → once in it, „Seite 2 von 6“ under it. The first page is its small
 * picture (`small`), the sharp one drawn over it; the box takes the pages' shape (`ratio`), so nothing jumps. Cloud's
 * preview of a file and a document sent in Sender are this one strip; they say where the pages
 * come from.
 */
export function PageStrip({
  count,
  ratio,
  pageSrc,
  small,
  onShape,
  maxHeight,
  maxWidth = Infinity,
  className,
}: {
  /** How many pages; one until known. */
  count: number;
  /** The pages' width / height. */
  ratio: number;
  /** Where page `index` (0-based) is drawn sharp; `null` while it cannot be asked for yet. */
  pageSrc: (index: number) => string | null;
  /** The first page drawn small, shown until the sharp one is there. */
  small: string | null;
  /** The small picture's shape once it loaded. */
  onShape?: (ratio: number) => void;
  /**
   * Sized by its pages rather than its place (a message): at most this tall (px), as wide as its
   * pages' shape makes it then – at most `maxWidth` and its place.
   */
  maxHeight?: number;
  maxWidth?: number;
  className?: string;
}) {
  const [api, setApi] = useState<CarouselApi>();
  const [current, setCurrent] = useState(0);
  useEffect(() => {
    if (!api) return;
    const read = () => setCurrent(api.selectedScrollSnap());
    read();
    api.on('select', read).on('reInit', read);
    return () => {
      api.off('select', read).off('reInit', read);
    };
  }, [api]);

  return (
    <section
      aria-label="Vorschau"
      className={cn('flex max-w-full flex-col gap-2', className)}
      style={
        maxHeight
          ? { width: Math.round(Math.min(maxHeight * ratio, maxWidth)), maxWidth: '100%' }
          : undefined
      }
    >
      <Carousel
        setApi={setApi}
        tabIndex={0}
        aria-roledescription="Seiten"
        aria-label={`Seite ${current + 1} von ${count}`}
        className="group overflow-hidden rounded-thumb bg-surface-1 ring-hairline outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <CarouselContent className="ml-0">
          {Array.from({ length: count }, (_, index) => (
            <CarouselItem key={index} aria-roledescription="Seite" className="pl-0">
              <Page
                src={pageSrc(index)}
                under={index === 0 ? small : null}
                ratio={ratio}
                label={`Seite ${index + 1}`}
                onShape={index === 0 ? onShape : undefined}
              />
            </CarouselItem>
          ))}
        </CarouselContent>
        {count > 1 && (
          <>
            <CarouselPrevious
              variant="ghost"
              size="icon"
              aria-label="Vorige Seite"
              title="Vorige Seite"
              tabIndex={-1}
              className={cn(STEP, 'left-2')}
            />
            <CarouselNext
              variant="ghost"
              size="icon"
              aria-label="Nächste Seite"
              title="Nächste Seite"
              tabIndex={-1}
              className={cn(STEP, 'right-2')}
            />
          </>
        )}
      </Carousel>
      {count > 1 && (
        <p className="text-center text-xs text-fg-subtle tabular-nums">
          Seite {current + 1} von {count}
        </p>
      )}
    </section>
  );
}

/**
 * The arrows over the page, on its scrim (`glass-dark`, light in either theme), in from the
 * edges. Out of the Tab order: ← → step once the strip has the focus.
 */
const STEP =
  'glass-dark text-fg opacity-0 group-hover:opacity-100 disabled:invisible pointer-coarse:hidden';

/** One page: its picture once drawn, over the small one (the first page) or a quiet ground. */
function Page({
  src,
  under,
  ratio,
  label,
  onShape,
}: {
  src: string | null;
  under: string | null;
  ratio: number;
  label: string;
  onShape?: ((ratio: number) => void) | undefined;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div
      className={cn('relative w-full', !under && !shown && 'skeleton')}
      style={{ aspectRatio: ratio }}
    >
      {under && (
        <img
          src={under}
          alt=""
          draggable={false}
          onLoad={(event) => {
            const image = event.currentTarget;
            if (image.naturalWidth && image.naturalHeight) {
              onShape?.(image.naturalWidth / image.naturalHeight);
            }
          }}
          className="absolute inset-0 size-full object-contain"
        />
      )}
      {src && (
        <img
          src={src}
          alt={label}
          loading="lazy"
          draggable={false}
          onLoad={() => setShown(true)}
          className={cn(
            'absolute inset-0 size-full object-contain',
            shown ? 'opacity-100' : 'opacity-0',
          )}
        />
      )}
    </div>
  );
}
