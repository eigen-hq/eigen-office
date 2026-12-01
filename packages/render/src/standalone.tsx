import type { EditableElement, FillLayer, SlideLayers, WorkspaceFont } from '@slider/shared';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { loadFonts, registerOfficeFonts, setWorkspaceFonts } from './fonts';
import { StaticSlide } from './StaticSlide';
import { keepOnlyWorkspaceFonts } from './workspace-fonts';

/*
 * One slide drawn into a page without the app – what the server's Chrome calls (Phase 2 of
 * docs/plan-eigenes-format.md): the model of the slide, the URLs of its layer pictures and the
 * fonts in; it resolves once the fonts are in and every picture is decoded, so a screenshot taken
 * then is the slide as the editor shows it. Bundled on its own (`bun run build:standalone`):
 * React, `@slider/shared` and this package – nothing of apps/web.
 */

export interface StandaloneSlide {
  /** The slide's elements, bottom first (`DeckViewState` / `DeckEditState` slide). */
  elements: readonly EditableElement[];
  /** Its parts composed (`SlideLayers`, `?compose=1`): a stand-in where the browser draws none. */
  layers: SlideLayers;
  /** The slides' size in centimetres. */
  pageSize: { width: number; height: number };
  /** The slide's own background, if it has one (`ownBackground`: its `backgroundFills`). */
  backgroundFills?: readonly FillLayer[] | null;
  /** What its master shows on it and its master's background (`masterElements`, `masterFills`). */
  masterElements?: readonly EditableElement[];
  masterFills?: readonly FillLayer[] | null;
  /**
   * Where a picture of the file (`Pictures/…`) is read: a function, or – across
   * `page.evaluate`, which takes no functions – each picture's URL by its `src`.
   */
  pictureUrl: ((src: string) => string) | Readonly<Record<string, string>>;
  /** Where the office fonts' files lie (`/fonts/office` on our server). */
  officeFonts?: string;
  /** The workspace's own fonts (`DeckViewState.fonts`). */
  workspaceFonts?: readonly WorkspaceFont[];
}

export interface DrawnSlide {
  /** Pictures that could not be loaded or decoded – the slide is not whole without them. */
  failed: string[];
  /** Takes the slide out of the node again. */
  unmount: () => void;
}

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * The pictures drawn as CSS backgrounds or masks in `node` (picture fills, the slide's own
 * ground, a path's outline, a transparency gradient) and by SVG (a pattern of tiles moved along,
 * `PictureTiles`).
 */
function backgroundUrls(node: HTMLElement): string[] {
  const urls = new Set<string>();
  for (const image of node.querySelectorAll('image')) {
    const href = image.getAttribute('href');
    if (href) urls.add(href);
  }
  for (const element of [node, ...node.querySelectorAll<HTMLElement>('*')]) {
    const style = getComputedStyle(element);
    // Chrome quotes each (`url("…")`, `"` and `\` escaped): a mask's SVG holds `url(#…)` itself.
    for (const image of [style.backgroundImage, style.maskImage])
      for (const [, url] of image.matchAll(/url\("((?:[^"\\]|\\.)*)"\)/g))
        if (url) urls.add(url.replace(/\\(.)/g, '$1'));
  }
  return [...urls];
}

const decoded = (url: string) => {
  const image = new Image();
  image.src = url;
  return image.decode();
};

/**
 * Draws `slide` into `node` (sized by the caller: the slide fills its width at its aspect) and
 * resolves once its fonts are in and its pictures are decoded and painted.
 */
export async function renderSlide(node: HTMLElement, slide: StandaloneSlide): Promise<DrawnSlide> {
  registerOfficeFonts(slide.officeFonts);
  setWorkspaceFonts(slide.workspaceFonts ?? []);
  const { width, height } = slide.pageSize;
  node.style.position ||= 'relative';
  node.style.aspectRatio = height > 0 ? `${width} / ${height}` : '16 / 9';
  const { pictureUrl } = slide;
  const urlOf =
    typeof pictureUrl === 'function' ? pictureUrl : (src: string) => pictureUrl[src] ?? src;
  const root = createRoot(node);
  flushSync(() =>
    root.render(
      <StaticSlide
        elements={slide.elements}
        layers={slide.layers}
        pageSize={slide.pageSize}
        backgroundFills={slide.backgroundFills}
        masterElements={slide.masterElements}
        masterFills={slide.masterFills}
        pictureUrl={urlOf}
      />,
    ),
  );
  // Every text's faces asked for (`font-display: block` would wait to be drawn), then whatever
  // else the page uses.
  const texts: Promise<void>[] = [];
  const visit = (elements: readonly EditableElement[]) => {
    for (const element of elements) {
      if (element.live) texts.push(loadFonts(element.live));
      if (element.children) visit(element.children);
    }
  };
  visit(slide.elements);
  if (slide.layers.masterLayers) visit(slide.masterElements ?? []);
  await Promise.all(texts);
  await document.fonts.ready;
  const failed = new Set<string>();
  const seen = new Set<string>();
  // Pictures, then what drawing them brought (a filled picture is sized once its own aspect is
  // known, `usePictureAspect`) – till nothing new comes.
  for (let round = 0; round < 5; round++) {
    const waits: Promise<void>[] = [];
    for (const img of node.querySelectorAll('img')) {
      const url = img.currentSrc || img.src;
      if (seen.has(url)) continue;
      seen.add(url);
      waits.push(img.decode().catch(() => void failed.add(url)));
    }
    for (const url of backgroundUrls(node)) {
      if (seen.has(url)) continue;
      seen.add(url);
      waits.push(decoded(url).catch(() => void failed.add(url)));
    }
    if (!waits.length) break;
    await Promise.all(waits);
    // Laid out and painted with them.
    await frame();
    await frame();
  }
  return { failed: [...failed], unmount: () => root.unmount() };
}

/** One slide of an {@link EigenRenderInput}: what {@link StandaloneSlide} takes of it. */
export interface EigenSlide {
  elements: readonly EditableElement[];
  layers: SlideLayers;
  backgroundFills?: readonly FillLayer[] | null;
  masterElements?: readonly EditableElement[];
  masterFills?: readonly FillLayer[] | null;
}

/**
 * What the server Chrome hands `window.eigenRender` (`apps/api/src/render`, its `RenderInput`):
 * slides of one deck, each laid out at `size` (CSS pixels) – one for a picture, every page one
 * after another for a PDF.
 */
export interface EigenRenderInput {
  model: {
    pageSize: { width: number; height: number };
    slides: readonly EigenSlide[];
    /** Each picture of the file (`Pictures/…`) by its `src`: where it is read. */
    pictures: Readonly<Record<string, string>>;
    officeFonts?: string;
    workspaceFonts?: readonly WorkspaceFont[];
  };
  size: { width: number; height: number };
  mode: 'image' | 'pdf';
}

/** What the last {@link eigenRender} drew: taken out before the next. */
let drawnLast: DrawnSlide[] = [];

/**
 * The server Chrome's entry (the render bundle's contract, `apps/api/src/render/index.ts`): draws
 * the slides into the page and resolves once they are whole – rejects when one is not (a picture
 * that did not load), so the server takes another picture for it instead of a broken one.
 */
export async function eigenRender({ model, size, mode }: EigenRenderInput): Promise<void> {
  for (const slide of drawnLast) slide.unmount();
  drawnLast = [];
  document.body.replaceChildren();
  Object.assign(document.body.style, { margin: '0', background: 'white' });
  const workspaceFonts = model.workspaceFonts ?? [];
  // A page drawing one workspace's deck after another's: none of the other's faces stays.
  keepOnlyWorkspaceFonts(workspaceFonts);
  const last = model.slides.length - 1;
  const nodes = model.slides.map((_, i) => {
    const node = document.createElement('div');
    Object.assign(node.style, {
      position: 'relative',
      overflow: 'hidden',
      width: `${size.width}px`,
      height: `${size.height}px`,
      ...(mode === 'pdf' && i < last && { breakAfter: 'page' }),
    });
    document.body.append(node);
    return node;
  });
  drawnLast = await Promise.all(
    model.slides.map((slide, i) =>
      renderSlide(nodes[i] as HTMLElement, {
        ...slide,
        pageSize: model.pageSize,
        pictureUrl: model.pictures,
        officeFonts: model.officeFonts,
        workspaceFonts,
      }),
    ),
  );
  const failed = drawnLast.flatMap((slide) => slide.failed);
  if (failed.length > 0) throw new Error(`Slide not whole, failed: ${failed.join(' ')}`);
}

declare global {
  interface Window {
    /** The server's Chrome calls this (`page.evaluate`). */
    renderSlide?: typeof renderSlide;
    /** The render bundle's contract with the server Chrome (`apps/api/src/render`). */
    eigenRender?: typeof eigenRender;
  }
}

if (typeof window !== 'undefined') {
  window.renderSlide = renderSlide;
  window.eigenRender = eigenRender;
}
