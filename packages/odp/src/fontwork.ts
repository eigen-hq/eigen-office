import type { ElementLook, ElementPaint, FontworkPaint, LiveRun } from '@slider/shared';
import { customShapeOutline } from './enhanced-geometry';
import { graphicPropsOf, shapeParagraphs, shapeStyleRef } from './live';
import type { PaintRefusal } from './paint';
import type { StyleIndex } from './styles';
import { lengthToCm } from './units';
import { attr, firstChild, tagOf, type XmlNode } from './xml';

/*
 * Fontwork – a custom shape whose text runs along its paths (`draw:text-path`) – for the browser
 * to draw (`ElementPaint.fontwork`, `FontworkView`): its paths (never drawn themselves), its text
 * line by line and how Impress fits it to them (`EnhancedCustomShapeFontWork`).
 */

/** Whether `node` is Fontwork. */
export function isFontwork(node: XmlNode): boolean {
  if (tagOf(node) !== 'draw:custom-shape') return false;
  const geometry = firstChild(node, 'draw:enhanced-geometry');
  return !!geometry && attr(geometry, 'draw:text-path') === 'true';
}

const ALIGN: Record<string, FontworkPaint['align']> = {
  left: 'left',
  center: 'center',
  right: 'right',
};

/**
 * How the browser draws Fontwork `node` (`ElementPaint.fontwork`), its look `look`; or
 * `undefined` with the reason in `why`.
 */
export function fontworkPaintOf(
  styles: StyleIndex,
  node: XmlNode,
  look: ElementLook | null,
  why?: PaintRefusal,
): ElementPaint | undefined {
  const refuse = (reason: string) => {
    if (why) why.reason = reason;
    return undefined;
  };
  const geometry = firstChild(node, 'draw:enhanced-geometry');
  if (!geometry || !look) return refuse('Fontwork ohne Geometrie');
  // Mirrored: Impress mirrors its letters with it – not worked out.
  if (
    attr(geometry, 'draw:mirror-horizontal') === 'true' ||
    attr(geometry, 'draw:mirror-vertical') === 'true'
  )
    return refuse('Fontwork gespiegelt');
  const { effects } = look;
  if (effects.shadow || effects.blur || effects.glow || effects.backdrop)
    return refuse('Fontwork mit Effekt');
  // Its letters' fill and line (`StyleIndex.apartLayers`): one colour (or none), a plain line.
  const { family, name } = shapeStyleRef(node);
  const letters = Object.assign({}, ...styles.apartLayers(family, name, 'graphic')) as Record<
    string,
    string | undefined
  >;
  const fillKind = letters['draw:fill'] ?? 'none';
  if (fillKind !== 'solid' && fillKind !== 'none') return refuse(`Fontwork-Füllung ${fillKind}`);
  if ((letters['draw:opacity'] ?? '100%') !== '100%') return refuse('Fontwork durchscheinend');
  const strokeKind = letters['draw:stroke'] ?? 'none';
  if (strokeKind !== 'solid' && strokeKind !== 'none') return refuse('Fontwork gestrichelt');
  const fill =
    fillKind === 'solid' ? (letters['draw:fill-color'] ?? '#729fcf').toLowerCase() : null;
  const stroke =
    strokeKind === 'solid'
      ? {
          color: (letters['svg:stroke-color'] ?? '#3465a4').toLowerCase(),
          width: ((lengthToCm(letters['svg:stroke-width']) ?? 0) * 72) / 2.54,
        }
      : null;
  // The paths the letters follow, in order, as lines (never drawn themselves).
  const outline = customShapeOutline(node, geometry);
  if (typeof outline === 'string') return refuse(`Fontwork: ${outline}`);
  const lined = outline.parts?.filter((part) => part.stroke).map((part) => part.d);
  const d = lined?.length ? lined.join('') : outline.d;
  const paragraphs = shapeParagraphs(styles, node, node);
  if (!paragraphs) return refuse('Fontwork-Text nicht lesbar');
  // A line break starts a line of its own, as a paragraph does.
  const lines: LiveRun[][] = paragraphs.flatMap((paragraph) => {
    const split: LiveRun[][] = [[]];
    for (const run of paragraph.runs) {
      run.text.split('\n').forEach((text, i) => {
        if (i > 0) split.push([]);
        if (text) split.at(-1)!.push({ ...run, text });
      });
    }
    return split;
  });
  if (lines.length > 50 || lines.some((line) => line.length > 50))
    return refuse('Fontwork mit viel Text');
  const props = graphicPropsOf(styles, node);
  return {
    outline: 'fontwork',
    radius: 0,
    path: { d, viewBox: outline.viewBox, closed: false },
    fontwork: {
      lines,
      scaleX: attr(geometry, 'draw:text-path-scale') === 'shape',
      sameHeights: attr(geometry, 'draw:text-path-same-letter-heights') === 'true',
      align: ALIGN[props['draw:textarea-horizontal-align'] ?? ''] ?? 'block',
      fill,
      stroke,
    },
  };
}
