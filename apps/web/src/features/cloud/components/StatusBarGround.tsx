import { useEffect, useState } from 'react';
import { useDayPart } from '@/hooks/use-day-part';
import { useMediaQuery } from '@/hooks/use-media-query';
import { bannerUrl } from '@/lib/cover-banner';
import { setChromeColor, useThemeMode } from '@/lib/theme';
import { NARROW_QUERY } from '@/lib/narrow-query';

/** A picture's upper edge as one colour (`#rrggbb`) – `null`: it cannot be read. */
function edgeColor(image: HTMLImageElement): string | null {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  try {
    // Its first pixels, of the middle: a phone's head cuts our wide banners at the sides.
    const { naturalWidth: width, naturalHeight: height } = image;
    const shown = Math.min(width, height * 2);
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, (width - shown) / 2, 0, shown, Math.max(1, height / 50), 0, 0, 1, 1);
    const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
    // Nothing drawn reads as black.
    if (!alpha) return null;
    return `#${[red, green, blue].map((each) => each!.toString(16).padStart(2, '0')).join('')}`;
  } catch {
    return null;
  }
}

/**
 * A phone's status bar over a page's picture (the user, 2026-12-23: the picture up to the very top).
 * Android keeps the bar to itself, also in the installed app – no page behind it, `env(safe-area-inset-top)`
 * 0 – but paints it in the page's `theme-color`: the colour of the picture's upper edge, which runs
 * into the picture here. An iPhone's shows the page itself there (`CoverLayers`' `ground`), so this
 * has no height.
 */
export function StatusBarGround({ cover }: { cover: { url: string; preset?: string | null } }) {
  const phone = useMediaQuery(NARROW_QUERY);
  const dayPart = useDayPart();
  const mode = useThemeMode();
  const url = cover.preset
    ? bannerUrl(cover.preset, mode === 'light' ? 'hell' : 'dunkel', dayPart)
    : cover.url;
  const [color, setColor] = useState<string | null>(null);
  useEffect(() => {
    if (!phone) return;
    let gone = false;
    const image = new Image();
    // Decoded, not only loaded: an iPhone draws nothing yet from a picture it still has to decode.
    const read = () => {
      if (gone) return;
      const found = edgeColor(image);
      setColor(found);
      setChromeColor(found);
    };
    image.src = url;
    image.decode().then(read, () => undefined);
    return () => {
      gone = true;
      setColor(null);
      setChromeColor(null);
    };
  }, [phone, url]);
  if (!phone || !color) return null;
  return (
    <>
      <div
        className="absolute inset-x-0 top-0 h-[max(0px,calc(1.5rem-var(--page-top)))]"
        style={{ backgroundImage: `linear-gradient(${color}, transparent)` }}
      />
      {/* Over the screen's edge: seen as a list with the head in it (`useHeadRide`) is pulled down. */}
      <div
        className="absolute inset-x-0 bottom-[calc(100%+var(--page-top))] h-dvh"
        style={{ backgroundColor: color }}
      />
    </>
  );
}
