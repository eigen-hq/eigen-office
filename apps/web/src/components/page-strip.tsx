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
import { SWIPE_QUIET_MS, useMotionTiming, wheelX } from '@/components/motion';
import { Skeleton } from '@/components/ui/skeleton';
import { t } from '@/lib/i18n';

/**
 * A file's pages one at a time – shadcn's carousel (Embla): dragged or swiped, stepped with the
 * arrows over it or ← → once in it, „Seite 2 von 6“ under it (`counted`). The first page is its small
 * picture (`small`), the sharp one drawn over it; the box takes the pages' shape (`ratio`), so nothing jumps. Cloud's
 * preview of a file and a document sent in the chats are this one strip; they say where the pages
 * come from.
 */
export function PageStrip({
  count,
  ratio,
  pageSrc,
  small,
  onShape,
  counted = true,
  maxHeight,
  maxWidth = Infinity,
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
  /** „Seite 2 von 6“ under it; not in a file's details (the user, 2026-12-27). */
  counted?: boolean;
  /**
   * Sized by its pages rather than its place (a message): at most this tall (px), as wide as its
   * pages' shape makes it then – at most `maxWidth` and its place.
   */
  maxHeight?: number;
  maxWidth?: number;
}) {
  const [api, setApi] = useState<CarouselApi>();
  const [current, setCurrent] = useState(0);
  const { still } = useMotionTiming();
  useEffect(() => {
    if (!api) return;
    const read = () => setCurrent(api.selectedScrollSnap());
    read();
    api.on('select', read).on('reInit', read);
    return () => {
      api.off('select', read).off('reInit', read);
    };
  }, [api]);

  // „Bewegung reduzieren“, which Embla does not know: let go, the page is there at once.
  useEffect(() => {
    if (!api || !still) return;
    const jump = () => api.scrollTo(api.selectedScrollSnap(), true);
    api.on('pointerUp', jump);
    return () => void api.off('pointerUp', jump);
  }, [api, still]);

  useEffect(() => (api ? turnByWheel(api) : undefined), [api]);

  return (
    <section
      aria-label={t('Vorschau')}
      className="flex max-w-full flex-col gap-2"
      style={
        maxHeight
          ? { width: Math.round(Math.min(maxHeight * ratio, maxWidth)), maxWidth: '100%' }
          : undefined
      }
    >
      <Carousel
        setApi={setApi}
        // One page alone is not dragged: a swipe is the message's or the panel's around it.
        opts={{ watchDrag: count > 1, ...(still && { duration: 0 }) }}
        tabIndex={0}
        // The ways there is a page to go to: there a swipe is the strip's (`takesSwipe`).
        data-pages={cn(current > 0 && 'before', current < count - 1 && 'after')}
        // In place of shadcn's, which takes ⌘/Alt/Strg + arrow too: those stay the browser's.
        onKeyDownCapture={(event) => {
          const turn = { ArrowLeft: api?.scrollPrev, ArrowRight: api?.scrollNext }[event.key];
          if (!turn || event.metaKey || event.altKey || event.ctrlKey) return;
          event.preventDefault();
          turn();
        }}
        aria-roledescription={t('Seiten')}
        aria-label={t('Seite {{value}} von {{number}}', { value: current + 1, number: count })}
        className="group overflow-hidden"
      >
        <CarouselContent>
          {Array.from({ length: count }, (_, index) => (
            <CarouselItem key={index} aria-roledescription={t('Seite')}>
              <Page
                src={pageSrc(index)}
                under={index === 0 ? small : null}
                ratio={ratio}
                label={t('Seite {{value}}', { value: index + 1 })}
                onShape={index === 0 ? onShape : undefined}
              />
            </CarouselItem>
          ))}
        </CarouselContent>
        {count > 1 && (
          <>
            <CarouselPrevious
              excludeFromTabOrder
              aria-label={t('Vorige Seite')}
              title={t('Vorige Seite')}
              className={cn(STEP, 'left-2')}
            />
            <CarouselNext
              excludeFromTabOrder
              aria-label={t('Nächste Seite')}
              title={t('Nächste Seite')}
              className={cn(STEP, 'right-2')}
            />
          </>
        )}
      </Carousel>
      {counted && count > 1 && (
        <p className="text-center text-xs text-muted-foreground tabular-nums">
          {t('Seite')} {current + 1} {t('von')} {count}
        </p>
      )}
    </section>
  );
}

/** So far (px) two fingers go on a trackpad until the page turns. */
const TURN_PX = 30;

/**
 * Two fingers on a trackpad turn one page a swipe – Embla knows no wheel. A swipe where there is no
 * page that way is left to what is around it (a panel swiped out). Running on after it turned, the
 * trackpad turns no second one and moves nothing else: only faster again after it faded is it a new
 * swipe, as in the calendar (`CalendarStrip`).
 */
function turnByWheel(api: NonNullable<CarouselApi>) {
  const strip = api.rootNode();
  let own: boolean | null = null;
  let turned = false;
  let pulled = 0;
  let last = 0;
  let peak = 0;
  let least = 0;
  let quiet = 0;
  const onWheel = (event: WheelEvent) => {
    if (event.ctrlKey) return; // a pinch
    const by = wheelX(event);
    const size = Math.abs(by);
    own ??=
      (event.shiftKey || size > Math.abs(event.deltaY)) &&
      (by < 0 ? api.canScrollPrev() : api.canScrollNext());
    window.clearTimeout(quiet);
    quiet = window.setTimeout(() => {
      own = null;
      turned = false;
      pulled = last = peak = least = 0;
    }, SWIPE_QUIET_MS);
    if (!own) return;
    event.preventDefault();
    const again =
      Math.sign(by) !== Math.sign(last) ||
      (least < peak / 2 && size > Math.max(3 * least, 6) && size > Math.abs(last));
    if (turned && by && again) {
      turned = false;
      pulled = peak = 0;
    }
    if (by) last = by;
    if (size >= peak) peak = least = size;
    else least = Math.min(least, size);
    pulled += by;
    if (turned || Math.abs(pulled) < TURN_PX) return;
    turned = true;
    if (pulled < 0) api.scrollPrev();
    else api.scrollNext();
  };
  strip.addEventListener('wheel', onWheel, { passive: false });
  return () => {
    window.clearTimeout(quiet);
    strip.removeEventListener('wheel', onWheel);
  };
}

/**
 * The arrows over the page (shadcn's carousel buttons), in from the edges, shown on hover. Out of
 * the Tab order: ← → step once the strip has the focus.
 */
const STEP = 'opacity-0 group-hover:opacity-100 disabled:invisible pointer-coarse:hidden';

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
    <div className="relative w-full" style={{ aspectRatio: ratio }}>
      {!under && !shown && <Skeleton className="absolute inset-0" />}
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
