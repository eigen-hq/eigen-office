import type { ElementLook, ElementPaint, FontworkPaint, LiveRun } from '@slider/shared';
import { customShapeOutline } from './enhanced-geometry';
import { graphicPropsOf, shapeParagraphs, shapeStyleRef } from './live';
import {
  fadeOf,
  hatchOf,
  type PaintRefusal,
  pictureFillOf,
  plainGradient,
  strokeDashes,
} from './paint';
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

/** What a fill of each kind reads, beside its kind. */
const FILL_KEYS: Record<string, readonly string[]> = {
  gradient: ['draw:fill', 'draw:fill-gradient-name', 'draw:gradient-step-count'],
  bitmap: [
    'draw:fill',
    'draw:fill-image-name',
    'style:repeat',
    'draw:fill-image-width',
    'draw:fill-image-height',
    'draw:fill-image-ref-point',
    'draw:fill-image-ref-point-x',
    'draw:fill-image-ref-point-y',
    'draw:tile-repeat-offset',
  ],
  hatch: ['draw:fill', 'draw:fill-hatch-name', 'draw:fill-hatch-solid', 'draw:fill-color'],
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
  // Mirrored: Impress mirrors the letters with their paths, around the box's middle lines – laid
  // on the paths unmirrored, then mirrored whole (the element's `flip`). Mirrored once and turned
  // its turn is the other way (`mirrorTurned`): the frame's already, the letters drawn so (probe
  // 19.9 % – Fontwork laid plainly there is 6–25 % off too, its letters shifted).
  const mirrorX = attr(geometry, 'draw:mirror-horizontal') === 'true';
  const mirrorY = attr(geometry, 'draw:mirror-vertical') === 'true';
  // A shadow, a glow and a soft edge of its letters (`FontworkView`: the soft edge as their
  // outline worn away by its radius and blurred – Impress's rule for letters not worked out;
  // probe 2.1 %). Frosted glass: the letters in their own fill, nothing blurred under them (not
  // measured).
  // Its letters' fill and line (`StyleIndex.apartLayers`).
  const { family, name } = shapeStyleRef(node);
  const letters = Object.assign({}, ...styles.apartLayers(family, name, 'graphic')) as Record<
    string,
    string | undefined
  >;
  const props = graphicPropsOf(styles, node);
  const fillKind = letters['draw:fill'] ?? 'none';
  // A gradient, a picture or a hatch over the letters' bounds, as over a shape's (`paint`): the
  // look's layer, so only one the whole chain of styles fills alike.
  const area: Partial<ElementPaint> = {};
  if (fillKind !== 'solid' && fillKind !== 'none') {
    const keys = FILL_KEYS[fillKind];
    if (!keys) return refuse(`Fontwork-Füllung ${fillKind}`);
    // A fill's parts from a common style, which Impress's letters do not take: drawn as the
    // shape's look has them (not measured).
    if (fillKind === 'gradient') {
      if (!plainGradient(styles, props, look)) return refuse('Fontwork-Verlauf (Sonderfall)');
      area.gradient = true;
    } else if (fillKind === 'bitmap') {
      const pictureWhy: PaintRefusal = {};
      const picture = pictureFillOf(props, look, { rotation: 0 }, pictureWhy);
      if (!picture) return refuse(`Fontwork-Bildfüllung ${pictureWhy.reason ?? ''}`.trim());
      // Tiled from its reference point of the letters' bounds (`FontworkView`).
      area.fillPicture = picture;
    } else {
      const hatch = hatchOf(styles, props);
      if (!hatch) return refuse('Fontwork-Schraffur unlesbar');
      area.hatch = hatch;
    }
  }
  // See-through: its area alone, flat (`draw:opacity`) or along a transparency gradient – a flat
  // one wins (`fadeOf`).
  const fillOpacity = Math.min(
    1,
    Math.max(0, Number.parseFloat(letters['draw:opacity'] ?? '100') / 100),
  );
  const fade = fadeOf(styles, letters as Record<string, string>, fillKind);
  if (fillOpacity < 1 && fillKind !== 'none') area.fillOpacity = fillOpacity;
  if (fade) area.fade = fade;
  // A turned one's Impress lays over the letters' upright bounds on the slide: laid over their
  // bounds turned with them (probe, turned by 20°: gradient 18.0 %, picture 21.9 %, hatch 3.8 %,
  // fade 24.8 %; tiled 25.1 %, a hatch fading out 21.0 %).
  const strokeKind = letters['draw:stroke'] ?? 'none';
  if (strokeKind !== 'solid' && strokeKind !== 'none' && strokeKind !== 'dash')
    return refuse(`Fontwork-Linie ${strokeKind}`);
  const fill =
    fillKind === 'solid' ? (letters['draw:fill-color'] ?? '#729fcf').toLowerCase() : null;
  const stroke =
    strokeKind !== 'none'
      ? {
          color: (letters['svg:stroke-color'] ?? '#3465a4').toLowerCase(),
          width: ((lengthToCm(letters['svg:stroke-width']) ?? 0) * 72) / 2.54,
        }
      : null;
  // Dashed: the file's dashes along each letter's outline (`strokeDashes`); a hairline is one
  // pixel however the slide is scaled.
  if (strokeKind === 'dash') {
    if (!stroke || stroke.width <= 0) return refuse('Fontwork gestrichelt auf Haarlinie');
    const dashes = strokeDashes(styles, letters['draw:stroke-dash'], stroke.width);
    if (!dashes) return refuse('Fontwork-Strichmuster unlesbar');
    area.dashes = dashes;
  }
  // The paths the letters follow, in order, as lines (never drawn themselves).
  const upright =
    mirrorX || mirrorY
      ? {
          ...geometry,
          ':@': {
            ...(geometry[':@'] as Record<string, string>),
            'draw:mirror-horizontal': 'false',
            'draw:mirror-vertical': 'false',
          },
        }
      : geometry;
  const outline = customShapeOutline(node, upright);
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
  const grow = grownHeight(props, node, lines);
  return {
    outline: 'fontwork',
    radius: 0,
    ...area,
    path: { d, viewBox: outline.viewBox, closed: false },
    fontwork: {
      lines,
      scaleX: attr(geometry, 'draw:text-path-scale') === 'shape',
      sameHeights: attr(geometry, 'draw:text-path-same-letter-heights') === 'true',
      align: ALIGN[props['draw:textarea-horizontal-align'] ?? ''] ?? 'block',
      fill,
      stroke,
      ...(grow !== null && { grow }),
    },
  };
}

/**
 * Line height over the font size Impress lays a text frame's lines at – Liberation Sans's (its
 * ascent and descent, `hhea`), taken for every font.
 */
const LINE_HEIGHT = 1.117;

/**
 * Growing with its text (`draw:auto-grow-height`, a custom shape's by default): Impress makes the
 * box as high as its text laid out as a text frame's – each line at its largest letters
 * (`LINE_HEIGHT`) and the padding above and below –, shrunk too, from its top (probed: 1 line of
 * 18 pt 0.962 cm, 3 lines 2.384 cm). Its new height as a share of the file's; `null`: as it is.
 */
function grownHeight(props: Record<string, string | undefined>, node: XmlNode, lines: LiveRun[][]) {
  if (props['draw:auto-grow-height'] === 'false') return null;
  const height = lengthToCm(attr(node, 'svg:height'));
  if (!height || height <= 0 || lines.length === 0) return null;
  let size = 18;
  let text = 0;
  for (const line of lines) {
    if (line.length) size = Math.max(...line.map((run) => run.size));
    text += (size * LINE_HEIGHT * 2.54) / 72;
  }
  const pad = (side: string) => lengthToCm(props[`fo:padding-${side}`] ?? props['fo:padding']) ?? 0;
  const grown = (text + pad('top') + pad('bottom')) / height;
  return Math.abs(grown - 1) > 1e-3 ? Math.round(grown * 1e4) / 1e4 : null;
}
