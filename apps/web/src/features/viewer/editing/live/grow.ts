import type { LiveElement, Rect } from '@slider/shared';

/*
 * A box growing with its text (`draw:auto-grow-height`), once its text is higher than the box:
 * LibreOffice grows it away from where its text is anchored – a text at the top downwards, at the
 * bottom upwards (its foot stays), in the middle both ways alike. Drawn so in Prüfen, it must be
 * so in Bearbeiten too – the box, its frame, what a click hits, the height written back.
 */

/** How much of the growth goes upwards, by where the text is anchored. */
const UPWARDS: Record<LiveElement['verticalAlign'], number> = { top: 0, middle: 0.5, bottom: 1 };

/** Share of the growth that goes upwards for this element's text (0 when it does not grow). */
export const growsUpwards = (
  live: Pick<LiveElement, 'autoGrow' | 'verticalAlign'> | null | undefined,
) => (live?.autoGrow ? UPWARDS[live.verticalAlign] : 0);

/**
 * Where an element growing with its text shows at `height` (of the slide, as `heightOf` measures
 * it) – `null`: as in the file.
 */
export function grownBox(
  bbox: Rect,
  height: number | null,
  live: Pick<LiveElement, 'autoGrow' | 'verticalAlign'> | null | undefined,
): Rect {
  if (height === null || !live?.autoGrow) return bbox;
  const grown = Math.max(0, height - bbox.h);
  return { ...bbox, y: bbox.y - grown * growsUpwards(live), h: height };
}
