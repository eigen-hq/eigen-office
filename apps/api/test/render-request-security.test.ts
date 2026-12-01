import { readFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { PDFDocument, PDFName, PDFRawStream } from '@cantoo/pdf-lib';
import { shareIdenticalStreams } from '../src/render/pdf-shrink';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { expect, it } from 'vitest';
import { MAX_JSON_BODY_BYTES } from '../src/http/validate';
import { rasterizePdf } from '../src/import/pdf-pages';
import { silentLogger } from '../src/logger';
import { allowOwn, createRenderer, findRenderChrome, RenderTimedOut } from '../src/render';
import { createTestContext } from './helpers';

it('caps render options before deck access, including streamed bodies without Content-Length', async () => {
  const ctx = await createTestContext();
  try {
    const deck = crypto.randomUUID();
    for (const suffix of ['slides/absent/layers']) {
      const url = `/api/decks/${deck}/edit/${suffix}`;
      expect((await ctx.request(url, { method: 'POST' })).status).toBe(404);
      expect(
        (await ctx.request(url, { method: 'POST', json: { priority: 'background' } })).status,
      ).toBe(404);
      expect((await ctx.request(url, { method: 'POST', body: '{invalid' })).status).toBe(400);
      expect(
        (await ctx.request(url, { method: 'POST', json: { priority: 'unknown' } })).status,
      ).toBe(400);
      const huge = JSON.stringify({ padding: 'x'.repeat(MAX_JSON_BODY_BYTES + 1) });
      const declared = await ctx.request(url, {
        method: 'POST',
        body: huge,
        headers: { 'Content-Length': String(huge.length) },
      });
      expect(declared.status).toBe(413);
      let cancelled = false;
      let pulls = 0;
      const stream = new ReadableStream<Uint8Array>(
        {
          pull(controller) {
            pulls++;
            controller.enqueue(new Uint8Array(64 * 1024).fill(32));
          },
          cancel() {
            cancelled = true;
          },
        },
        { highWaterMark: 0 },
      );
      const streamed = await ctx.request(url, { method: 'POST', body: stream, duplex: 'half' });
      expect(streamed.status).toBe(413);
      expect(cancelled).toBe(true);
      expect(pulls).toBeLessThanOrEqual(17);
    }
  } finally {
    await ctx.cleanup();
  }
});

/** The server Chrome, if this machine has it (scripts/render-chrome.sh); CI's test jobs do not. */
const renderChrome = findRenderChrome(process.env.RENDER_CHROME_PATH);

/** A local HTTP server that logs every connection and request; `answer` replies. */
async function loggedServer(answer: (url: URL, res: ServerResponse) => void) {
  const log: string[] = [];
  const server = createServer((req, res) => {
    log.push(`${req.method} ${req.url}`);
    answer(new URL(req.url ?? '/', 'http://x'), res);
  });
  server.on('connection', () => log.push('connect'));
  server.on('upgrade', (req, socket) => {
    log.push(`upgrade ${req.url}`);
    socket.destroy();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { log, origin, close: () => new Promise((resolve) => server.close(resolve)) };
}

it.skipIf(!renderChrome)(
  'the server Chrome reaches nothing outside our own server, and draws what it may load',
  { timeout: 60_000 },
  async () => {
    const canvas = createCanvas(40, 40);
    const paint = canvas.getContext('2d');
    paint.fillStyle = '#ff0000';
    paint.fillRect(0, 0, 40, 40);
    // A see-through corner: such a picture Chrome embeds on every page it prints it on.
    paint.clearRect(0, 0, 2, 2);
    const red = await canvas.encode('png');
    const font = readFileSync(
      new URL('../../web/public/fonts/office/AbrilFatface-Regular.woff2', import.meta.url),
    );
    const outside = await loggedServer((_url, res) => res.end('outside'));
    // Everything a page could try to reach outside: the render bundle runs `input.model.tries`.
    const tries = `
      const out = ${JSON.stringify(outside.origin)};
      const img = (src) => { const i = new Image(); i.src = src; document.body.append(i); };
      img(out + '/img.png');
      img(input.layerUrls.redirect);
      img('http://example.com/far.png');
      fetch(out + '/fetch').catch(() => {});
      fetch('https://example.com/far').catch(() => {});
      navigator.sendBeacon(out + '/beacon', 'x');
      try { new WebSocket(out.replace('http', 'ws') + '/socket'); } catch {}
      const link = document.createElement('link');
      link.rel = 'preconnect'; link.href = out + '/preconnect'; document.head.append(link);
      const prefetch = document.createElement('link');
      prefetch.rel = 'dns-prefetch'; prefetch.href = 'https://example.org'; document.head.append(prefetch);
      const frame = document.createElement('iframe'); frame.src = out + '/frame'; document.body.append(frame);
      const style = document.createElement('div');
      style.style.cssText = 'width:10px;height:10px;background:url(' + out + '/bg.png)';
      document.body.append(style);
      window.open(out + '/popup');
      new Worker(URL.createObjectURL(new Blob(
        ['fetch(' + JSON.stringify(out + '/worker') + ').catch(() => {})'],
        { type: 'text/javascript' },
      )));
      const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:' + out.slice(7) }] });
      pc.createDataChannel('x');
      pc.createOffer().then((offer) => pc.setLocalDescription(offer)).catch(() => {});
    `;
    const bundle = `<!doctype html><html><head><style>
      @font-face { font-family: Test; src: url(/fonts/test.woff2) format('woff2'); }
      body { margin: 0 } #slide { width: 1280px; height: 720px; background: #fff; position: relative }
    </style></head><body><script>
      window.eigenRender = async (input) => {
        if (input.model.loop) for (;;) {}
        document.body.innerHTML = '';
        const count = input.mode === 'pdf' ? input.model.slides : 1;
        for (let n = 0; n < count; n++) {
          const slide = document.createElement('div');
          slide.id = 'slide';
          if (n < count - 1) slide.style.breakAfter = 'page';
          if (input.model.fill) {
            Object.assign(slide.style, { width: input.size.width + 'px', height: input.size.height + 'px', background: '#f00', overflow: 'hidden' });
          }
          slide.innerHTML = '<img src="' + input.layerUrls.red +
            '" style="position:absolute;left:0;top:0;width:640px;height:720px">' +
            '<p style="position:absolute;left:700px;font:40px Test">Folie ' + (n + 1) + '</p>';
          document.body.append(slide);
        }
        await document.fonts.load('40px Test');
        if (!document.fonts.check('40px Test')) throw new Error('font not loaded');
        if (input.model.tries) new Function('input', input.model.tries)(input);
      };
    </script></body></html>`;
    const own = await loggedServer((url, res) => {
      if (url.pathname === '/render/bundle.html') {
        res.setHeader('content-type', 'text/html');
        res.end(bundle);
      } else if (url.pathname === '/render/red.png') {
        res.setHeader('content-type', 'image/png');
        res.end(red);
      } else if (url.pathname === '/fonts/test.woff2') {
        res.setHeader('content-type', 'font/woff2');
        res.end(font);
      } else if (url.pathname === '/render/redirect.png') {
        res.writeHead(302, { location: `${outside.origin}/redirected.png` }).end();
      } else res.writeHead(404).end();
    });
    const renderer = createRenderer({
      size: 1,
      executablePath: renderChrome,
      network: { allow: allowOwn(own.origin, ['/render/', '/fonts/']) },
      log: silentLogger,
      jobTimeoutMs: 5_000,
    });
    const job = {
      bundle: `${own.origin}/render/bundle.html`,
      layerUrls: {
        red: `${own.origin}/render/red.png`,
        redirect: `${own.origin}/render/redirect.png`,
      },
      size: { width: 1280, height: 720 },
    };
    try {
      const slide = await renderer.renderSlide({ ...job, model: { tries } });
      // What the page started after drawing has had its chance to go out.
      await new Promise((resolve) => setTimeout(resolve, 1500));
      expect(outside.log).toEqual([]);
      // The allowed picture and font came from our server and were drawn.
      expect(own.log).toEqual(
        expect.arrayContaining([
          'GET /render/bundle.html',
          'GET /render/red.png',
          'GET /fonts/test.woff2',
          'GET /render/redirect.png',
        ]),
      );
      expect(slide.refused).toEqual(
        expect.arrayContaining([`${outside.origin}/img.png`, `${outside.origin}/redirected.png`]),
      );
      expect(slide.broken).toContain(`${outside.origin}/img.png`);
      expect(slide.broken).not.toContain(job.layerUrls.red);
      const image = await loadImage(Buffer.from(slide.image));
      const thumbnail = await loadImage(Buffer.from(slide.thumbnail));
      expect([image.width, image.height, thumbnail.width, thumbnail.height]).toEqual([
        3840, 2160, 1280, 720,
      ]);
      const check = createCanvas(3840, 2160).getContext('2d');
      check.drawImage(image, 0, 0);
      const [r, g, b] = check.getImageData(900, 1000, 1, 1).data;
      expect(r! > 240 && g! < 16 && b! < 16).toBe(true);
      expect(renderer.version()).toMatch(/^\d+\./);

      // A PDF: one page per slide, the slide's size (1280 × 720 px = 960 × 540 pt).
      const printed = await renderer.renderPdf({ ...job, model: { slides: 2 } });
      const pdf = await PDFDocument.load(printed.pdf);
      expect(pdf.getPages().map((page) => page.getSize())).toEqual([
        { width: 960, height: 540 },
        { width: 960, height: 540 },
      ]);
      // A picture Chrome embedded once per page it is on (it does so for a deck's layers) is
      // kept once, every page pointing at it, nothing else changed (pdf-shrink.ts).
      const twice = await PDFDocument.create();
      for (let n = 0; n < 2; n++) {
        const image = await twice.embedPng(red);
        twice.addPage([960, 540]).drawImage(image, { x: 0, y: 0, width: 960, height: 540 });
      }
      const images = (document: PDFDocument) =>
        document.context
          .enumerateIndirectObjects()
          .filter(
            ([, object]) =>
              object instanceof PDFRawStream &&
              object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'),
          ).length;
      const twiceBytes = await twice.save();
      expect(images(await PDFDocument.load(twiceBytes))).toBe(4); // the picture and its mask, per page
      const shared = await PDFDocument.load(await shareIdenticalStreams(twiceBytes));
      expect([images(shared), shared.getPageCount()]).toEqual([2, 2]);
      const unchanged = printed.pdf.slice();
      // Nothing left to share: the same bytes back.
      expect(await shareIdenticalStreams(unchanged)).toBe(unchanged);
      // A size Chrome rounds up (28 × 15.75 cm): the slide still fills its page to the edges.
      const odd = await renderer.renderPdf({
        ...job,
        size: { width: 1058.27, height: 595.28 },
        model: { slides: 1, fill: true },
      });
      const corners: number[][] = [];
      await rasterizePdf(odd.pdf, async ({ image }) => {
        const drawn = await loadImage(Buffer.from(image));
        const look = createCanvas(drawn.width, drawn.height).getContext('2d');
        look.drawImage(drawn, 0, 0);
        corners.push([...look.getImageData(drawn.width - 2, drawn.height - 2, 1, 1).data]);
      });
      expect(corners).toHaveLength(1);
      expect(corners[0]![0]! > 200 && corners[0]![1]! < 60).toBe(true);

      // A page stuck in a loop runs out of time and is replaced; the next job draws.
      await expect(renderer.renderSlide({ ...job, model: { loop: true } })).rejects.toBeInstanceOf(
        RenderTimedOut,
      );
      expect((await renderer.renderSlide({ ...job, model: {} })).image.byteLength).toBeGreaterThan(
        0,
      );
      // A hung capture on a loaded machine may add a page (index.ts `CaptureHung`).
      expect(renderer.stats().opened).toBeGreaterThanOrEqual(2);

      // A page that navigates itself away gets nowhere, and the next job on it draws again.
      await renderer
        .renderSlide({ ...job, model: { tries: `location.href = '${outside.origin}/leave';` } })
        .catch(() => null);
      await new Promise((resolve) => setTimeout(resolve, 500));
      const after = await renderer.renderSlide({ ...job, model: {} });
      expect(after.broken).toEqual([]);
      expect(outside.log).toEqual([]);
    } finally {
      await renderer.close();
      await own.close();
      await outside.close();
    }
  },
);
