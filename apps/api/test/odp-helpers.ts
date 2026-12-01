import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import JSZip from 'jszip';
import type { SlideLayers } from '@slider/shared';
import type { Renderer, RenderJob } from '../src/render';
import { makeSlidesPdf } from './pdf';

/** Helpers for tests of ODP decks (BER-177). */

export const DEMO_ODP = new Uint8Array(
  readFileSync(new URL('../../../packages/odp/test/fixtures/demo.odp', import.meta.url)),
);

/**
 * The demo deck with an element the browser does not draw: its note („Hinweis“, slide 3) filled
 * with a picture outside the file (not read), so a slide holds a part with a stand-in.
 */
export async function demoWithDrawnPart(): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(DEMO_ODP);
  const content = await zip.file('content.xml')!.async('string');
  zip.file(
    'content.xml',
    content
      .replace(
        '</office:automatic-styles>',
        '<draw:fill-image draw:name="lost" xlink:href="https://example.invalid/lost.png"/><style:style style:name="gr-lost" style:family="graphic" style:parent-style-name="gr3"><style:graphic-properties draw:fill="bitmap" draw:fill-image-name="lost"/></style:style></office:automatic-styles>',
      )
      .replace(/(draw:name="Hinweis"[^>]*?draw:style-name=)"[^"]*"/, '$1"gr-lost"'),
  );
  return zip.generateAsync({ type: 'uint8array' });
}

/** What the server Chrome is given to draw (`modelOf` in services/eigen-slides.ts). */
export interface DrawnModel {
  slides: { layers: SlideLayers }[];
}

/**
 * A fake server Chrome: a 1 × 1 WebP for every slide drawn, its colour by what it was given to draw
 * (different slides never look alike, the same one drawn again does), a one-page PDF; each model
 * it was given lands in `models`. While `failing.full`, every 3840 picture after the 1280 one fails.
 */
export async function fakeRenderer(
  models: DrawnModel[] = [],
  failing = { full: false },
): Promise<Renderer> {
  const pdf = makeSlidesPdf([{ texts: [] }]);
  const drawn = async (job: RenderJob) => {
    models.push(job.model as DrawnModel);
    const canvas = createCanvas(1, 1);
    // The addresses of a job's pictures change with each job: not what it draws.
    const drawn = JSON.stringify(job.model, (_, value: unknown) =>
      typeof value === 'string' && value.includes('/__render/') ? '' : value,
    );
    const n = createHash('sha256').update(drawn).digest().readUInt32BE(0);
    canvas.getContext('2d').fillStyle = `rgb(${n % 256}, ${(n >> 8) % 256}, 128)`;
    canvas.getContext('2d').fillRect(0, 0, 1, 1);
    return new Uint8Array(await canvas.encode('webp'));
  };
  return {
    renderSlide: async (job) => {
      const webp = await drawn(job);
      return { image: webp, thumbnail: webp, refused: [], broken: [] };
    },
    renderSlideStaged: async (job) => {
      const webp = await drawn(job);
      return {
        image: failing.full ? Promise.reject(new Error('3840 hung')) : Promise.resolve(webp),
        thumbnail: webp,
        refused: [],
        broken: [],
      };
    },
    renderPdf: async (job) => (
      models.push(job.model as DrawnModel),
      { pdf, refused: [], broken: [] }
    ),
    version: () => 'fake',
    stats: () => ({}) as ReturnType<Renderer['stats']>,
    close: async () => {},
  };
}

export const odpForm = (bytes: Uint8Array, name = 'Strategie.odp') => {
  const body = new FormData();
  body.append('file', new File([bytes as Uint8Array<ArrayBuffer>], name));
  return body;
};
