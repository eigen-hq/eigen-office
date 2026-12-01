import type { EditableElement, LiveElement, Rect } from '@slider/shared';

/*
 * A box growing with its text (`draw:auto-grow-height`), once its text is higher than the box:
 * Impress grows it away from where its text is anchored – a text at the top downwards, at the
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
 * it) – `null`: as in the file. A drawn shape with a text area of its own (`textArea`) is as
 * high as its text needs, lower than in the file too (`GrowingShape`); a box never lower.
 */
export function grownBox(
  bbox: Rect,
  height: number | null,
  live: Pick<LiveElement, 'autoGrow' | 'verticalAlign' | 'textArea'> | null | undefined,
): Rect {
  if (height === null || !live?.autoGrow) return bbox;
  const grown = live.textArea ? height - bbox.h : Math.max(0, height - bbox.h);
  return { ...bbox, y: bbox.y - grown * growsUpwards(live), h: height };
}

/**
 * The text an element's box grows with (`draw:auto-grow-height`): its live text, else the text
 * the browser paints (`paint.text`, grown as Impress grows it) – `null`: it does not grow.
 */
export function growingText(element: Pick<EditableElement, 'live' | 'paint'>): LiveElement | null {
  const text = element.live ?? element.paint?.text ?? null;
  return text?.autoGrow ? text : null;
}

/** Where an element shows grown with its text as laid out (`heightOf`, see {@link grownBox}). */
export function grownBoxOf(
  element: Pick<EditableElement, 'id' | 'bbox' | 'live' | 'paint'>,
  heightOf: (elementId: string) => number | null,
): Rect {
  const text = growingText(element);
  return grownBox(element.bbox, text ? heightOf(element.id) : null, text);
}
