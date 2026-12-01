import { chartSchema, isFilePicture, type ElementPaint, type EmbeddedObject } from '@slider/shared';
import type { OdpArchive } from '../archive';
import { attr, childrenOf, firstChild, tagOf, type XmlNode, type XmlPart } from '../xml';
import { readChart } from './chart';
import { readFormula } from './math';
import { replacementFormat, type ReplacementFormat } from '../image-size';

export type { ReplacementFormat };

/*
 * Embedded objects (`draw:object`, `draw:object-ole` in a frame, `dr3d:scene` – the plan's E6) as
 * the browser draws them, in this order: a chart from its own data (`readChart`); the file's
 * picture of the object (a sibling `draw:image`, else `ObjectReplacements/<object>`) when it is
 * one the browser shows; a formula as MathML (`readFormula`); else a neutral placeholder. The
 * object stays in the file untouched – only what is drawn is decided here.
 */

/** Formats the browser shows as they are; metafiles (SVM, EMF, WMF) it does not. */
const SHOWN = new Set<ReplacementFormat>(['png', 'jpeg', 'gif', 'webp', 'svg']);
/** Bytes enough to tell any of them. */
const HEAD = 64;
/** Replacements told apart at most – a file with more gets placeholders for the rest. */
const MAX_REPLACEMENTS = 500;
const RASTER_OR_SVG = /\.(png|jpe?g|gif|webp|svg)$/i;

/** What an object's parts and replacements are read from (`OdpDocument`). */
export type EmbeddedParts = {
  /** The XML parts of embedded objects (`Object 1/content.xml`, …), by path. */
  parts: ReadonlyMap<string, XmlPart>;
  /** The formats of `ObjectReplacements/…`, by path ({@link readReplacementFormats}). */
  replacements: ReadonlyMap<string, ReplacementFormat>;
};

/** The formats of a file's replacement pictures, each read from its first bytes only. */
export async function readReplacementFormats(
  archive: OdpArchive,
): Promise<Map<string, ReplacementFormat>> {
  const paths = archive
    .paths()
    .filter((path) => path.startsWith('ObjectReplacements/') && isFilePicture(path))
    .slice(0, MAX_REPLACEMENTS);
  const formats = new Map<string, ReplacementFormat>();
  for (const path of paths) {
    const format = replacementFormat(
      await archive.readHead(path, HEAD).catch(() => new Uint8Array()),
    );
    if (format) formats.set(path, format);
  }
  return formats;
}

/** Whether an element is an embedded object: a frame holding one, or a 3D scene. */
export function isEmbeddedObject(node: XmlNode): boolean {
  return tagOf(node) === 'dr3d:scene' || (tagOf(node) === 'draw:frame' && !!objectIn(node));
}

/** How the browser draws an embedded object (`ElementPaint.object`), `undefined` for no object. */
export function embeddedObjectPaint(
  node: XmlNode,
  { parts, replacements }: EmbeddedParts,
): ElementPaint | undefined {
  const drawn = (object: EmbeddedObject): ElementPaint => ({
    outline: 'object',
    radius: 0,
    object,
  });
  if (tagOf(node) === 'dr3d:scene') return drawn({ type: 'placeholder', kind: 'scene' });
  const object = tagOf(node) === 'draw:frame' ? objectIn(node) : undefined;
  if (!object) return undefined;
  // An empty placeholder (`presentation:placeholder`, no object yet): nothing shown, as in a show.
  if (!attr(object, 'xlink:href') && attr(node, 'presentation:placeholder') === 'true')
    return { outline: 'rect', radius: 0 };
  const folder = packagePath(attr(object, 'xlink:href'));
  const content = folder ? parts.get(`${folder}/content.xml`) : undefined;
  const kind =
    tagOf(object) === 'draw:object-ole' ? 'ole' : content ? contentKind(content) : 'object';
  if (kind === 'chart' && content) {
    const chart = readChart(content, parts.get(`${folder}/styles.xml`));
    // Within the model's bounds (sizes, colours, counts) – else as an object without a renderer.
    if (chart && chartSchema.safeParse(chart).success) return drawn({ type: 'chart', chart });
  }
  const picture = replacementOf(node, folder, replacements);
  if (picture) return drawn({ type: 'picture', src: picture });
  if (kind === 'formula' && content) {
    const math = readFormula(content);
    if (math) return drawn({ type: 'formula', math, size: 12 });
  }
  return drawn({ type: 'placeholder', kind });
}

/** The object of a frame (`draw:object`, `draw:object-ole`). */
const objectIn = (frame: XmlNode): XmlNode | undefined =>
  childrenOf(frame).find((child) => {
    const tag = tagOf(child);
    return tag === 'draw:object' || tag === 'draw:object-ole';
  });

/** A path inside the package without its `./` and a folder's closing `/`; `null` for a link out. */
function packagePath(href: string | undefined): string | null {
  const path = href
    ?.trim()
    .replace(/^(\.\/)+/, '')
    .replace(/\/+$/, '');
  return path && !/^[a-z][a-z0-9+.-]*:/i.test(path) && !path.startsWith('/') && !path.includes('..')
    ? path
    : null;
}

/** What an object's content holds. */
function contentKind(content: XmlPart): 'chart' | 'formula' | 'object' {
  for (const root of content.nodes) {
    const tag = tagOf(root);
    if (tag === 'math' || tag?.endsWith(':math')) return 'formula';
    if (tag !== 'office:document-content') continue;
    const body = firstChild(root, 'office:body');
    if (body && firstChild(body, 'office:chart')) return 'chart';
  }
  return 'object';
}

/**
 * The file's picture of an object the browser shows: a `draw:image` beside it in the frame,
 * else `ObjectReplacements/<its folder>` – a replacement by the format its bytes have, any
 * other picture by its ending. `undefined` when there is none (or only a metafile).
 */
function replacementOf(
  frame: XmlNode,
  folder: string | null,
  replacements: ReadonlyMap<string, ReplacementFormat>,
): string | undefined {
  const candidates = childrenOf(frame)
    .filter((child) => tagOf(child) === 'draw:image')
    .map((image) => packagePath(attr(image, 'xlink:href')));
  if (folder) candidates.push(`ObjectReplacements/${folder}`);
  return (
    candidates.find((path): path is string => {
      if (!path || !isFilePicture(path)) return false;
      const format = replacements.get(path);
      return format
        ? SHOWN.has(format)
        : !path.startsWith('ObjectReplacements/') && RASTER_OR_SVG.test(path);
    }) ?? undefined
  );
}
