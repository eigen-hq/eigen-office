import {
  mirroredInset,
  type EditableElement,
  type ElementFlip,
  type ElementLook,
  type ElementShadow,
  type LiveElement,
  type LiveParagraph,
  type LiveTextStyle,
  type PaintedLetters,
  type PaintedParagraph,
  type Rect,
} from '@slider/shared';
import type { CSSProperties } from 'react';
import { fontCss, metricsFor } from './fonts';
import { elementTransform } from './tilt-math';
import { growsUpwards } from './grow';

/*
 * How live elements are drawn, as CSS (the live editor): text laid out the way Impress
 * lays it out, boxes as it places them. Lengths are points of the slide, scaled to the slide
 * box: the layer sets `--pt` (one point in `cqw`) and `--page-h` (the slide's height).
 */

/** Points of the slide as CSS, inside a {@link liveLayerStyle} box. */
export const u = (pt: number) => `calc(${Number(pt.toFixed(3))} * var(--pt))`;

/**
 * The style of the box live elements are drawn in: a container one point is measured by. Its text
 * is smoothed as the app smooths it (`antialiased`, the app's `body`) – also in the server
 * Chrome's page, which has no such `body`: its pictures look like what the app shows (the
 * property acts on macOS only).
 */
export const liveLayerStyle = (pageWidthPt: number, pageHeightPt: number): CSSProperties =>
  ({
    WebkitFontSmoothing: 'antialiased',
    containerType: 'inline-size',
    '--pt': `calc(100cqw / ${Number(pageWidthPt.toFixed(3))})`,
    '--page-h': `calc(100cqw * ${Number((pageHeightPt / pageWidthPt).toFixed(6))})`,
  }) as CSSProperties;

export const PT_PER_CM = 72 / 2.54;

/** The resolution Impress lays text out at (its printer-independent reference device). */
const LAYOUT_DPI = 600;

/**
 * The size Impress lays a text of `size` pt out in: its height in 1/100 mm, then in whole
 * pixels of its 600 dpi reference device (20 pt → 706 → 167 px = 20.04 pt). Its letters advance
 * by that size (a line of 20 pt is 0.2 % wider than at 20 pt sharp), so the editor draws them in it.
 */
export function layoutSize(size: number): number {
  const px = Math.round((Math.round((size * 2540) / 72) * LAYOUT_DPI) / 2540);
  return (px * 72) / LAYOUT_DPI;
}

/*
 * Autofit (`fitShrunk`) fits a text by Impress's steps (editeng `constScaleLevels`): it sets on
 * the text `--fit` 1, the font scale (`--fit-font`) and the spacing scale (`--fit-spacing`).
 * A size scaled is rounded to whole points, from its whole points (editeng `roundToNearestPt`);
 * paragraph and line spacing scale by the spacing scale, indents and letter spacing not.
 */
const FIT_FONT = 'var(--fit-font, 1)';
const FIT_SPACING = 'var(--fit-spacing, 1)';
const num = (x: number) => Number(x.toFixed(4));

/** `plain`, or under autofit `fitted` (lengths). */
const orFitted = (plain: string, fitted: string) =>
  `calc(${plain} + var(--fit, 0) * (${fitted} - ${plain}))`;

/** A font of `size` pt as large as Impress lays it out ({@link layoutSize}), autofit too. */
export const fontSizeCss = (size: number): string =>
  orFitted(
    u(layoutSize(size)),
    `round(nearest, round(nearest, ${num(size)} * var(--pt), var(--pt)) * ${FIT_FONT}, var(--pt))`,
  );

/** A paragraph's or line's spacing of `pt`, scaled by autofit. */
const spacedCss = (pt: number) => `calc(${num(pt)} * var(--pt) * ${FIT_SPACING})`;

/**
 * A line of text under autofit (editeng `CreateLines` with a spacing scale), in `em` of its
 * scaled font: proportional, fixed and minimum heights and the leading scaled by the spacing
 * scale, the baseline at most 80 % down a line made lower (100 % lines too, as the scale is
 * below 1 at every step).
 */
function fittedLine(
  style: LiveTextStyle,
  paragraph: Pick<PaintedParagraph, 'lineSpacing' | 'fontIndependent' | 'leading'>,
) {
  const metrics = metricsFor(style.font);
  const ascent = paragraph.fontIndependent ? 1 : metrics.ascent;
  const text = ascent + (paragraph.fontIndependent ? 0.2 : metrics.descent);
  const { type, value } = paragraph.lineSpacing;
  const height =
    type === 'proportional'
      ? `(${num(text * value)}em * ${FIT_SPACING})`
      : type === 'fixed'
        ? `(${num(value)} * var(--pt) * ${FIT_SPACING})`
        : `max(${num(text)}em, ${num(value)} * var(--pt) * ${FIT_SPACING})`;
  return {
    height: `calc(${height} + ${spacedCss(paragraph.leading ?? 0)})`,
    baseline:
      type === 'proportional' && value <= 1
        ? `min(${num(ascent)}em, 0.8 * ${height})`
        : `calc(${num(ascent)}em + ${height} - ${num(text)}em)`,
  };
}

/** A length of the font in pt as Impress measures it: in whole pixels of its device. */
const devicePt = (em: number, size: number) =>
  (Math.round((em * layoutSize(size) * LAYOUT_DPI) / 72) * 72) / LAYOUT_DPI;

/**
 * A line of text in `style` as Impress lays it out (editeng): its height and where its
 * baseline sits below its top. A line is ascent + descent high – the font's own, each in whole
 * pixels of the 600 dpi device ({@link layoutSize}), or 1.2 × the size with font-independent
 * spacing (1 above the baseline, 0.2 below). Proportional spacing scales the height; below
 * 100 % the baseline moves up to at most 80 % of the new height, above it all space is added on
 * top. Fixed and minimum heights also add their space on top.
 */
export function lineBox(
  style: LiveTextStyle,
  paragraph: Pick<PaintedParagraph, 'lineSpacing' | 'fontIndependent' | 'leading'>,
) {
  // Painted: a leading (`style:line-spacing`) adds its points below each line (probed R9).
  const leading = paragraph.leading ?? 0;
  const metrics = metricsFor(style.font);
  const ascent = paragraph.fontIndependent ? style.size : devicePt(metrics.ascent, style.size);
  const descent = paragraph.fontIndependent
    ? 0.2 * style.size
    : devicePt(metrics.descent, style.size);
  const text = ascent + descent;
  const { type, value } = paragraph.lineSpacing;
  if (type === 'proportional') {
    const height = text * value;
    return {
      height: height + leading,
      baseline: value < 1 ? Math.min(ascent, height * 0.8) : ascent + height - text,
    };
  }
  const height = type === 'fixed' ? value : Math.max(value, text);
  return { height: height + leading, baseline: ascent + height - text };
}

/**
 * How far to move a paragraph so its first baseline sits where Impress's does, as CSS.
 * Chrome puts the baseline at the font's ascent below the line's top plus half the leading
 * (line height − ascent − descent), the ascent and descent (the `@font-face` overrides) each
 * rounded to whole pixels and the half leading rounded down (measured, Chromium 2026-11) – up
 * to a pixel higher than worked out unrounded, so that is worked out in CSS the same way.
 */
function baselineShift(style: LiveTextStyle, paragraph: LiveParagraph): string {
  const box = lineBox(style, paragraph);
  const metrics = metricsFor(style.font);
  const size = layoutSize(style.size);
  const px = (em: number) =>
    `round(nearest, calc(${Number((em * size).toFixed(4))} * var(--pt)), 1px)`;
  const ascent = px(metrics.ascent);
  const leading = `round(down, calc((${Number(box.height.toFixed(4))} * var(--pt) - ${ascent} - ${px(metrics.descent)}) / 2), 1px)`;
  // Autofit: the same in `em` of the scaled font.
  const fitted = fittedLine(style, paragraph);
  const fittedAscent = `round(nearest, ${num(metrics.ascent)}em, 1px)`;
  const fittedLeading = `round(down, calc((${fitted.height} - ${fittedAscent} - round(nearest, ${num(metrics.descent)}em, 1px)) / 2), 1px)`;
  return orFitted(
    `calc(${Number(box.baseline.toFixed(4))} * var(--pt) - ${ascent} - ${leading})`,
    `calc(${fitted.baseline} - ${fittedAscent} - ${fittedLeading})`,
  );
}

/** The letters' colour, see-through as Impress's text transparency. */
export function textColor(style: Pick<LiveTextStyle, 'color' | 'opacity'>): string {
  const opacity = style.opacity ?? 1;
  if (opacity >= 1) return style.color;
  const alpha = Math.round(Math.max(0, opacity) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${style.color}${alpha}`;
}

function letterShadowOf(style: LiveTextStyle): string {
  const metrics = metricsFor(style.font);
  const off = u((layoutSize(style.size) * (metrics.ascent + metrics.descent)) / 24);
  const n = Number.parseInt(style.color.slice(1, 7), 16);
  const luminance = (((n >> 16) & 255) * 76 + ((n >> 8) & 255) * 151 + (n & 255) * 29) >> 8;
  return `${off} ${off} 0 ${luminance < 8 ? '#c0c0c0' : '#000000'}`;
}

/**
 * What only drawing knows of letters (`PaintedLetters`), as near as CSS comes to Impress (small
 * capitals: `RunView`): raised or lowered by their share of the size, smaller,
 * the line as high as without; a line through doubled or bold (one of letters as a plain line);
 * outlined thinly in their colour, hollow; embossed or engraved black letters light grey, as
 * Impress draws them; stretched across by a smaller size drawn as high again.
 */
function paintedCss(style: LiveTextStyle & PaintedLetters): CSSProperties {
  const color = textColor(style);
  return {
    ...(style.position && {
      fontSize: fontSizeCss(style.size * style.position.scale),
      verticalAlign: `calc(${u(style.size * style.position.shift)} * ${FIT_FONT})`,
      lineHeight: 0,
    }),
    ...(style.strikeKind === 'double' && { textDecorationStyle: 'double' }),
    ...(style.strikeKind === 'bold' && { textDecorationThickness: u(style.size / 10) }),
    ...(struckByLetters(style) && strikeLettersCss(style, color)),
    ...(style.outline && {
      color: 'transparent',
      WebkitTextStroke: `${u(Math.max(0.3, style.size / 60))} ${color}`,
    }),
    ...(style.relief && darkColorCss(style.color) && { color: '#c0c0c0' }),
    ...(style.scale && {
      display: 'inline-block',
      fontSize: fontSizeCss(style.size * style.scale),
      lineHeight: 0,
      transform: `scaleY(${Number((1 / style.scale).toFixed(4))})`,
      // Round its baseline: on a line 0 high, half its ascent less descent below the top.
      transformOrigin: `0 ${Number(((metricsFor(style.font).ascent - metricsFor(style.font).descent) / 2).toFixed(4))}em`,
      textIndent: 0,
    }),
  };
}

const struckByLetters = (style: PaintedLetters) =>
  style.strikeKind === 'letters' || style.strikeKind === 'slash';

/**
 * Struck through with letters as Impress strikes them (vcl `ImplDrawStrikeoutChar`): X's or
 * slashes side by side over the letters from their start, on their baseline, cut where they end
 * – drawn under them (a picture of the strokes of Liberation Sans's „X“ and „/“, repeated along
 * every line of the run), so the letters stay the text.
 */
function strikeLettersCss(style: LiveTextStyle & PaintedLetters, color: string): CSSProperties {
  const [width, height, stroke, lines] =
    style.strikeKind === 'slash'
      ? [278, 730, 75, 'M10 730L268 0']
      : [667, 688, 75, 'M35 0L632 688M632 0L35 688'];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"><path d="${lines}" stroke="${color}" stroke-width="${stroke}" fill="none"/></svg>`;
  return {
    backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`,
    backgroundRepeat: 'repeat-x',
    backgroundSize: `${width / 1000}em ${height / 1000}em`,
    // Its foot on the baseline: the font's ascent below the top of the run's box.
    backgroundPositionY: `${num(metricsFor(style.font).ascent - height / 1000)}em`,
  };
}

/** Black or nearly (Impress draws such letters embossed or engraved light grey). */
const darkColorCss = (color: string) => {
  const n = Number.parseInt(color.slice(1, 7), 16);
  return ((n >> 16) & 255) + ((n >> 8) & 255) + (n & 255) < 96;
};

/** `letters`: with what only drawing knows of them (`paintedCss`) – a run's, not a paragraph's. */
export function textCss(
  style: LiveTextStyle & PaintedLetters,
  paragraph: LiveParagraph,
  letters = true,
): CSSProperties {
  return {
    fontFamily: fontCss(style.font),
    fontSize: fontSizeCss(style.size),
    lineHeight: orFitted(u(lineBox(style, paragraph).height), fittedLine(style, paragraph).height),
    color: textColor(style),
    fontWeight: style.bold ? 700 : 400,
    fontStyle: style.italic ? 'italic' : 'normal',
    textDecoration:
      [style.underline && 'underline', style.strike && !struckByLetters(style) && 'line-through']
        .filter(Boolean)
        .join(' ') || 'none',
    // An underline as Impress draws it: as thick and as low as the font says (its `post`
    // table) and through the letters' descenders – the browser's own is thicker, closer to the
    // letters, broken round a „p“.
    ...(style.underline
      ? {
          textDecorationThickness: 'from-font',
          textUnderlinePosition: 'from-font',
          textDecorationSkipInk: 'none',
        }
      : {}),
    textTransform: style.caps ?? 'none',
    letterSpacing: style.letterSpacing ? u(style.letterSpacing) : 'normal',
    // Impress kerns where the file says so (`kerning`).
    fontKerning: style.kerning === false ? 'none' : 'normal',
    // Impress's letter shadow (`fo:text-shadow`): light grey under black letters, else black,
    // down and right by a 24th of the font's line (its ascent and descent).
    ...(style.shadow ? { textShadow: letterShadowOf(style) } : {}),
    // The box's letter shadow (if any), as faint as the letters.
    ...(style.opacity !== undefined && style.opacity < 1 && !style.shadow
      ? {
          textShadow: `var(--letter-shadow-at, 0 0) rgb(var(--letter-shadow-rgb, 0 0 0) / calc(var(--letter-shadow-alpha, 0) * ${Number(style.opacity.toFixed(3))}))`,
        }
      : {}),
    ...(letters && paintedCss(style)),
  };
}

/**
 * 1 inside a block as wide as its text (`asWideAsText`), else 0: there the spacing behind a
 * paragraph's last character is taken back by the paragraph (`paragraphEnd`), not by its run –
 * the browser breaks a line by its width before the run's end margin, so a block shrunk by that
 * margin would break the line it holds.
 */
const END_ON_PARAGRAPH = '--live-end-on-paragraph';

/**
 * For a block as wide as its text (no wrap; anchored, set by `fitAnchored` where no paragraph
 * wraps): see `END_ON_PARAGRAPH`.
 */
export const asWideAsText = { [END_ON_PARAGRAPH]: 1 } as CSSProperties;

type Spaced = Pick<LiveTextStyle, 'letterSpacing'> & { text?: string };

/**
 * Positive spacing behind the paragraph's last character, if any (see `runEnd`) – an empty one's
 * mark's, for what is typed into it.
 */
function lastSpacing(paragraph: LiveParagraph): number {
  const last: Spaced = paragraph.runs.findLast((run) => run.text) ?? paragraph.mark;
  return last.text?.endsWith('\n') ? 0 : Math.max(0, last.letterSpacing ?? 0);
}

/**
 * The letter spacing Impress leaves out behind a run, as the end margin that takes it back
 * (the browser spaces every character, the last one too): positive spacing only behind a
 * paragraph's last character (`last`), negative spacing behind every run (where its portion ends).
 * A line ending at a wrap or a line break keeps positive spacing, as in the browser. So a centred
 * or right-aligned last line sits where Impress's does (a last line within one spacing of the
 * edge still wraps: the browser breaks before it sees the margin). Not behind a line break: the
 * run ends on the next, empty line.
 */
export function runEnd(style: Spaced, last: boolean): string | undefined {
  const spacing = style.letterSpacing ?? 0;
  if (spacing === 0 || (spacing > 0 && !last) || style.text?.endsWith('\n')) return undefined;
  return spacing < 0 ? u(-spacing) : `calc(${u(-spacing)} * (1 - var(${END_ON_PARAGRAPH}, 0)))`;
}

/** The paragraph's own share of `runEnd`: inside a block as wide as its text. */
const paragraphEnd = (paragraph: LiveParagraph): string => {
  const spacing = lastSpacing(paragraph);
  return spacing > 0 ? `calc(${u(-spacing)} * var(${END_ON_PARAGRAPH}, 0))` : '0px';
};

/**
 * A run's text as Impress lines it: its under- or strike-line stops at a line's last letter,
 * the space where the line breaks not lined (the browser lines a space it hangs at the break).
 * So the run's spaces collapse where a line breaks – each run of spaces kept as wide by
 * non-breaking ones but its last (where it may break); leading ones all where they start the
 * paragraph or follow a space (not to collapse into it).
 */
export function linedText(text: string, leading: boolean): string {
  return text.replace(/ +/g, (spaces, at: number) =>
    leading && at === 0 ? '\u00a0'.repeat(spaces.length) : `${'\u00a0'.repeat(spaces.length - 1)} `,
  );
}

/** The style a paragraph's line box is measured by: its first run's, or its mark's. */
export const strutOf = (paragraph: LiveParagraph): LiveTextStyle =>
  paragraph.runs.find((run) => run.text.trim()) ?? paragraph.runs[0] ?? paragraph.mark;

/** `first`: Impress leaves out the space above a box's first paragraph. */
export function paragraphCss(paragraph: LiveParagraph, first = false): CSSProperties {
  const strut = strutOf(paragraph);
  return {
    ...textCss(strut, paragraph, false),
    margin: 0,
    marginInlineEnd: paragraphEnd(paragraph),
    paddingTop: spacedCss(first ? 0 : paragraph.spaceBefore),
    paddingBottom: spacedCss(paragraph.spaceAfter),
    paddingLeft: u(paragraph.marginLeft),
    textIndent: u(paragraph.indent),
    textAlign: paragraph.align,
    position: 'relative',
    top: baselineShift(strut, paragraph),
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
    tabSize: u(1.25 * PT_PER_CM),
  };
}

/** Where a block of text without wrap lies across its box (`LiveElement.noWrap`). */
const ACROSS = { left: 'flex-start', center: 'center', right: 'flex-end' } as const;

/**
 * A text without wrap ({@link LiveElement.noWrap}): one block as wide as its widest line (or
 * the box, `fill`), put across the box by the column's cross axis – which runs a wider block out
 * of the box on both sides when centred, to the left when right (a line's own `text-align` would
 * start-align it once it is wider than the box). Its lines keep their `pre-wrap`: never wider
 * than the block, they do not wrap, and a space at a line's end hangs as in Impress.
 */
export const noWrapCss = (noWrap: NonNullable<LiveElement['noWrap']>): CSSProperties => ({
  ...asWideAsText,
  width: 'max-content',
  ...(noWrap.fill ? { minWidth: '100%' } : {}),
  alignSelf: ACROSS[noWrap.align],
  flexShrink: 0,
});

const JUSTIFY: Record<LiveElement['verticalAlign'], CSSProperties['justifyContent']> = {
  top: 'flex-start',
  middle: 'center',
  bottom: 'flex-end',
};

/**
 * The shadow Impress draws on a text's letters: its box's own, when the box is not filled –
 * a filled box casts it itself, its letters none.
 */
export function letterShadow(look: ElementLook | null | undefined): ElementShadow | null {
  const shadow = look?.effects.shadow;
  return shadow && look && !isFilled(look) ? shadow : null;
}

/** Whether Impress fills the box: a colour, or a layer shown. */
export const isFilled = (look: ElementLook) =>
  look.fill !== null || look.fills.some((layer) => layer.visible && layer.opacity > 0);

/**
 * {@link letterShadow} as CSS on the box – its parts as variables too: see-through letters cast
 * a fainter shadow (as in Impress), set by their run ({@link textCss}).
 */
function letterShadowCss(shadow: ElementShadow): CSSProperties {
  const n = Number.parseInt(shadow.color.slice(1), 16);
  const rgb = `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
  const alpha = Number(Math.min(1, Math.max(0, shadow.opacity)).toFixed(3));
  const at = `${u(shadow.x)} ${u(shadow.y)} ${u(shadow.blur)}`;
  return {
    textShadow: `${at} rgb(${rgb} / ${alpha})`,
    '--letter-shadow-at': at,
    '--letter-shadow-rgb': rgb,
    '--letter-shadow-alpha': String(alpha),
  } as CSSProperties;
}

/**
 * A box growing with its text: at least as high as in the file – its own height, as Impress
 * takes it (not the one it was drawn at), grown only by more text, and grown as Impress grows
 * it (`grownBox`): from its top down, from its foot up, from its middle both ways.
 */
function growingCss(y: number, h: number, upwards: number): CSSProperties {
  // Placed by its anchor and moved up by its share of its own height – laid out from its top as
  // any box, its letters on the same pixels as Impress's (`bottom` put them one lower).
  return {
    top: `${(y + h * upwards) * 100}%`,
    ...(upwards ? { translate: `0 ${-upwards * 100}%` } : {}),
    minHeight: `${h * 100}%`,
  };
}

/**
 * Where an element sits on the slide and how its box is drawn – `textOnly`: no fill, the shape
 * drawn apart under it (`ElementView`'s outline, a stand-in).
 */
export function boxCss(
  element: EditableElement,
  live: LiveElement,
  textOnly = false,
): CSSProperties {
  const { x, y, w, h } = element.bbox;
  // A drawn shape lays its text out in its text area (a hexagon's middle), the padding inside.
  // Upside down (mirrored vertically), Impress turns its text half round (probed, `--sample`
  // „editor effects“): laid out so, in its text area mirrored back.
  const upside = !!element.flip?.y;
  const skew = element.paint?.skew;
  const area =
    live.textArea &&
    mirroredInset(live.textArea, upside ? { x: !element.flip?.x, y: false } : element.flip);
  const inset = (pt: number, share: number | undefined, of: string) =>
    share ? `calc(${u(pt)} + ${Number(share.toFixed(5))} * ${of})` : u(pt);
  const across = `${w * 100}cqw`;
  const down = `${h} * var(--page-h)`;
  const shadow = letterShadow(element.look);
  return {
    position: 'absolute',
    left: `${x * 100}%`,
    width: `${w * 100}%`,
    ...(live.autoGrow
      ? growingCss(y, h, growsUpwards(live))
      : { top: `${y * 100}%`, height: `${h * 100}%` }),
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: JUSTIFY[live.verticalAlign],
    paddingTop: inset(live.padding.top, area?.top, down),
    paddingRight: inset(live.padding.right, area?.right, across),
    paddingBottom: inset(live.padding.bottom, area?.bottom, down),
    paddingLeft: inset(live.padding.left, area?.left, across),
    // See-through as Impress blends it (`draw:opacity`, a growing box drawn here), its text not.
    background: textOnly ? 'transparent' : seeThrough(live.fill, element.paint?.fillOpacity),
    ...(shadow ? letterShadowCss(shadow) : {}),
    // Turned around its centre, as Impress turns it – and tilted in depth as its picture is,
    // slanted inside the turned box (a painted text's, `paint.skew`).
    ...(elementTransform(element.rotation, element.tilt) || upside || skew
      ? {
          transform: [
            elementTransform(element.rotation, element.tilt),
            skew && `skewX(${skew}deg)`,
            upside && 'rotate(180deg)',
          ]
            .filter(Boolean)
            .join(' '),
        }
      : {}),
  };
}

const seeThrough = (fill: string | null | undefined, opacity: number | undefined) =>
  !fill
    ? 'transparent'
    : opacity === undefined
      ? fill
      : `color-mix(in srgb, ${fill} ${Number((opacity * 100).toFixed(2))}%, transparent)`;

/** Where an element is: its box before the turn, the turn (degrees clockwise), its mirroring. */
export interface Frame {
  bbox: Rect;
  rotation: number;
  flip?: ElementFlip | null;
}

/**
 * How a picture of an element drawn at `from` shows it at `to` – turned on, and mirrored in the
 * element's own directions (`flip` changed): around the element's centre; `undefined`: as drawn.
 */
export function frameTransform(from: Frame, to: Frame): string | undefined {
  const sx = !!from.flip?.x !== !!to.flip?.x ? -1 : 1;
  const sy = !!from.flip?.y !== !!to.flip?.y ? -1 : 1;
  if (sx === 1 && sy === 1) {
    const turn = to.rotation - from.rotation;
    return turn ? `rotate(${turn}deg)` : undefined;
  }
  return `rotate(${to.rotation}deg) scale(${sx}, ${sy}) rotate(${-from.rotation}deg)`;
}

/**
 * A picture around an element (`box`, drawn where the element was – `from`) where it is now
 * (`to`): moved and stretched with its box, turned and mirrored by what changed since around its
 * centre. A turned element stretches along its own sides, not the slide's: the picture is turned
 * back, stretched and turned on (a turned triangle pulled longer stayed a sliver drawn across).
 */
export function turnedCss(box: Rect, from: Frame, to: Frame): CSSProperties {
  const css = ({ x, y, w, h }: Rect): CSSProperties => ({
    left: `${x * 100}%`,
    top: `${y * 100}%`,
    width: `${w * 100}%`,
    height: `${h * 100}%`,
  });
  if (from.rotation || to.rotation) {
    if (box.w <= 0 || box.h <= 0) return css(box);
    const fx = !!from.flip?.x !== !!to.flip?.x ? -1 : 1;
    const fy = !!from.flip?.y !== !!to.flip?.y ? -1 : 1;
    const sx = (from.bbox.w > 0 ? to.bbox.w / from.bbox.w : 1) * fx;
    const sy = (from.bbox.h > 0 ? to.bbox.h / from.bbox.h : 1) * fy;
    // Centres: around the old one it is turned back and stretched, onto the new one moved.
    const fromX = from.bbox.x + from.bbox.w / 2;
    const fromY = from.bbox.y + from.bbox.h / 2;
    const dx = ((to.bbox.x + to.bbox.w / 2 - fromX) / box.w) * 100;
    const dy = ((to.bbox.y + to.bbox.h / 2 - fromY) / box.h) * 100;
    const parts = [
      dx || dy ? `translate(${dx}%, ${dy}%)` : '',
      to.rotation ? `rotate(${to.rotation}deg)` : '',
      sx !== 1 || sy !== 1 ? `scale(${sx}, ${sy})` : '',
      from.rotation ? `rotate(${-from.rotation}deg)` : '',
    ].filter(Boolean);
    return {
      ...css(box),
      transform: parts.join(' ') || undefined,
      transformOrigin: `${((fromX - box.x) / box.w) * 100}% ${((fromY - box.y) / box.h) * 100}%`,
    };
  }
  const placed = stretched(box, from.bbox, to.bbox);
  const transform = frameTransform(from, to);
  if (!transform || placed.w <= 0 || placed.h <= 0) return css(placed);
  const cx = to.bbox.x + to.bbox.w / 2;
  const cy = to.bbox.y + to.bbox.h / 2;
  return {
    ...css(placed),
    transform,
    transformOrigin: `${((cx - placed.x) / placed.w) * 100}% ${((cy - placed.y) / placed.h) * 100}%`,
  };
}

/** `box` (a picture around an element at `from`) moved and stretched with it to `to`. */
export function stretched(box: Rect, from: Rect, to: Rect): Rect {
  const sx = from.w > 0 ? to.w / from.w : 1;
  const sy = from.h > 0 ? to.h / from.h : 1;
  return {
    x: to.x + (box.x - from.x) * sx,
    y: to.y + (box.y - from.y) * sy,
    w: box.w * sx,
    h: box.h * sy,
  };
}
