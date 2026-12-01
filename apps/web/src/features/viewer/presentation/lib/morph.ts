import type { EditableElement } from '@slider/shared';

/*
 * The morph transition (Slider's own, in the file a crossfade): the slide left and the one coming
 * in, each taken apart as composed (`SlideCompositor`: its ground with its master's parts, each
 * element alone – `MorphStage`); an element on both glides from where it was to where it is now,
 * changing its look on the way, one only on the slide left fades out, one only on the new slide
 * fades in. Who is who across slides: `morphKey` (an element copied with its slide keeps the first
 * one's id).
 */

type Box = { x: number; y: number; w: number; h: number };

/** One element (a slide's own, top level) and where it lies on its slide (0–1). */
export interface MorphPiece {
  id: string;
  box: Box;
}

export interface MorphPart {
  key: string;
  from: MorphPiece | null;
  to: MorphPiece | null;
}

export interface MorphPlan {
  /** The slide left and the one coming in (ids). */
  from: string;
  to: string;
  /** On the slide left only, bottom first: they fade out. */
  leaving: MorphPart[];
  /** On the new slide, bottom first – met on the slide left too (`from`) or new. */
  coming: MorphPart[];
}

type MorphElement = Pick<EditableElement, 'id' | 'morphKey' | 'bbox'> &
  Partial<Pick<EditableElement, 'name' | 'kind' | 'paragraphs'>>;

const keyOf = (element: MorphElement) => element.morphKey ?? element.id;

/** The same text in the same kind of element (PowerPoint matches so too). */
const textOf = (element: MorphElement | undefined) => {
  const text = element?.paragraphs?.join('\n').trim();
  return text ? `${element!.kind}:${text}` : null;
};
const nameOf = (element: MorphElement | undefined) =>
  element?.name ? `${element.kind}:${element.name}` : null;

function pieces(elements: readonly MorphElement[]) {
  return elements.map((element) => ({
    key: keyOf(element),
    text: textOf(element),
    name: nameOf(element),
    id: element.id,
    box: element.bbox,
  }));
}

/**
 * What glides, fades out and fades in from slide `from` to slide `to`. Met by key first (copied
 * with its slide or pasted: `morphKey`; two of one key met in order), then what is left by the
 * same text in the same kind of element, then by the same name in the same kind.
 */
export function morphPlan(
  from: string,
  fromElements: readonly MorphElement[],
  to: string,
  toElements: readonly MorphElement[],
): MorphPlan {
  const before = pieces(fromElements);
  const after = pieces(toElements);
  const met = new Set<number>();
  const match = new Map<number, number>();
  for (const field of ['key', 'text', 'name'] as const) {
    after.forEach((item, j) => {
      if (match.has(j) || item[field] === null) return;
      const at = before.findIndex((was, i) => !met.has(i) && was[field] === item[field]);
      if (at < 0) return;
      met.add(at);
      match.set(j, at);
    });
  }
  const coming = after.map(({ key, id, box }, j) => {
    const was = before[match.get(j) ?? -1];
    return { key, from: was ? { id: was.id, box: was.box } : null, to: { id, box } };
  });
  const leaving = before
    .filter((_, i) => !met.has(i))
    .map(({ key, id, box }) => ({ key, from: { id, box }, to: null }));
  return { from, to, leaving, coming };
}
