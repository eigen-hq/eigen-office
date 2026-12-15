import type { PageCover } from '@slider/shared/page';
import { lazy, Suspense, useEffect, useState } from 'react';
import { pageCoverFileUrl } from '@/lib/api';
import { prefersReducedMotion } from '@/lib/motion';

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

function CoverVideo({ src, bounce }: { src: string; bounce: boolean }) {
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
    />
  );
}

/** The picture or video filling the head's rounded field, darkened enough for light words. */
export function PageCoverMedia({
  cover,
  src: picked,
}: {
  cover: PageCover;
  /** The file as picked, shown from the browser while (and after) it goes up. */
  src?: string;
}) {
  const src = picked ?? ('url' in cover ? cover.url : pageCoverFileUrl(cover.fileId));
  return (
    <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden rounded-panel bg-fg-faint">
      {'fileId' in cover && cover.video ? (
        <CoverVideo src={src} bounce={cover.motion === 'bounce'} />
      ) : (
        <img src={src} alt="" draggable={false} className="size-full object-cover" />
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
      <PhotoCredit credit={cover.credit} className="text-right" />
    </Suspense>
  );
}
