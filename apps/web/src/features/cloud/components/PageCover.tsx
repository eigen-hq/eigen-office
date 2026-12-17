import type { PageCover } from '@slider/shared/page';
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { pageCoverFileUrl } from '@/lib/api';
import { prefersReducedMotion } from '@/lib/motion';
import { Button, cn, GlassPanel } from '@/ui';

/*
 * A page's „Hintergrundbild“ behind its path, title and tools (`CloudPage` › `cover`): a photo of
 * the workspace's photo service with its credit, or a picture or video of one's own. A video
 * plays without sound, over and over or on to its end and back; with less motion asked for it
 * stands at its first picture.
 */

// The photo search brings the viewer's grid along: loaded only when wanted.
export const PageCoverPhotos = lazy(() =>
  import('./PageCoverPhotos').then((module) => ({ default: module.PageCoverPhotos })),
);

// The credit comes with the viewer's photo parts: loaded only where a photo is shown.
const PhotoCredit = lazy(() =>
  import('@/features/viewer').then((module) => ({ default: module.PhotoCredit })),
);

/**
 * Played backwards by setting its time back as the clock runs (no browser plays backwards): a
 * step only once the last one is shown, so a slow seek skips pictures, never slows it down.
 */
function useBounce(video: HTMLVideoElement | null, on: boolean) {
  useEffect(() => {
    if (!video || !on) return;
    let frame = 0;
    let from = 0;
    let began = 0;
    const back = (now: number) => {
      if (!began) began = now;
      const to = from - (now - began) / 1000;
      if (to <= 0) {
        video.currentTime = 0;
        void video.play().catch(() => {});
        return;
      }
      if (!video.seeking) video.currentTime = to;
      frame = requestAnimationFrame(back);
    };
    const ended = () => {
      from = Number.isFinite(video.duration) ? video.duration : video.currentTime;
      began = 0;
      frame = requestAnimationFrame(back);
    };
    video.addEventListener('ended', ended);
    return () => {
      video.removeEventListener('ended', ended);
      cancelAnimationFrame(frame);
    };
  }, [video, on]);
}

function CoverVideo({
  src,
  bounce,
  style,
  onRatio,
}: {
  src: string;
  bounce: boolean;
  style: CSSProperties;
  onRatio?: (ratio: number) => void;
}) {
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const still = prefersReducedMotion();
  useBounce(video, bounce && !still);
  return (
    <video
      ref={setVideo}
      key={`${src}:${bounce}`}
      src={src}
      muted
      playsInline
      autoPlay={!still}
      loop={!bounce && !still}
      preload="auto"
      disablePictureInPicture
      aria-hidden
      className="size-full object-cover"
      style={style}
      onLoadedMetadata={(event) => {
        const { videoWidth, videoHeight } = event.currentTarget;
        if (videoWidth > 0) onRatio?.(videoHeight / videoWidth);
      }}
    />
  );
}

/** The pictures of heads seen lately, loaded and decoded: each view of a place mounts its head anew. */
const coverImages = new Map<string, HTMLImageElement>();
const KEPT_COVERS = 12;

/**
 * A head's picture: the same `<img>` element for the same file, moved into the new head before it
 * is painted. A new element waited on the server (the file is `no-cache`) whenever the browser had
 * let go of its copy – every few switches of tabs the head stood empty for a moment.
 */
function CoverImage({
  src,
  position,
  onRatio,
}: {
  src: string;
  position: string;
  onRatio?: (ratio: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const ratio = useRef(onRatio);
  const shownImage = useRef<HTMLImageElement | null>(null);
  useLayoutEffect(() => {
    ratio.current = onRatio;
  });
  useLayoutEffect(() => {
    let image = coverImages.get(src);
    // One shown in another head at once (a column beside) stays there: this one gets its own. One
    // that failed to load (a passing error) is fetched again.
    const failed = image?.complete && image.naturalWidth === 0;
    if (image && !image.isConnected && !failed) {
      coverImages.delete(src);
    } else {
      image = document.createElement('img');
      image.alt = '';
      image.draggable = false;
      image.decoding = 'sync';
      image.className = 'size-full object-cover';
      image.src = src;
    }
    // Last seen last: the oldest go first.
    coverImages.set(src, image);
    if (coverImages.size > KEPT_COVERS) coverImages.delete(coverImages.keys().next().value!);
    const shown = image;
    const measure = () => {
      if (shown.naturalWidth > 0) ratio.current?.(shown.naturalHeight / shown.naturalWidth);
    };
    if (shown.complete) measure();
    shown.addEventListener('load', measure);
    box.current?.prepend(shown);
    shownImage.current = shown;
    return () => {
      shown.removeEventListener('load', measure);
      shown.remove();
    };
  }, [src]);
  useLayoutEffect(() => {
    if (shownImage.current) shownImage.current.style.objectPosition = position;
  }, [src, position]);
  return <div ref={box} className="contents" />;
}

/** A picture's corners: 4px rounder than the 36px field and pills 4px inside it (12 + 4). */
const COVER_ROUND = 'rounded-[calc(var(--radius-control)+0.25rem)]';

/** The picture or video filling the head's rounded field, darkened enough for light words. */
export function PageCoverMedia({
  cover,
  src: picked,
  y,
  onRatio,
}: {
  cover: PageCover;
  /** The file as picked, shown from the browser while (and after) it goes up. */
  src?: string;
  /** Which part shows while it is moved; the cover's own (`y`, the middle) otherwise. */
  y?: number;
  /** Its height to its width, once known – how far it can be moved (`PageCoverMover`). */
  onRatio?: (ratio: number) => void;
}) {
  const src = picked ?? ('url' in cover ? cover.url : pageCoverFileUrl(cover.fileId));
  const style: CSSProperties = { objectPosition: `50% ${y ?? cover.y ?? 50}%` };
  return (
    // Concentric with what stands in it (`COVER_BOX`), which keeps its look with or without a
    // picture (the user, 2026-12-16): below the field, the row of pills and toolbar buttons 4px
    // in (12 + 4).
    <div
      aria-hidden
      className={cn('absolute inset-0 -z-10 overflow-hidden bg-fg-faint', COVER_ROUND)}
    >
      {'fileId' in cover && cover.video ? (
        <CoverVideo src={src} bounce={cover.motion === 'bounce'} style={style} onRatio={onRatio} />
      ) : (
        <CoverImage src={src} position={style.objectPosition as string} onRatio={onRatio} />
      )}
      {/* Darker where the words stand: the path above, the title on the left. */}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(0_0_0/0.38)_0%,rgb(0_0_0/0.12)_45%,rgb(0_0_0/0.3)_100%)]" />
    </div>
  );
}

/** „Foto von … auf Unsplash“, as the service asks – on the picture itself. */
export function PageCoverCredit({ cover }: { cover: PageCover }) {
  if (!('credit' in cover)) return null;
  return (
    <Suspense fallback={null}>
      {/* As big as the path level with it. */}
      <PhotoCredit credit={cover.credit} size="text-xs" className="text-right" />
    </Suspense>
  );
}

/**
 * „Ausschnitt verschieben“: the picture follows the pointer up and down over its whole field (as
 * Notion's „Reposition“), each drag kept as it ends. „Fertig“, Esc or Enter end it.
 */
export function PageCoverMover({
  y,
  ratio,
  onMove,
  onDrop,
  onDone,
}: {
  y: number;
  /** The picture's height to its width (`PageCoverMedia` › `onRatio`). */
  ratio: number | null;
  onMove: (y: number) => void;
  onDrop: (y: number) => void;
  onDone: () => void;
}) {
  const field = useRef<HTMLDivElement>(null);
  const drag = useRef<{ from: number; y: number; room: number; at: number } | null>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' && event.key !== 'Enter') return;
      event.preventDefault();
      event.stopPropagation();
      onDone();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onDone]);
  return (
    <div
      ref={field}
      className={cn(
        'absolute inset-0 flex cursor-grab touch-none items-end justify-center pb-3 ring-2 ring-white/60 active:cursor-grabbing',
        COVER_ROUND,
      )}
      onPointerDown={(event) => {
        if (event.button !== 0 || (event.target as Element).closest('button')) return;
        const box = field.current?.getBoundingClientRect();
        if (!box) return;
        // How much taller than its field the picture stands (`object-fit: cover`): what moves.
        const room = ratio ? box.width * ratio - box.height : 0;
        if (room <= 1) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { from: event.clientY, y, room, at: y };
      }}
      onPointerMove={(event) => {
        const now = drag.current;
        if (!now) return;
        const next = Math.min(
          100,
          Math.max(0, now.y - ((event.clientY - now.from) / now.room) * 100),
        );
        now.at = next;
        onMove(next);
      }}
      onPointerUp={() => {
        const now = drag.current;
        drag.current = null;
        if (now && now.at !== now.y) onDrop(now.at);
      }}
      onPointerCancel={() => {
        drag.current = null;
        onMove(y);
      }}
    >
      <GlassPanel className="flex items-center gap-3 py-1.5 pr-1.5 pl-3 text-body text-fg">
        Zum Verschieben ziehen
        <Button size="sm" onClick={onDone}>
          Fertig
        </Button>
      </GlassPanel>
    </div>
  );
}
