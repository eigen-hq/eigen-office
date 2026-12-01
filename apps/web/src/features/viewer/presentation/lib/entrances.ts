import { ENTRANCE_SECONDS, type EditableElement, type Entrance } from '@slider/shared';

/*
 * Entrances in the slide show: on the composed slide (`SlideCompositor`), the elements that come in
 * hidden until their turn – each after the one before (the longest of those together) or with it,
 * by itself as the slide comes, no clicks. Each element (a group with its parts) is moved as the
 * slide's own piece: a wrapper the size of the slide around it (`entranceFrames`).
 */

type Box = { x: number; y: number; w: number; h: number };

export interface EntranceItem {
  /** The element (a slide's own, top level). */
  id: string;
  /** Where it lies on its slide (0–1). */
  box: Box;
  /** How it comes in and when (seconds after the slide is there). */
  entrance: Pick<Entrance, 'effect' | 'from'> & { delay: number };
}

export interface EntrancePlan {
  /** The elements that come in. */
  items: EntranceItem[];
  /** Seconds until the last is in. */
  seconds: number;
}

type EntranceElement = Pick<EditableElement, 'id' | 'entrance' | 'bbox'>;

/** The slide's entrances as they play – `null` when nothing on it comes in. */
export function entrancePlan(elements: readonly EntranceElement[]): EntrancePlan | null {
  const coming = elements
    .filter((element) => element.entrance)
    .sort((a, b) => a.entrance!.order - b.entrance!.order);
  if (coming.length === 0) return null;
  let start = 0;
  let end = 0;
  const items = coming.map((element, at): EntranceItem => {
    const entrance = element.entrance!;
    if (at === 0 || entrance.start !== 'with') start = end;
    end = Math.max(end, start + ENTRANCE_SECONDS);
    return {
      id: element.id,
      box: element.bbox,
      entrance: {
        effect: entrance.effect,
        ...(entrance.from && { from: entrance.from }),
        delay: start,
      },
    };
  });
  return { items, seconds: end };
}

const percent = (value: number) => `${value * 100}%`;

/**
 * Keyframes for an element at `box` coming in so (as LibreOffice plays its presets), moving a
 * wrapper the size of the slide around it: its offsets in slide widths and heights.
 */
export function entranceFrames(entrance: EntranceItem['entrance'], box: Box): Keyframe[] {
  switch (entrance.effect) {
    case 'appear':
      return [
        { opacity: 0, offset: 0 },
        { opacity: 0, offset: 0.01 },
        { opacity: 1, offset: 0.02 },
        { opacity: 1 },
      ];
    case 'fade':
      return [{ opacity: 0 }, { opacity: 1 }];
    case 'rise':
      return [
        { opacity: 0, transform: 'translateY(5%)' },
        { opacity: 1, transform: 'translateY(0)' },
      ];
    case 'fly': {
      const from = entrance.from ?? 'bottom';
      return from === 'left' || from === 'right'
        ? [
            { transform: `translateX(${percent(from === 'left' ? -(box.x + box.w) : 1 - box.x)})` },
            { transform: 'translateX(0)' },
          ]
        : [
            { transform: `translateY(${percent(from === 'top' ? -(box.y + box.h) : 1 - box.y)})` },
            { transform: 'translateY(0)' },
          ];
    }
    case 'zoom': {
      const origin = `${percent(box.x + box.w / 2)} ${percent(box.y + box.h / 2)}`;
      return [
        { opacity: 0, transform: 'scale(0)', transformOrigin: origin },
        { opacity: 1, transform: 'scale(1)', transformOrigin: origin },
      ];
    }
    case 'wipe':
      // Across its box from the left; what reaches past it shows once it is in.
      return [
        { clipPath: `inset(0 ${percent(1 - box.x)} 0 0)`, offset: 0 },
        { clipPath: `inset(0 ${percent(Math.max(0, 1 - box.x - box.w))} 0 0)`, offset: 0.999 },
        { clipPath: 'inset(0 0 0 0)', offset: 1 },
      ];
  }
}
