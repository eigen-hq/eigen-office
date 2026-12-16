# Agent notes – tested facts the code does not show

Each fact was measured (LibreOffice 26.8, macOS); don't build around it without a new measurement.
Rules: [`CLAUDE.md`](../CLAUDE.md); invariants: [`do-not-break.md`](do-not-break.md).

## Impress – the reference

History (P7b, 2026-12-01): the app runs no LibreOffice any more. Until then a pool of running
`soffice` drew the editor's layer pictures, every slide picture and PDF (uploads one `soffice`
each, `office-worker.py` inside its profile, `fontconfigEnv` → `fonts/google`, `smoke-convert` in
the image, `LIBREOFFICE_*` settings). Now the server Chrome (below) draws all of it and what
neither it nor the browser draws is a stand-in (`plainParts`); renderer rows LibreOffice made were
reset by migration `0205_libreoffice_out`. What follows is how Impress lays out – the reference
`live-parity`, the goldens and the census measure against, with a local LibreOffice (dev tools
only: `apps/web/scripts/soffice.ts`, `packages/templates/src/build.ts`).
In the P3 and renderer notes further down, a part that „stays LibreOffice's“ was drawn by
LibreOffice for the app – today it is a stand-in; a measurement „against LibreOffice“ measured
Impress, the reference.

### Drawing

- Bitmap fills (`style:repeat="stretch"`) stretch over the shape's **upright bounds on the slide**:
  not turned with a turned shape, not mirrored with a mirrored one. Impress geometry: tight
  bounds (quarter pie = its quarter); PowerPoint presets (`ooxml-*`): the turned box.
- A turned shape's gradient lies over its upright bounds, not turned with it.

### Styles and text

- `style:parent-style-name` naming an **automatic** style is ignored in every family (graphic even
  draws garbage); only common styles (styles.xml) work as parents → fold them in
  (`inheritAutomaticParents`).
- Font never comes from `style:default-style`. No parent style → file's common „standard“, else
  LO's own (Liberation Sans 18 pt, padding 0.125/0.25 cm, filled). A „standard“ with only a font
  drops that padding, so blank decks' „standard“ carries padding too. Decks started blank
  2026-10-28…11-01 have none → Liberation Sans (`standardUnder` mirrors this).
- `style:font-name` in content.xml resolves only against content.xml's `font-face-decls`;
  undeclared = ignored (blank decks declare Inter in styles.xml only).
- Default text padding: 0.125/0.25 cm frames and shapes, **0 for presentation placeholders**.
- A picture frame with `presentation:placeholder="true"` is empty to LO: its `draw:image` is not
  drawn. Template picture placeholders land on slides unmarked.
- LO binds a master's presentation styles by the master's **display name**
  (`<display-name>-title`), not `style:name`. A property left out of the style takes LO's default
  (blue fill, line). LO ignores text properties of an automatic presentation style.
- More general (P3i, probed): a shape's text takes **nothing** of its automatic style – graphic or
  presentation, content.xml's or (a master's shape) styles.xml's – nor of an automatic
  `draw:text-style-name`: colour, size, alignment there are not drawn; their area and line are.
  Only exception seen: `style:font-independent-line-spacing` of the automatic `draw:text-style-name`
  holds (goldens: the demo's agenda). Second: a master's header/footer/date/page-number frame
  (`presentation:class`) takes its automatic `draw:text-style-name` whole – probed on Blue Curve's
  page number (MP4 made red 40pt: drawn so; the class removed: ignored). Its copy filled for a slide
  loses the class, so `masterShapesOn` marks it (`markFieldFrame`, read in `textContext`). Common styles (styles.xml `office:styles`) reach the text, and
  paragraph/span styles on `text:p`/`text:span` hold. Model: `StyleIndex.isCommon`, used by
  `textContext` and `settleAutoColor`. An empty placeholder still starts typing in its automatic
  look (a layout's own one, `OdpMasterPage.look`): LO draws nothing there, the typed runs carry it.
  A common presentation style named other than `<master display name>-<kind>` is dropped by LO
  (probe: a layout look copied to `…-shown` in `office:styles` was not drawn).
- Effects: `draw:shadow` + offsets, `loext:shadow-blur`, `loext:softedge-radius` (shrinks inward),
  `loext:glow-*`. An undeclared `loext:` prefix is silently ignored (`declareLoext`;
  `authoredProblems` must declare it too, else „Unknown namespace“). No backdrop blur in LO
  (Slider bakes it).
- Unfilled box: its shape shadow is cast by the letters; filled box casts it itself.
  `loext:opacity` on text = letter opacity; `0%` in default styles means „not set“ → write ≥ 1 %.
  Not drawn on letters: `loext:glow-text-*`, `fo:text-shadow`, `style:text-outline`. Gradient in
  letters only as Fontwork (not built).
- Text layout: Impress lays out on a 600 dpi device (font height in 1/100 mm → whole pixels;
  hhea ascent/descent each rounded). Chromium rounds ascent/descent to whole CSS px, half-leading
  down. Editor mirrors both (`layoutSize`, `lineBox`, `baselineShift` in `live/css.ts`).
- Kerning only where `style:letter-kerning="true"`; files saying nothing are not kerned (CSS
  `font-kerning: none`).
- Letter spacing (probed, LO 26.8): LO leaves positive `fo:letter-spacing` out only behind a
  paragraph's last character (centred/right, and in the wrap fit); lines ending at a wrap or a
  line break keep it, justified lines too – as Chrome. Negative spacing is left out behind every
  run and line break. `runEnd` takes it back as the run's end margin; in a block as wide as its
  text (no wrap; anchored where no paragraph wraps, `fitAnchored`: `asWideAsText`) the
  paragraph's margin does (such a block shrinks by a run's end margin, but Chrome breaks a line
  before it sees it). The editor's last run by CSS (`PARAGRAPH_END_CSS`). Open: a last line
  within one spacing of the edge still wraps in Chrome; no wrap + line break: the line before
  the break sits half a spacing off; anchored + wrapped with its longest line a paragraph's last:
  one spacing wide (off where anchor and alignment differ); negative spacing before a line break
  inside a run is kept.
- Turned text in LO's PDF is ~0.9 px off across the baseline (open; ~2.4 % in parity).
- `draw:auto-grow-height="true"` → drawn `max(svg:height, text)`; `fo:min-height` is ignored.
  It grows away from its text's anchor: top → down, bottom → up (foot stays), middle → both
  (`live/grow.ts`, `boxCss` – placed by `top` + `translate`; `bottom` put the letters 1 px low).
- Underline: LO puts its top at the font's `post` underlinePosition, as thick as its
  underlineThickness, through descenders – CSS `from-font` + `skip-ink: none` match (Space
  Grotesk 80 pt exact; small sizes ±1 px, Chrome snaps the line to pixels). Strike-through: LO's
  sits ~0.06 em lower than Chrome's (CSS can't move it; open). At a soft break LO lines all but
  the last space; Chrome ≥ 158 lines the hanging one too, so lined runs collapse spaces at breaks
  (`linedText`). Playwright's headless shell (156) never lines trailing spaces – check such things
  with `chromium.launch({ channel: 'chrome' })`.
- A shape's text wraps in the first rect of `draw:text-areas`, not its box (`textAreaInset`).
- Without wrap (measured with LO 26.8, probe deck of shapes/frames, `noWrapOf` in `odp/src/live.ts`):
  - A custom shape with `fo:wrap-option="no-wrap"` breaks only at explicit breaks. A `draw:rect`
    never wraps, whatever `fo:wrap-option` says. A text frame ignores `fo:wrap-option` – it is laid
    out unwrapped only with `draw:auto-grow-width="true"`.
  - The lines form one block as wide as the widest line; each paragraph aligns inside it (a short
    centred line centres on the longest, not on the box). `draw:textarea-horizontal-align`
    left/center/right puts the block there and it runs out of the box on the far side (center:
    both sides).
  - `justify` or unset („Blocksatz“): the block is `max(box, widest line)`. A wider block runs out
    by the shape's own paragraph alignment from its graphic style chain (`style:paragraph-properties
    fo:text-align`: center → both sides, right/end → leftwards, else rightwards), not by its
    paragraphs' alignment.
  - A frame growing in width grows away from the same anchor (left → right, right → left,
    center/justify → both); turned, it grows in its own axes about its centre.
  - A no-wrap shape that grows in height grows in width too and gets lower – not live
    (`no wrap, grows`). A growing frame with fill or outline stays LibreOffice's: the picture under
    typed text has no text, so its box would not grow (`grows in width, filled or outlined`).
  - Open (wrapped text, not built): with anchor left/right a wrapped block is as wide as its widest
    wrapped line and placed by the anchor, its lines aligned in it; the browser aligns them across
    the box (CSS has no shrink-to-widest-wrapped-line).
  - One trailing space hangs like in Chrome. Several trailing spaces in a centred line shift it in
    the browser (`linedText` turns runs into nbsp + space; LO hangs them all) – wrapped text too.
- „Sperren“ = `style:protect="position size"`; only `position` counts as locked (files carry
  `size` on self-sized frames). PPTX export loses the lock.
- Bullets: of `• – — · › » * + > -` every font in `fonts/google` has a glyph; `○ ■ ◆ → ✓ ★` are
  missing in 58–98 % of them and only Inter has all – so a picked shape names Inter on its list
  level (`listBulletFont`), else browser and LibreOffice fall back differently. `setRichText`
  names a line's bullet (`list.char` / `list.number`) unless `bullet.assumed`; one the text's
  lists don't draw is written as a copy of that list style with the level changed.

### Fonts

- Fonts neither side has are mapped by kind to Liberation Sans/Serif/Mono (`officeFontFor`), else
  macOS Impress falls back to serif.
- Impress embeds fonts in **content.xml** (all named, even Asian defaults) and draws them even when
  the replacement table names the family.
- Test font features with a real Impress-made ODP (`EmbedFonts` in settings.xml).

### Gradients and colours

- Impress's PDF export draws every gradient as flat bands (≤ 128); `draw:gradient-step-count`
  changes nothing; `deband.ts` smooths such a PDF's pages when they are drawn.
- WebP: q100 = lossless with napi-rs (3.7 MB) → stay at q90.
- See-through stops: `draw:opacity` with `loext:opacity-stop`, via `draw:opacity-name`; LO runs
  colour and opacity apart (not premultiplied) → the editor paints pixel by pixel.
- Chrome blends see-through layers in the screen's colour space (Display P3 on Macs), LibreOffice
  in sRGB: a 70 % purple over a photo came out ~4–14 levels off. Headless parity (sRGB) can't see
  it; check with `--force-color-profile=display-p3-d65`. So Bearbeiten lays the server's picture of
  a ground of more than one colour over the browser's once settled (`SlideCompositor`
  `settledGround`).
- A slide background is never see-through: opacity on drawing-page properties ignored, alpha PNG
  drawn over white → composite picture.
- Theme refs (`loext:fill-complex-color` etc.) sit next to a fixed hex; LO draws the hex only, refs
  without hex use LO's default theme, `.uno:ChangeTheme` does nothing headless → Slider rewrites
  every hex itself. Open: several themes per template, theme refs in the ODP. Uploaded templates
  bring their theme's ten colours (PowerPoint `clrScheme`, LibreOffice `loext:theme`).
- Snap lines (`SnapLinesDrawing`) are file-wide; per-layout guides live as `slider:guides` on each
  master page.

### Parity on a real deck

Decrypt the deck's blob (`EncryptedBlobStorage` + `.data/data-key`), then from `apps/web`:
`bun --tsconfig-override=tsconfig.app.json scripts/live-parity.ts <deck.odp> <out>`.

## Server Chrome (`apps/api/src/render/`, Phase 2 of `plan-eigenes-format.md`)

- Chrome for Testing **headless shell** at the current stable version (phase0: the version decides
  how text breaks, not the build). Pinned once: `ARG RENDER_CHROME_VERSION` in the Dockerfile
  (own download stage, linux64/linux-arm64 by `TARGETARCH`; libraries from `ldd` in
  `oven/bun:slim` = trixie, `t64` names). Dev: `scripts/render-chrome.sh` reads that ARG and
  installs into `~/.cache/eigen-office/chrome-headless-shell/current` – found without
  `RENDER_CHROME_PATH`. Without either, Playwright's own headless shell runs (Chromium of
  Playwright's release, 156 for 1.64.1; logged). Playwright 1.64.1 (`playwright-core`, same as
  `@playwright/test`) drives 158 fine, on Bun too. Raise the ARG with each stable release.
- **One browser per pool page** (`RENDER_WORKERS`): captures of pages in one browser run one
  after another (4 pages 4× as long), separate browsers side by side. A page replaced (after
  `MAX_JOBS_PER_PAGE`, a timeout, a crash) takes its browser with it; a new one starts in ~0.1 s.
  Lazy: nothing starts before the first job. Every close is bounded and falls back to SIGKILL by a
  marker switch in the command line (`--eigen-render=<uuid>`; Playwright gives no pid; Linux reads
  `/proc`, the slim image has no `ps`). A killed API (SIGKILL) takes its browsers along (pipe).
- Capture is raw CDP `Page.captureScreenshot` `webp` q90 with `Emulation.setDeviceMetricsOverride`
  (scale 3840/width) – Playwright's context `deviceScaleFactor` does **not** reach a raw CDP capture
  (gave 1280 wide). 1280 copy: `clip.scale` 1/3 (~0.05 s). The 3840 WebP encode is ~0.3 s of the
  ~0.37 s; a PNG capture + `@napi-rs/canvas` WebP is not faster. `page.pdf` with `width/height` in
  px gives pages of exactly the slide (1280 px = 960 pt).
- On this Mac under load (5–9) a page sometimes stops drawing after many jobs: the capture never
  answers, a new `requestAnimationFrame` neither. Capture has its own 5 s limit (`CaptureHung`):
  the page is replaced and the slide drawn once more. Not seen on Linux (several hundred jobs).
- **Staged pictures** (`runStaged` in `render/pool.ts`): the 1280 copy is handed over at once, the
  3840 one is captured after it on the same page. Fails that one (hung, crashed, anything – a
  broken capture throws `PageSpoiled`, which replaces the page), it is drawn again **alone on a
  fresh page**, up to `SECOND_STAGE_RETRIES` (2) times, logged; not on `RenderBusy`/
  `RenderUnavailable`. The file's pictures stay lent (`lend` in `eigen-slides.ts`) until every
  3840 settled, else a retry could not load them. Fails it still: with LibreOffice its picture
  stands in (as before); **without, the 1280 picture is stored as the slide's picture**
  (`fullOrSmall`; `imageKey` = `thumbnailKey`) – a slide is never left without one.
- **PDF size** (`render/pdf-shrink.ts`): Chrome prints page by page and embeds a picture once per
  page it is on (a master's 3840 layer + its mask, a background JPEG – byte for byte the same; a
  small opaque picture on two pages it does share). `shareIdenticalStreams` (pdf-lib, after
  `printPdf`) keeps one stream per identical content+dictionary and points every page at it,
  rounds until nothing more merges; any error → the PDF as printed. Measured through the real
  path: demo deck ×30 1,986,859 → 197,947 bytes (LibreOffice 155 KB; time unchanged, ~4.9 s at
  load 4–6 either way, 3.89 s median at load < 4), 13 distinct slides 2,015,947 → 598,009, 5 fidelity slides 583,398 →
  312,037; 5–18 ms; pdf.js rasters byte-identical before/after. What is left is distinct pictures
  (each 3840 layer at full size) – downscaling or JPEG would change what one sees, not done.
- Network: `context.route('**/*')` answers everything – `serve` in-process, `allow`ed URLs fetched
  by Node (redirects followed there, each hop checked; Chrome does **not** follow a fulfilled
  302), the rest refused. `routeWebSocket` closes sockets, `serviceWorkers: 'block'`. Underneath
  Chrome's own stack is dead: `--proxy-server` to an unresolvable host with
  `--proxy-bypass-list=<-loopback>` (else loopback skips the proxy) and `--host-resolver-rules=MAP
  * ~NOTFOUND` – measured alone, without routes: no request reaches a loopback server or the
  internet. `render-request-security.test.ts` tries img, fetch, beacon, WebSocket, preconnect,
  dns-prefetch, iframe, popup, CSS background, worker, WebRTC/STUN and an allowed URL redirecting
  out, and `location.href`: the outside server logs nothing (without the lock each of these
  reaches it; preconnect, dns-prefetch and STUN never show in a TCP/HTTP log either way). Skipped
  where no server Chrome is installed (CI's vitest jobs). A refused top-level navigation leaves
  `chrome-error://` – `prepare` checks `eigenRender` is still there before reusing a page.
- Playwright runs Chrome without its sandbox (no user namespaces in a container); the network lock
  and our own bundle are the boundary.
- Desktop app (P7c): the server Chrome is the app's own Electron (`render/electron.ts`). The app
  passes `RENDER_ELECTRON_PATH` (`process.execPath`, the AppImage on Linux) and from the repo
  `RENDER_ELECTRON_APP` (`serviceEnv`); the service starts that binary with
  `--eigen-render-helper` – `desktop/start.mjs` (package `main`) sends it to `render-helper.mjs`:
  one hidden window, `setActivationPolicy('accessory')` in `will-finish-launching` (earlier
  Electron resets it, once ready the Dock shows it for a moment), a temp `--user-data-dir`, quits
  once its parent is gone (Electron, unlike Chrome, outlives a closed pipe). Driven over
  `--remote-debugging-pipe` – no TCP port. Electron's CDP has no `Target.createBrowserContext`,
  `Target.createTarget` or `Page.printToPDF`: Playwright's `launchPersistentContext` with
  `ignoreDefaultArgs: true` (it refuses the app folder otherwise; Chrome's defaults that matter –
  `--force-color-profile=srgb`, no scrollbars, no background throttling – are `HELPER_ARGS`), the
  helper's window is the one page, PDFs through the preload's `webContents.printToPDF` (inches;
  same Skia PDF as Chrome: fonts embedded, vectors, MediaBox). Slides differ from Chrome 158 by
  < 1 % pixels (antialiasing). The dev clone (`dev-name.mjs`) always runs its
  `Resources/app`, never the folder given: it must import `start.mjs`, else the helper is a second
  Slider on the person's real data (`main.mjs` throws on the switch). `scripts/stage.mjs` builds
  the render bundles (`--production` – from `packages/render` `--define` alone leaves JSX on
  React's dev runtime: `jsxDEV is not a function`). Smoke: `RENDER_ELECTRON_PATH=…
  RENDER_ELECTRON_APP=desktop bun ../../scripts/smoke-render.ts …`.

- Parity check (scratch, not kept): upload the corpus, show each deck with `reducedMotion: 'reduce'`
  (else entrances are caught half-way), hide the slide's `<img>`, screenshot at 3× and compare with
  the stored WebP – a 1-px neighbourhood tolerance separates glyph-edge noise from real misses.
- **What it draws (P2.2, `services/eigen-slides.ts`)**: slide pictures after each step
  (`edits/commit.ts` – a step touching many slides gets LibreOffice's pictures while someone
  waits, the server Chrome's after; rerender, font redraw – `renderSlidePages` with `eigenPages`), imports
  (`eigenImportPages`), exports (deck PDF, slide PDF/PNG, `/edit/send`, `/edit/keep`), the blank
  slide (`eigenBlankPicture`), the Cloud preview of a deck's own file. `slide_versions.renderer`
  `'eigen'`; the chip „Gerendert mit LibreOffice“ shows only for `'libreoffice'`. The bundle
  (`packages/render/dist/standalone.js`, built like the API builds it) and everything it loads
  come from `serveRender` at `RENDER_ORIGIN` – the file's pictures lent by token while the job
  runs, layers and workspace fonts by their signed `/files/…` URL, office fonts from disk. Missing
  layers are drawn by LibreOffice first (`slideLayers`, the same as Prüfen's).
- **An import is ready on its SVG previews, without LibreOffice too (Q1, 2026-12-01)**:
  `import-deck.ts` `later` – an ODP with `eigenPages` opens on `storeSlideRender`'s previews and
  the server Chrome's pictures follow as the `fresh` re-render (viewers reload on `renderedAt`;
  `SwapImage` keeps every Folienleiste box filled across the swap, checked). Measured (no
  LibreOffice, load ~3–5): ready Candy 2.5 → 0.3 s, bauhaus 1.3 → 0.1 s, CompanyConsulting 9.5 →
  1.1 s; the pictures in at about the old ready (2.8 / 1.4 / 9.2 s). LibreOffice's were 0.49 /
  0.18 / 7.1 s. Deck PDF (`/edit/pdf`, demo deck at 30 slides): 0.13–0.14 s median without
  LibreOffice vs 3.9 s with it – that time was LibreOffice's 3840 layer pictures and
  `toLayerBytes`, not `page.pdf`; without LibreOffice the layers are `plainParts`.
- **Falls back to LibreOffice, per slide, never a broken picture**: a picture not in the file or
  not loaded (`eigenRender` rejects), a
  top-level element without its own id, no server Chrome or no LibreOffice for the layers
  (desktop). The rule is `composable`/`picturesInFile` in `packages/shared/src/editing.ts` – the
  same for the server, Prüfen, the show and a reader. A PDF is eigen only
  when every slide is. Stays LibreOffice by design: the layers themselves, the AI's unstored draft
  (`ai-proposals.ts`), frosted backdrops baked into the file, layout/master previews (eigen 1.06 s
  vs 0.34 s for two layouts – LibreOffice draws the per-element layers first – and empty-placeholder
  prompts came out grey), uploaded workspace masters (no deck for their layers), other Cloud files.
- **Groups whose parts have no id** (LibreOffice templates never edited: Yellow Idea, Candy,
  Growing Liberty, Grey Elegant): layers are keyed by `xml:id`, `ensureIds` gives ids only to
  top-level shapes, so every idless part came back as layer `''` – one picture stood in for all
  (and React warned of two children with key `''`). `drawnWhole(group)`: a part LibreOffice draws
  lacks a unique id → `toLayerBytes({compose})` draws the group as one picture under its own id,
  `SlideCompositor`/`StaticSlide` (`composedParts`) take it whole. Groups the browser paints
  entirely still split. Measured against LibreOffice's slide picture (13 slides, Prüfen and
  Bearbeiten): before 0.3–11.7 %, after ≤ 0.67 % except Growing Liberty 9 (1.5 %: two text boxes
  outside the group with a semi-transparent fill come out opaque – not groups).
- **Server Chrome on Linux, measured from the Mac** (gate „Server-Bild Mac ↔ Linux“): an image
  like the Dockerfile's runtime (oven/bun slim, the font packages, `fonts/google`, the Chrome
  libraries, the linux-arm64 headless shell) in colima. As `RENDER_CHROME_PATH` of a scratch API:
  a shell script `exec node relay.mjs "$@"`; the relay holds Playwright's fds 3/4 as `net.Socket`s
  (an `fs` stream on the pipe blocks a thread – the relay never exited, every close took 30 s) and
  pipes them to `docker exec -i <long-lived container> sh -c 'exec chrome-headless-shell "$@" 3<&0
  4>&1 1>&2'`; `docker exec -i` stays after Chrome exits, so the relay leaves a second after it saw
  `Browser.close`. Container with `--init` (else Chrome's processes pile up as zombies) and
  `--network none` (every request is a route on the Mac). Bun itself cannot hold Playwright's
  WebSocket (`connectOverCDP` hangs) – for a quick look at pages, `node` + `connectOverCDP` to a
  shell started with `--remote-debugging-port` under `--network host` (colima forwards the VM's
  localhost; `--remote-debugging-address` is ignored). The old `docker run -i` straight from Bun gave
  EBADF/ESPIPE. Compare only slides with `slide_versions.renderer` `'eigen'` on both sides (rows
  are replaced on a rerender: read them after each phase, by `image_key`). The colima VM has 2 GB –
  see the low-end entry below before reading timings from it.
- **Chrome's low-end device mode: `--disable-low-end-device-mode`** (`MEMORY_ARGS` in
  `render/chrome.ts`, 3da45c81). With ≤ 2 GB of memory (the colima VM: MemTotal 2006684 kB; any
  small server too) Chrome counts itself a low-end device, and a page with two different
  full-size pictures (zeitung: a 1920 photo behind a 3840×2160 LibreOffice layer, plus a second
  layer) took 12–15 s per 3840 capture instead of 0.3 s; the 1280 capture stayed ~45 ms. That
  passed the 5 s capture limit after the thumbnail had been handed over, so the full-size picture
  was dropped silently and LibreOffice's stood in (zeitung 1–9, Neue Präsentation 3/1 on Linux;
  one 30 s job timeout too). Repro without the app: `p2/smooth/cap2.mjs` (two 3840 PNGs + a JPG,
  DSF 3, `Page.captureScreenshot` webp) – default and `--enable-low-end-device-mode` 12–15 s,
  `--disable-low-end-device-mode` 0.3 s, one picture alone 0.3–0.4 s, the Mac 0.34 s either way.
  `--disable-gpu`, `--enable-gpu-rasterization`, `CDPScreenshotNewSurface` off: no help; SwiftShader
  GPU raster 0.5 s but other pixels. On the Mac the flag changes no pixel. Since 7291eecb every
  fallback is logged with its reason (a lost 3840 picture with the error and what stands in,
  slides left to LibreOffice with why); still open: a capture that hangs after the thumbnail is not
  drawn again, so without LibreOffice that slide has no 3840 picture.
- **Glyph advances on Linux: `--font-render-hinting=none`** (`FONT_ARGS` in `render/chrome.ts`).
  The headless shell hints fully by default on Linux – advances rounded to whole pixels, text ran
  apart within lines (19 of 41 slides over 0.5 %, up to 5.7 %) and 2 of 299 paragraphs broke
  elsewhere. Unhinted: 6 of 40 over 0.5 %, max 1.06 %, wraps 299/299; on the Mac the flag changes
  no pixel. Headless takes hinting from this flag only: a FONTCONFIG_FILE (hintnone, rgba none,
  embeddedbitmap false) changed nothing, so none is shipped (it would also change LibreOffice's
  layers). No effect either: `--text-contrast`, `--text-gamma`, `FREETYPE_PROPERTIES`;
  `--enable-font-subpixel-positioning` does not exist in 158, `--disable-font-subpixel-positioning`
  is worse. All slide text comes from web fonts on both sides (`CSS.getPlatformFontsForNode`), so
  the font files are the same. What is left are glyph edges: CoreText's default smoothing puts ~10 %
  more ink on the Mac; with `-webkit-font-smoothing: antialiased` on the Mac page Linux matches to
  ≤ 0.19 % (the property acts on macOS only).
- **Slide text smoothing: `antialiased` everywhere** (e9063793). In real Chrome 158
  (`channel: 'chrome'`) slide text in Prüfen, Vorführen and Bearbeiten computes `antialiased`,
  inherited from the app's `body` (`styles/index.css`); forced to `auto` the same slide differs by
  0.41 % (channel > 64) – the property acts. The render bundle has no such `body`, so
  `liveLayerStyle` (`packages/render/src/css.ts`, shared by StaticSlide, SlideCompositor,
  EditLayer, LayerStage) sets it: one rule for app and server, app pixels unchanged (Prüfen
  before/after 0 %). Gates after it: server vs app compositor 0 of 284 over 0.5 %, max 0.26 %
  (before 11 of 268, 1.115 %); Mac vs Linux 0 of 58, max 0.29 %. The `body` sets no
  `font-feature-settings` (Inter's `'cv11', 'ss01'` went with the UI font): any it set would reach
  the app's slides but not the server's.
- **Chrome PDF page sizes**: `page.pdf` rounds a page's size up in steps of its own (widths in
  0.96 pt, heights irregular: 595 px → 446.88 pt) and still lays out at the size asked – a white
  strip of 0.3–0.6 px showed at the right and bottom. `printedSize` prints one empty page per size
  once, reads its `/MediaBox`, and the slides are laid out at that size (`render-request-security`
  checks one page per slide and a red corner).
- Costs (Mac, load 4–5): 1280 picture ~0.10–0.13 s, 3840 ~0.27–0.29 s; step commit on a 30-slide
  deck 0.17–0.19 s (LibreOffice 0.88–0.9 s); 30-slide PDF 3.8 s (LibreOffice 1.96 s; re-measured
  2026-12-01 at load < 4: median 3.89 s, P2.2's code the same way 3.94 s – of it ~0.77 s server side
  before printing (`slidePartsAt` per slide), ~0.1 s drawing, ~2.95 s Chrome's own `page.pdf`,
  ~25 ms pdf-shrink; at load 4–6 ~4.9 s) and ~13×
  bigger (1.99 MB vs 155 KB – layer pictures embedded as raster, not checked further); importing the demo deck
  3.2 s vs 2.0 s (layers drawn first).
- **Stand-ins** (`services/browser-slides.ts`, P3k; since P7b the only way): every deck is
  editable when the server Chrome is there. Every slide is made of `plainParts`: 1×1 PNGs
  (transparent `background`, `masterGround` its colour, urls `null` for what has `paint`) and a
  **stand-in** for each composed part without `paint` (`unpaintedParts` = `composedParts` without
  paint, own and master): a PNG at the element's upright box (turned inside it), its fill as far
  as solid or gradient (`gradientPixels`, Impress's geometry), else see-through grey, its border,
  diagonal stripes dark and light over all – keyed `stand-<sha of size, turn, fills, stroke>` per
  revision. Where its picture fill is why the browser leaves a part (`standInFills`: one picture
  of the file in PNG/JPEG/GIF/WebP – the editor's „Ausschnitt“, `fillAspect` –, filled, fitted or
  stretched, on a box or an ellipse, no effects, not mirrored, plain border) the stand-in is that
  picture as Impress lays it (`coverCrop`/fit/stretch, cut to the ellipse), not striped – read
  through `plainParts`' `picture`; one that does not read stands in striped. A master background
  without `masterFills` is a slide-size stand-in in `masterGround` (`masterColor` or grey,
  striped). Text of a part without `live` is not drawn there. Taken apart („Ebenen“) a group is
  one layer without picture (its unpainted parts show nothing there), the ground its colour or the
  server Chrome's picture of the slide without elements (`eigenGround`). A step is refused where
  it gives a slide a part without `paint` and without such a fill whose id had none before
  (`refuseNewStandIns` in `commitStep` and the AI's draft, 409 `NOT_DRAWN_YET`) – kept by E9.
  Nothing the editor offers is refused (soft edge, glow, effects on a growing box, dashes,
  mirrored text, layered/tiled/fitted picture fills, the AI's tilt with effects are
  browser-drawn). The refusal hangs on `paint` alone: what is left is what `paint.ts`,
  `table.ts`, `lines.ts`, `connectors.ts`, `fontwork.ts` refuse (census P7c: the corpus 100 %
  browser) – frosted glass without its baked picture, a hatch fading out and Fontwork (a soft
  edge, mirrored and turned); a table only without a frame `drawnFrameOf` reads (R6). Tables and
  Fontwork as such are drawn (Fontwork since 117e2df8), transparency gradients too (7071ee16). A deck brought along with
  such parts keeps its stand-ins and stays editable. Import pictures, re-renders and font
  redraws go through `eigenPages`; a slide Chrome draws nothing of by its rule is marked `svg`.
  Chrome failing on every slide (`eigenImportPages` throws) leaves them `null`: the backfill
  tries again on the next start, the run counted (`endImportAttempt` `counts`), `svg` after
  `MAX_IMPORT_ATTEMPTS` (`ImportCrashLoop` → `markTried`). `composable` has no part cap (`MAX_COMPOSED_PARTS` gone): Prüfen, the show and the
  server compose every slide whose parts have ids.
- **Everything else through the server Chrome (P7a, P7b)**:
  - Writer import: `.txt` read natively (UTF-8 `fatal`, `textOdt` in `packages/odt/blank.ts`:
    a paragraph per line, tabs/space runs as `text:tab`/`text:s`); `.rtf` refused like any
    non-text file (a Microsoft format).
  - Cloud previews (`cloud/pictures.ts` `toPdf`): `.odt` by Writer's print (W1), `.odp` by the
    slide renderer (`eigenFilePdf`: the file prepared like an upload, its stand-ins under a
    scratch deck `scratch-<uuid>` deleted after, `withScratchTarget`), `.ods` as its tables
    (`plain-pages.ts` `sheetTables` → `tableOdt` → Writer's print; values as shown, no formula;
    capped 1000 rows × 30 columns) – else its `Thumbnails/thumbnail.png`; `.txt/.md/.csv` the
    same way (`plainOdt`). PDF unchanged, Microsoft formats none. Uploading such a file as a deck
    uses `documentPdfOf` (`PdfMaker` `'eigen'`).
  - Workspace masters: `drawLayouts` → `eigenFilePictures` of the layout deck (scratch deck),
    Slider's SVG preview only when Chrome cannot draw every layout.
  - Frosted glass (`edits/backdrops.ts`): the blanked copy's slide drawn by the server Chrome
    (`eigenSlidePicture`, JPEG, keyed by the copy's bytes, `\neigen` in its id); not baked when
    that slide has a stand-in (its stripes would be blurred in).
  - An element alone (`elementAlone` → `eigenElementAlone`, the AI's `tilt_element` and the
    editor's tilt): Chrome draws no see-through picture, so the element is drawn alone twice
    (model trimmed to it, own ground white and black, no master) and matted: alpha = 1 − (white −
    black), colour = black / alpha, alpha within 6/255 of 0 or 1 snapped (q90 WebP noise). Only a
    part with `paint`.
  - `scripts/smoke-render.ts` (in `smoke-image.sh`) draws the demo deck and prints a document
    with the server Chrome.

## Masters per element (P3c, `OdpDocument.readSlides`, `toLayerBytes`)

- Each slide carries what its master shows on it as `masterElements` (bottom first, under its
  own) and the master's background as `masterFills` (fill layers; `null` when the browser cannot
  draw it – same rule as `groundDrawn`, `fillsDrawnHere`; `[]` when the page hides it or there is
  none). Ids `m<sha256(master name)[0:8]>-<n>` (group parts `.k`), stable across slides of one
  master, set as `xml:id` only on the clones, never in the file. Read with `masterStyleIndex`
  (styles.xml's automatic styles first – a master's `Mgr1` is not content.xml's `gr1`).
- Placeholders as before: the master's title/outline/… prompts never show. Header, footer, date
  and page number follow the page's `display-*`; their text filled per slide (footer/header
  declarations, page number = index + 1, a fixed date). A date of the day stays a field and
  LibreOffice's (no `paint`, no `live`). Frames left empty are skipped; `background-objects-
  visible=false` shows none. A leaf without `paint` has `live` dropped: LibreOffice's picture
  carries its text (`untyped`).
- `slideParts(slide)` = `[...masterElements, ...elements]` – every check that a slide is whole
  (`composable`, `picturesInFile`, `drawnParts`, `partsIdentified`, `browserDrawsWhole`,
  `eigenDraws`) runs over it.
- Layers (`toLayerBytes` compose): the slide page restyled to hide its master's shapes
  (`background` = the ground alone, fingerprint marker `ground alone 1`), the master's background
  page, then two pages (white, black) per master part LibreOffice draws – the part alone on a
  temporary `style:master-page` `<prefix>Part[n]` holding only its placed copy (styles stay
  styles.xml's), page style `solidOverMaster` – then the elements' pairs. Returns `masterParts`
  (the measuring scripts only). Fingerprint of a master part: its placed copy + the slide's
  date-time declaration. The product's composed layers are `plainParts`' (api
  `browser-slides.ts`): `SlideLayers.masterLayers` (same items as `layers`) always, `background`
  see-through; LibreOffice's master as one picture (`masterShapes`) is gone.
- Drawn the same in Bearbeiten (`SlideCompositor` `Composed`: master parts first, `ElementView`
  or the picture as `MasterLayer`), Prüfen and the show (`ReaderSlide`), the server Chrome
  (`StaticSlide`/`standalone`, `MasterGround`) and Ebenen (`LayerStage` base plane). The show's
  morph and entrances (P3i) take the composed slide's own pieces: `SlideCompositor` `part`
  (`'ground'` – background and master parts – or one element alone, the size of the slide) for
  `MorphStage`, `entrance` (each element in a slide-sized wrapper, `entranceFrames`) on the shown
  slide itself. A slide not composed (yet): morph → crossfade, entrances → shown at once.
- A hatch drawn alone by LibreOffice is in another phase than on the full slide (Vivid 1.5–3.1 %
  per part, not gated per element: LibreOffice's own); the slide stays ≤ 0.15 %.
- Census: rows with `shown: true` are what slides show of their masters (`masterShapesOn`); the
  script prints them under „Master auf den Folien“. A date of the day is drawn (R11, `formatWhen`:
  Impress knows only its fixed data styles, any other – and its „standard“ – is the short date).
- Measuring a master's parts per element on the full slide mixes in what lies over them (Growing
  Liberty 9's master picture 4.8 % under opaque placeholders, alone 0.07 %): empty the slides
  (keep only `presentation:notes`) and run `live-parity --compose` on that copy.
- An ellipse arc whose start and end angle meet (`-270`/`90`, `0`/`360`) sweeps nothing in
  LibreOffice: no arc, a pie's radius, a cut's dot (`outline-path.ts`, checked against 26.8).

## Connectors (P3h, `shared/connector-route.ts`, `connector-element.ts`, `odp/connectors.ts`)

- LibreOffice lays a glued connector anew on loading (`SdrEdgeObj::ImpCalcEdgeTrack`); the file's
  `svg:d` and `svg:x1..y2` are often stale (DNA's master). So: glued → always routed by our port,
  `svg:d` used only when glued to nothing. Curve without `svg:d` → OOXML's curve method, with one
  → `likelyOoxmlCurve` decides (LibreOffice's own flag is not in the file).
- Oracle: LibreOffice's SVG export only (`--convert-to 'svg:impress_svg_Export'`, own
  `-env:UserInstallation`), path of `class="com.sun.star.drawing.ConnectorShape"`. The export
  shortens the path at arrow heads – compare a copy without markers. The PDF and the model disagree.
- Measured, not guessed: a shape's snap rect right/bottom = left/top + width/height in 1/100 mm
  (`Math.round(cm*1000)`), `draw:path`/`polygon`/`polyline` + 1. Bound rect = snap ± ceil(half
  line); a custom shape `draw:type="ellipse"` + 1 more at right/bottom (left/top when mirrored),
  frames/rects/`draw:ellipse` not. Vertex glue points 0–3 from the snap rect, centre truncated.
  `draw:glue-point` without `draw:align`: its length in mm100 is 1/10000 of the size off the centre
  (`share = 0.5 + cm/10`), a percent reads as the centre; with `draw:align` refused. Default spacing
  500. Group parts hold absolute coordinates – connectors in groups route like any.
- Editing: glued → `movable: false`, `setBox` refused; a moved shape (or group) → `relayConnectors`
  writes x1..y2, d, viewBox (`0 0 w+1 h(+1)` like LibreOffice) for every connector glued under it;
  the editor reroutes at once with `relaidConnector` (`EditingProvider.show`). Glued to nothing →
  moves whole (`geometry.shift` moves `svg:d`). Not done: following while dragging.
- Master copies: `markCopy` maps a structuredClone's nodes to the master's, so a connector on a
  master copy finds its page (`pageHolding`).
- Parity: route point-for-point equal, but LibreOffice's thin horizontal lines sit ≈ 1 px lower
  (same for its rects) – a short horizontal connector's crop is a few px high, so it fails 2 %.

## ODF drawing elements – schema sweep (R2, 2026-12-01)

ODF 1.3/1.4 `shape-instance` (draw:rect line polyline polygon regular-polygon path circle ellipse
g page-thumbnail frame measure caption connector control custom-shape, dr3d:scene) plus `draw:a`
around any of them, against what `packages/odp` reads and `packages/render` draws. Corpus
(templates, LibreOffice's, fixtures, decks): none of measure, caption, regular-polygon, control,
`draw:a` on a slide; `draw:page-thumbnail` only on notes pages; `svg:title`/`svg:desc` in 3 decks.
Probe deck and LibreOffice's SVG of it: job tmp `r2/probe/`.

Gaps found (before R2):
- `draw:a` around a shape: not in `SHAPE_TAGS` – the shape was no element at all (not drawn,
  not editable); structural ops `splice(indexOf)` would hit the wrong sibling.
- `draw:regular-polygon`: no paint. LibreOffice does not import it at all (no case in
  `shapeimport.cxx`, draws nothing) – ODF 1.3 §10.3.4 is the only oracle.
- `draw:caption`, `draw:measure`: no paint (LibreOffice's pictures only).
- `draw:path` with `A` (arcs): `pathBounds`/`flattenPath` gave up; `draw:polyline` with a view
  box of no height (a rule): refused.
- `draw:frame` with `draw:glue-point` beside its text box: not live, no paint.
- `svg:title`/`svg:desc`: read nowhere as alt text (credits/tilt marks use `svg:desc`).
- `draw:page-thumbnail`: no element (notes pages only, which are not drawn as slides).
- `draw:control`: needs `office:forms` + a form control model – not drawn (LibreOffice draws
  nothing for it either without the form), left in the file.
- `draw:g` has no own transform/clip in the schema; `dr3d:scene` stays LibreOffice's.
- loext in the corpus: `loext:decorative`, `complex-color`, `transformation`, `color-lum-*`,
  `paragraph-composer`, `tab-stop-distance`, `font-optical-sizing`, `hyphenation-no-caps`,
  `loext:section*` – none of them changes a drawn shape (themes/colours are read elsewhere).
- presentation:class handled for placeholders: title outline subtitle text graphic object chart
  table orgchart page notes handout header footer date-time page-number – nothing missing.

Built (R2):
- `draw:a`: `shapeChildren` (document.ts) yields the shape inside a hyperlink wherever a page's or
  group's shapes are walked; structural ops move/delete the *slot* (`slotIn`: the `draw:a` or the
  shape). `EditableElement.link` (`links.ts`): `draw:a` href or a `dom:click`
  `presentation:event-listener` (next/previous/first/last page, show → `#name`/`#page2`); only
  http(s)/mailto URLs. Master copies find their original's link via `originalOf` (connectors.ts).
  Clickable in the show: `ShowLinkLayer` over the slide (slide + master elements), a click on one
  does not step on. Authored XML (`insertSlide` from outside) loses `office:event-listeners`.
- `EditableElement.alt`: `svg:title` – `svg:desc` (tilt mark skipped); `ElementView` reads it out
  in a visually hidden span.
- `draw:regular-polygon` (outline-path.ts, ODF §10.3.4: first corner top centre, clockwise,
  `draw:concave` + `draw:sharpness` a star) – browser only, LibreOffice draws nothing.
- `draw:caption` (caption.ts): LibreOffice's `CalcEscPos`/`ImpCalcTail1..3` (caption point from
  the box's top left; type 1 swaps the sides it tries), box + open tail as one path, always through
  `MarkedPath` (`markers: {}`) so the tail is never filled. Checked against LO's SVG (≤ 1 %).
- `A` in path data: `arcCubics` (shared/svg-arc.ts) for `pathBounds` and `flattenPath`; marker
  paths with arcs allowed. A view box of width or height 0 (a rule) is drawn.
- Frames with `draw:glue-point`/contours/event listeners beside the text box: live and painted
  (`NOT_DRAWN_CHILDREN`, not-drawn.ts).

Stays (why):
- `draw:extrusion` on custom shapes (`draw:enhanced-geometry` 3D attributes): not read anywhere,
  drawn flat without a word. Planned with three.js after P7 (plan „3D mit three.js“).
- `draw:page-thumbnail`: notes pages only, not drawn as slides.
- `draw:control` (form controls): not drawn, left in the file. None among the census's 4386
  elements (templates, fixtures, decks); a look needs `office:forms` read (control kind, label,
  value) and VCL's native look copied – out of proportion while none is seen (R4, 2026-12-01).
- `draw:g` own transform/clip, `dr3d:scene`: not in the schema / R3's.

Drawn by the browser since R4 (2026-12-01), probed with LibreOffice 26.8 (job tmp `r4/`):
- `draw:measure` (`measure.ts` odp, `layMeasure` shared, `MeasureView`): Impress's
  `SdrMeasurePrimitive2D` – main line `line-distance` off the points, help lines from
  `start − guide-distance` to `line + overhang`, the label's ink (canvas `actualBoundingBox*`)
  placing it, turned with the line and kept upright; value recomputed from the points (`draw:unit`,
  `decimal-places`, trailing zeros cut, unit only with `show-unit`; left out: an English Impress's
  inch, `"`). R5 (probed, job tmp `r5/fw/`): Impress leaves a `draw:transform` out (lays it by
  its points, turned and moved alike) and lays `draw:parallel="false"` as parallel in every
  direction; a hard shadow is the whole measure (lines, ends, label) moved in the shadow's colour.
  The label is turned upright past 45° of the line's angle rounded to hundredths of a degree
  (a 45° line keeps it). Refused: a soft shadow (Impress blurs a box behind the label). Gotcha: a
  graphic style's `style:text-properties` (colour, size) do not reach the label live – give the
  paragraph a text style.
- Fontwork (custom shape with `draw:text-path`, `fontwork.ts`, `FontworkView`): not typable;
  laid as `EnhancedCustomShapeFontWork` – odd number of paths: one text area each, letters
  turned along it; even: pairs, letters stretched between upper and lower; lines shared out over
  the areas; `text-path-scale="shape"` keeps the font size (shrunk till the widest line fits),
  else a line is the box's height / lines. Each letter is one SVG `<text>` mapped by its ink
  box's corners – no warping inside a letter. Probe slide 8.0 % → 4.5 %.
  Gotcha: the letters' fill and line are NOT the shape's look. Impress makes them an
  `SdrPathObj` via `SetMergedItemSet`, which keeps only hard (automatic-style) items over the
  default style – common styles are skipped (`StyleIndex.apartLayers`; a shape on a blue common
  style draws green `standard` letters). The font still comes from the whole chain.
  R5 (probed, job tmp `r5/fw/`): mirrored, Impress mirrors letters and paths whole around the
  box's middle lines (laid unmirrored, then flipped); a shadow is the letters moved along the
  slide's axes in its colour (soft: blurred); a glow the letters grown by half its radius and
  blurred. A gradient, a stretched picture and a transparency gradient lie over the letters'
  bounds, not the box's (a vertical one on a flat line of text spans the letters only), not
  mirrored with them; a hatch's lines inside the letters; `draw:opacity` the area flat (it wins
  over `opacity-name`); dashes along each letter's outline. Done with an SVG `clipPath` of the
  glyph `<text>`s over a `foreignObject` (a clip path holds no `<g>`: each text mirrored on its
  own). Refused: a soft edge or frosted glass, mirrored once and turned, turned with a gradient,
  picture, hatch or fade, tiled pictures, a fill whose layer the common styles change. Each
  letter stays straight where Impress bends it: 10–20 % per element however it is painted, so
  Fontwork is not on the `--sample` deck (its gate).
- Probe quirks seen, not R2's: a rect without `draw:textarea-vertical-align` lays its text centred
  live, LibreOffice at the top (ODF default); a frame without `draw:style-name` gets LibreOffice's
  default style look (filled), live none.

## Embedded objects – charts, replacements, formulas (R3, E6, 2026-12-01)

`draw:object`/`draw:object-ole` in a frame and `dr3d:scene` get `paint.outline: 'object'` with
`paint.object` (`shared/embedded-object.ts`), decided in `odp/src/objects/embedded.ts`:
1. a chart (`chart:chart` in `<Object>/content.xml`) → `readChart` (`objects/chart.ts`, its own
   `table:table`, chart styles; bar/column incl. horizontal, stacked, percent; line; area;
   pie/ring; scatter; axes, grids, legend, titles, data labels, markers) → `ChartView` (SVG in the
   chart's own pt, stretched over the frame; the file's `chart:coordinate-region` when given,
   LibreOffice's auto scale: step 1/2/5×10ⁿ, ≤ 10 intervals, top one step above the max);
2. the file's picture: a `draw:image` beside it in the frame, else `ObjectReplacements/<Object>`
   – told by its **bytes** (`replacementFormat`, read once at open with `archive.readHead`, 64
   bytes, ≤ 500); PNG/JPEG/GIF/WebP/SVG are drawn, served by the picture route
   (`isFilePicture` takes `ObjectReplacements/`, `drawnPicture` sniffs SVG there);
3. a formula (`math:math`) → whitelisted MathML tree (`objects/math.ts`), drawn by the browser;
4. else a neutral placeholder („Diagramm“, „Formel“, „Eingebettetes Objekt“, „3D-Szene“), one
   `warn` line per file read (`describeFile`).
- SVM/EMF/WMF replacements are not converted (no interpreter) → placeholder. Real files: think-cell
  `draw:object-ole` frames carry ~1.9 MB EMFs (on an invisible layer, 0.001 in big).
- Radar/bubble/stock/gantt charts → their replacement or the placeholder. `dr3d:scene` → placeholder
  (not movable: its own 3D transform). Fontwork is a custom shape, not an object.
- Object frames are kind `other` but movable/resizable; the object parts stay in the file
  untouched (nothing written back from them).
- Freshes slides 6/7: the golden `~/.slider-golden/libreoffice/Freshes/0{6,7}.webp` (OLE off) show
  no chart, the browser now draws it – that difference is intended. LibreOffice with OLE draws
  them as `ChartView` does (bands, ticks, white 30 % grid, cubic spline + diamonds).

## Slide renderer (`packages/render`, `@slider/render`)

- What draws a slide from the model and LibreOffice's layer pictures, React only: `css.ts`,
  `fonts.ts`, `workspace-fonts.ts` (`workspaceCssFamily`, `loadWorkspaceFonts` – the React hook
  `useWorkspaceFontFaces` stays in `apps/web/src/lib/workspace-fonts.ts`), `grow.ts`,
  `gradient.ts`, `picture-aspect.ts`, `text.ts`, `tilt-math.ts`, `render.tsx` (live text),
  `ElementView.tsx` (+ `LineView`, `PictureView`), `RasterItem.tsx`, `SlideGround.tsx`,
  `office-fonts.css` (`@slider/render/office-fonts.css`). Shape paths stay in
  `@slider/shared` (`shape-path.ts`), used from there.
- Rule: nothing of the app inside – no `@/…`, no viewer barrel, no React Query, no editing
  context; data comes in as props. Writer and the viewer import fonts/CSS helpers from
  `@slider/render` (never `@/features/viewer` for them).
- `StaticSlide` draws one settled slide like `SlideCompositor` with nothing edited (ground,
  master shapes, elements bottom first: `paint` by the browser, the rest picture + live text).
  `standalone.tsx` (`@slider/render/standalone`, `bun run build:standalone` in the package):
  `renderSlide(node, {elements, layers, pageSize, backgroundFills?, pictureUrl, officeFonts?,
  workspaceFonts?})` resolves `{failed, unmount}` once fonts are in and every picture – `<img>`
  and CSS background, and what their load re-renders – is decoded and painted; also set as
  `window.renderSlide` for `page.evaluate` (`pictureUrl` then as a map `src` → URL, functions do
  not cross). Against `SlideCompositor` over the corpus (P2.2): ≤ 0.29 % per slide with a 1-px edge
  tolerance, strict up to 1.1 % (the headless shell draws glyph edges a touch heavier). `failed` non-empty: the slide is
  not whole – take the slide picture instead. The bundle holds React, `@slider/shared` (with zod
  and dagre through its barrel, ~1 MB minified) and the package, no `apps/web` module (checked
  with `--metafile`).
- Text without wrap (`live.noWrap`): the paragraphs sit in a `[data-live-nowrap]` wrapper of
  `width: max-content` (`min-width: 100%` for a „Blocksatz“ block), placed by `align-self` in the
  box's flex column – `center` runs out on both sides, `flex-end` to the left. Lines keep `pre-wrap`
  so a trailing space hangs; a line's own `text-align` would only start-align the overflow. The
  inline editor sits inside the same wrapper. live-parity `--compose` measures such an element over
  its box joined with the wrapper's rect.
- Shapes of their own geometry (`paint.outline` `'path'`, `packages/odp/src/outline-path.ts`):
  `draw:path`, `draw:polygon`, `draw:polyline`, an ellipse's arc/pie/cut – and a whole ellipse
  without text – drawn by `OutlineView` from `look` (no `live`: they hold no text; one holding
  text stays LibreOffice's, „Form nicht live“). LibreOffice, measured with `live-parity --sample`
  (slide „drawn“):
  - A path is scaled by its `svg:viewBox`'s **size**, but the corner of its own bounds (of the
    curves, not their control points – `pathBounds`) lies on the box's corner, not the view box's
    origin. Files LibreOffice wrote have both equal; an open curve off by it measured 16–25 %.
  - Filled only when every subpath is closed (`allClosed`), even-odd (a hole stays open).
  - Arcs: angles against the clock from three o'clock, on the ellipse (parametric); arc unfilled,
    section to the centre, cut by a chord.
  - Corners: its pictures (PDF) mitre down to about 29° and bevel sharper ones – SVG's
    `stroke-miterlimit` 4, not LibreOffice's own 15° (comb of 22–40° tips: 22°, 26° bevelled).
    Default join round; `svg:stroke-linecap` round/square as SVG's.
  - Dashes (`strokeDashes`, LibreOffice's XDash): `dots1` × `dots1-length`, `dots2` ×
    `dots2-length`, each followed by `distance`; in % of the line's width when any length is,
    a length 0 = the width; absolute ones at least 0.2695 mm. On lines and straight sides they
    match (0.000 %); **along a curve they drift** from the browser's (a dashed ellipse 3.96 %, in
    phase only at its start) – refused „Strichmuster auf Kurve“. On a box or preset only the
    editor's dashes (LibreOffice lays those per side).
  - The area gate (Δ > 64) hardly sees corners and ends: negative control (butt ends, round
    corners) round cap 1.88 %, star 0.03 → 0.20 %, comb 0.41 → 0.65 % – only dashes turned it red
    (4.6–16 %). Look at zoomed crops.
  - A path's gradient is cut by a CSS mask (the path as an SVG data URL, `pathMask`), not
    `clip-path: url(#id)`: parts of a group may have no id, and an element or a slide may be a
    React root of its own (`useId` repeats; `live-parity` renders each element alone).
- Custom shapes (`draw:custom-shape` with `draw:enhanced-geometry`, `packages/odp/src/
  enhanced-geometry.ts`): their own geometry worked out as LibreOffice's `EnhancedCustomShape2d`
  does, into `paint.path` – several subpaths with their own `F` (no area) / `S` (no line) as
  `path.parts`, `d` then the filled ones (a gradient's mask). Refusals land in the census as
  „Umriss: <type> – <why>“. LibreOffice, read from its sources and measured (`--sample` „custom“):
  - `drawooo:enhanced-path` wins over `draw:enhanced-path` (`G` only there). The box in 1/100 mm
    is `logwidth`/`logheight`; scale = box / `svg:viewBox` size per subpath (`sub-view-size`),
    but equations are cached at the first subpath's. A stretch point with ratio > 1 divides the
    scale by it. `left`/`top` in a path are 0, `right`/`bottom` the view size.
  - Points are truncated to integers (`GetPoint`) – except `Q`, the `T`/`U` centre and `X`/`Y`,
    which keep doubles. A non-finite equation is 0; a missing modifier we refuse (LibreOffice: 0).
  - Not all closed and stroked: a filled closed copy plus the stroked open one; fill parts go to
    the back only for `mso-spt100`. Preset types with `U` (ellipse, ring, smiley, …) draw a whole
    ellipse whatever the angles; `mso-*` types take 16.16 fixed-point angles.
  - Mirroring is baked into the path (`x → W − x`), `element.flip` is not applied to it again.
    Mirrored **and** turned: LibreOffice turns a shape mirrored upside down the other way
    (31 % against the browser) – refused „gespiegelt und gedreht“. Shading (`H`–`K`) refused.
- Automatic text colour (`style:use-window-font-color`, or no `fo:color`) in a layer drawn alone:
  LibreOffice picks it by what lies below (`Color::IsDark` of the shape's fill, else the page's
  background), so on the black matting page it turned white and stayed white (Yellow Idea 8).
  `toLayerBytes` settles it first (`settleAutoColor` in `live-write.ts`) against the slide's own
  or its master's background colour (`textGround`) – on each paragraph too: LibreOffice ignores
  a colour set only in the shape's graphic style for a paragraph without one of its own (probe:
  `fo:color="#ff0000"` there still drew white on black; on the paragraph it held). Live text
  takes it the same over its shape's own solid area (`TextContext.auto`: white over a dark one);
  over no area against `textGround` too (`describe(…, ground)` → `explainLive`), a master's
  shapes – live and its parts drawn by LO (`toLayerBytes`, `masterLeaves`) – against the
  **master's** background even on a slide with one of its own (`masterTextGround`; probed: dark
  master text stays white on a light slide). A gradient counts as its start and end colour halved
  (`groundColor`, LO's `GetDraftFillColor`; white→black dark, white→#a0a0a0 light); a hatch or
  picture: `null` (light). Probe deck `p3i/probe4/autocolor.odp`, all 6 slides like LO.
- An outline path in a box under a pixel high or wide (a rule, `svg:height` 0.001 cm): Chrome
  paints nothing in an `<svg>` viewport that small – `Outline` keeps it at least 1 px.
- Wrapped text in a box anchored left, centred or right (`live.anchored`, not „Blocksatz“):
  LibreOffice gives the outliner no least paper width, so the text is one block as wide as its
  longest wrapped line, put by the anchor – custom shapes **and** text frames. CSS has no such
  width (`fit-content` stays the whole width once a line wraps): `fitAnchored` (render) measures
  the characters' rects with the element's own turn put aside, sets the block's width before
  paint and again on resize/typing; live-parity runs it in its page by its source (static markup
  has no layout effects). Shrunk text keeps the whole width. `--sample` „anchored“: 2.42 → 0.27 %.
  - Tiny parts of icons (a few px) fail the 2 % per element on anti-aliasing alone (browser ink
    4–5 % heavier, ±0.5 px), slides far under 1.5 %.
  - „Ebenen“: with LibreOffice by their own picture (every element gets one); without it (no
    picture) `LayerStage` draws a line or drawn shape without text from its look, also as a
    group's part (`drawnBare`). Its base plane draws the master's parts as `StaticSlide` does
    (`masterLayers`).
  - Checked through the server Chrome's bundle too (`bun build` of `standalone.tsx` as
    `render/bundle.ts` does, `window.renderSlide`): Growing Liberty 6 and 9, icons and gradient
    leaves as LibreOffice draws them.
- Shadows (P3e, `shadowPlace` in `ElementView.tsx`, `shadowRefused` in `paint.ts`): LibreOffice
  casts a shape's shadow as its **silhouette** (area and line) in the shadow's colour and opacity,
  opaque however see-through the shape is – so not CSS `drop-shadow` (that takes the shape's alpha:
  a 50 % fill cast a 50 % shadow, 2.9 % off). Offset along the slide's axes, not turned with the
  shape (turned back inside the turned box); `loext:shadow-blur` = CSS `blur(blur / 2)` (a
  deviation of half of it), measured 0.0–0.9 % on the „effects“ slide (12 cases up to 1 cm blur).
  Still LibreOffice's: a filled or lined box growing with its text or an empty placeholder (the
  live editor draws it, its letters in the same box) and a turned gradient. A box with neither
  area nor line: its letters cast it (`letterShadow`, CSS `text-shadow`). Master shadows 366 → 8.
- Line ends (P3e, `markers.ts`, `paintMarkersOf` in `paint.ts`): any `draw:marker` on a line,
  polyline or path is `paint.markers` (`d`, width pt, `center`) – Slider's own „Arrow“ at
  `arrowHeadWidth` stays `line.heads`. Planted as `createAreaGeometryForLineStartEnd`: the
  marker's **tight** bounds (not its view box) scaled to the width, the middle of their top on
  the end (`center`: their middle), turned along the line from the point a marker's length in
  (`atan2 + 90°`); the line cut back by that length (half when centred) **less width / 15**
  (overlap). Filled with the line colour, even-odd, open subpaths only. A marker a style names
  but the file never defines (Candy, Yellow Idea: „Circle“) is LibreOffice's built-in one
  (`palette/standard.soe`, `STANDARD_MARKERS`). A path with markers is laid out in points over
  its box (`MarkedPath`, curves flattened at 96 steps) – needs `pageWidthPt`, else drawn without
  them. Measured 0.000–1.379 % on the „markers“ slide (11 cases).
- Found on the way (path route, not markers): a cubic or quadratic curve with a big bulge lies
  ~2 % lower at its top than LibreOffice's (ends equal) – with or without markers (1.9 % / 3.0 %
  for `M0 4000C1000 0 6000 0 7000 3000` / `M0 2000Q3000 -2000 6000 2000` in a 7 × 4 cm box). Gentle
  curves match. Not chased.
- P3f (rest reasons, `paint.ts`, `ElementView.tsx`, `css.ts`):
  - Slanted shapes (`draw:transform` with `skewX`, or turns between moves): `drawnFrameOf`
    reads the matrix as a turn after a slant along x (`paint.skew`, CSS `skewX` inside the
    turned box; LibreOffice's angles mirrored: `rotate(r)` turns by −r, `skewX(s)` slants by
    −tan s). Drawn where they lie, never moved (`setFrame` would drop the slant): `movable`
    false. Dashed, gradient, shadowed or with ends: LibreOffice's.
  - Picture fills (`paint.fillPicture`, `pictureFillOf`): stretched over the box, or tiled at
    the file's size placed like CSS `background-position` – the reference point is share 0 /
    0.5 / 1 (default **centre**, not top left), `draw:fill-image-ref-point-x/-y` move the tiles
    by that share of a tile. Under a turned shape LibreOffice lays the picture **upright** over
    the shape's upright bounds (as gradients: `TurnedGradient`, ellipse as a 96-gon); turning
    the tile with the shape was 7 % off. `image-rendering: pixelated` was worse (6 %):
    LibreOffice smooths. Refused: no-repeat, offset rows, size in %, non-`Pictures/` or SVG,
    and a truly turned (> 0.05°) picture fill with a shadow (the turned layer sits in the shadow
    wrapper's coordinates – 16 Grey Elegant puzzle pieces now count under „Schatten“).
    `drawnPictureOf` names the picture a painted element draws (picture or fill) for every
    caller (`StaticSlide`, compositor, layers, `picturesInFile`).
  - SVG pictures: LibreOffice stretches an SVG over its frame (one without a view box over its
    width × height); the browser keeps proportions – so `drawnPicture` serves it rewritten with
    a view box (from width/height in px) and `preserveAspectRatio="none"`, with `SVG_CSP` on
    every picture route. A cut SVG stays LibreOffice's.
  - A box growing with its text or an empty placeholder, see-through (`draw:opacity`):
    `boxCss` blends `live.fill` by `paint.fillOpacity` (`color-mix`) – everywhere the box is
    drawn, the editor too. Growing Liberty 9 1.507 → 0.035 %.
  - The file's dashes along curves: the same as LibreOffice's within a pixel (it dashes its
    flattened curve) – Candy 12, Grey Elegant 6 ≤ 1.96 %. Dashes on a hairline: none in the
    corpus, still refused.
  - Letter shadow (`fo:text-shadow`, `LiveTextStyle.shadow`): LibreOffice ignores the offset in
    the file; it draws a copy **light grey #c0c0c0 under black letters** (luminance < 8), black
    under any other, down and right by about a 24th of the font's line (ascent + descent; 17 px
    at 60 pt on 3840). Written back as `1pt 1pt` / `none` on every run style.
  - Picture colour adjustment (`paint.adjust`, `pictureOpacity`): per channel
    `clamp(v·m + channel + luminance + (128 − 128m)/255)` with `m = 128/(128 − 127c)` (c ≥ 0, else
    `(128 + 127c)/128`), then `^(1/gamma)` – an SVG `feComponentTransfer` table (256 steps, sRGB),
    the filter named by its values. Greyscale/mono/watermark (`draw:color-mode`): LibreOffice's.
  - Slider's 3D tilt on a shape in plain colours: drawn whole with `elementTransform` (CSS 3D),
    as its text was already.
  - Left with a reason: pictures under `media/` (a converter's package, not `Pictures/` – every
    picture route and `picturesInFile` allow `Pictures/` only), tables, `draw:object` without a
    replacement picture (charts), `text:author-name` (a field would become typable), live
    backdrop blur. (`media/` pictures, tables and backdrop blur: drawn since P3g; charts and the
    empty author field since P3j.)
- P3g (`table.ts`, `TableView` in `ElementView.tsx`, `pictureIn` in `document.ts`):
  - Pictures outside `Pictures/` (a converter's `media/`) are the file's own like any other
    (`isFilePicture`: a package path, no `..`, no control character or backslash). Of several
    versions in one frame LibreOffice shows SVG over PNG over JPEG, whatever their order
    (probed); an embedded one (`office:binary-data`) gives no paint.
  - Tables (`paint.table`): columns and rows as shares of the frame (`style:column-width`,
    `style:row-height`), cells by the template's place (first/last row, first/last column,
    banding – `table:table-template`) under the cell's own style chain, `fo:border`/`fo:padding`
    expanded per layer. The browser lays them out as a CSS grid: rows `${share·100}fr` in the
    frame's height (as hundreds – flex factors summing under 1 leave space over), so a row its
    text makes higher takes from the others by their shares and the frame keeps its height, as
    LibreOffice does; cell lines are SVG lines centred on the cell edges (CSS borders snap to
    whole pixels, 3.7 % off).
  - LibreOffice's table quirks, probed: a cell's line is drawn **2540/1440 times** as wide as the
    file says (read in 1/100 mm, drawn as twips: 0.48 pt shows 0.85 pt in its PDF); a cell's text
    lies on the frame's graphic style (else „standard“, else Liberation Sans 18 pt – not the
    family default) and is kerned in pairs; the **first column below the first row** takes
    nothing of the cell's own style's text and paragraph properties (black over Freshes' grey,
    its sizes, fonts and line spacing left out – area, lines, padding and
    `style:font-independent-line-spacing`, a property of the text area, kept); a list whose
    style names no levels gets LibreOffice's own bullets (● 45 %, 0.6 cm).
  - R6 (probe deck `~/.claude/jobs/4e3983d9/tmp/r6/scripts/probe.py`, Impress 25.8): every
    `table:table` in a frame is drawn; refused only a frame without a place `drawnFrameOf`
    reads (mirrored, an unknown transform). Cell text NotLive refuses elsewhere (small caps,
    ruby …) is read with `cellParagraphs(…, approximate)`: passed over, its text plain – such a
    cell is not `typable` (only cells read exactly are typed into, T1 below). Impress's reading
    (`XMLTableImport`): rows/columns only direct children and `table:table-rows`/`-columns` –
    **header rows/columns and row groups are dropped**; cells placed in turn, covered ones
    counting; a repeated cell's text only in its first column; cells past the columns add
    columns of width 0 kept at their minimum (padding left + right + 0.1 cm, `minWidths`,
    `minmax()` in the grid); a merged cell appends covered text that has any. Base: a table
    with a template takes the default graphic style + the template's chain (text serif in the
    demo), without one the frame's graphic chain on `standard` – the green fill and padding of
    Impress's „standard“; no padding where no style sets one; `fo:background-color` ignored.
    Banding counts from the place itself, first row/column included (row 0 even). Where two
    cells' lines meet one is drawn (`TableLayouter::HasPriority`): the wider, a double over a
    single, else the right/lower cell's. Lines: dashed 3.1/0.85 × width, dotted 0.28/0.28
    (SVG dash arrays in CSS lengths – bare numbers are px), double from
    `style:border-line-width`, other styles solid, diagonals not drawn (Impress neither).
    Automatic text colour over a see-through fill uses the colour over white; gradient the mean
    of its ends; hatch its line colour; picture black (Impress the picture's mean – white in
    the probe). Text turned only 90/270 (`writing-mode: vertical-rl`, vertical align becomes
    left/centre/right). Rows without a height: estimated text height (lines × size × 1.117,
    letters 0.5 em) – off by up to 5 % against Impress (`minh`, `noheights`). Turned tables
    are drawn whole, cells and text turned (Impress leaves the text upright – better here);
    slanted ones via `paint.skew`; tilted ones by `elementTransform` like any paint.
  - T1, tables made and edited by hand (`table-write.ts`, shared `table-edit.ts`,
    `editing/tables/`): „Tabelle“ in the insert bar makes `addTable` – 3 × 3 filling the drawn
    frame, first row a header in the deck's accent (`accentOf`: the template's „Akzent“, else
    its first hued colour, `#2563eb` without template colours), bold white where dark, lines
    1 pt in the text's colour, text the slide's at most 18 pt; typing starts in its first cell.
    Operations `addTable`, `setRichText` + `cellId`, `setTableCells` (fill, lines all/outer/
    none, align, vertical align), `insertTableLine`/`deleteTableLine`, `setTableHeader`; the
    browser draws each at once with the same `tableWith…` the server's result is tested
    against (`document.test.ts`). Cell ids: `xml:id`, else `tableCellId` = `<table>-c<r>-<c>`
    (LibreOffice drops cells' `xml:id`s and an empty cell's paragraph style on save – a deck
    saved there addresses cells by place). The frame keeps its size on row/column changes
    (shares re-split); a row added under the header row takes the row below's look
    (`lookRow`). `addTable` declares `xmlns:table` – a `blankOdp` deck has none and Impress
    drops the frame without it.
    Typing: `Editing.cell` (`{elementId, cellIds}`), `textEditing` = the table; SharedText,
    coalescing and typed-ahead keys are the cell id; the compositor hides the typed cell's
    drawn text (`TableView` `typingCell`) under a `LiveElementView` at the cell's drawn box.
    ⇥/⇧⇥ and arrows off a text's edge step cells (`cellToward`), ⇥ in the last cell adds a row. Rotated/tilted tables are not typed into.
  - T2, table designs, borders, merging, sizes (`table-design.ts`, `table-grid.ts`, writer
    `table-write.ts`, editor `tables/`): a design (`TableDesign`, `Slider-<hash>` by content) is
    written twice – an Impress `table:table-template` in styles.xml (places first/last row and
    column, odd rows/columns, body; **no even places**, so banded rows and columns both show by
    fall-through) with `table:template-name` + `use-*-styles`, AND each cell's look baked as T1
    does (fill, run colour/bold, lines) – LibreOffice and the browser then agree without reading
    the template. `tablePlaceOf` is Impress's `ApplyCellStyles` pick, used by reader and writer.
    Ops `setTableStyle` (options, design; `changedOnly` re-bakes only cells whose place moved –
    an undesigned table switching options gets `designOfLook`), `setTableSizes` (shares; 4-decimal
    cm), `mergeTableCells` (owner keeps text, others' appended; right/bottom raw lines from the
    edge cells, `ownLine`), `splitTableCell` (rows×cols, `rows*cols-1` new ids; splits grid lines
    from the last back), lines `which` all/outer/inner/innerH/innerV/top/bottom/left/right/none
    with dash/dot. Insert/delete work through merged cells (crossing cells grow/shrink). Paint
    keeps lines collapsed, the file raw – equal for uniform lines, mixed widths can differ. Undo:
    sizes and option toggles (when every moved cell still shows its place's look) in the browser,
    the rest by the server. On the slide (`TableHandles`): bars over columns / beside rows pick
    a column/row, „+“ on them inserts at a line, inner lines drag (`ElementPreview.table` →
    compositor `sizedTable`; peers via `LiveDrag.columns/rows`), caught at an even split or
    another column's width (⌥: free). Cells are read where drawn (`useTableGrid`, the composed
    `TableView`'s `[data-cell]` boxes) – the typed cell sits right in a row its text grew. Not
    done: table shadow; a table copied to another deck keeps `template-name` without the template.
  - R7 (probe deck `~/.claude/jobs/4e3983d9/tmp/r7/build.py`, Impress 25.8), lines and geometry
    drawn by the browser: an unknown dash name resolves by its raw name in `standard.sod`, else
    Impress's default dash; an unknown marker by raw name in `standard.soe`, else none; join
    none strokes each segment alone; slanted shapes are laid over their upright bounds
    (`render/src/slant.ts`). **Connectors** (measured against LO's SVG, within 1–2/100 mm): on
    a turned shape the glue points lie on the bound rect (half the line out) turned round the
    box centre, escape smart; snap = upright bounds of the turned snap rect (an ellipse: its
    tight bounds `hypot(rx·cos, ry·sin)`); bound grown by the shadow's reach
    `max(0, blur ± offset)` (`castOf`); unknown `draw:type` = standard, unreadable skew = 0, a
    shape without a plain frame glued by its box. **Text on a line**: a box as long as the line,
    turned start→end, centred on the midpoint, hanging below it, lifted toward the line by its
    padding top + bottom (~2 pt off), unwrapped, upside down for right-to-left lines; a
    connector's text lies in its box from the top. **Growing custom shapes** (`GrowingShape`):
    Impress makes the text area (its share of the height, `textArea`) as high as the text, the
    shape around it in proportion, shrinking too, anchored side kept. Laid out in CSS alone
    (live-parity uses `renderToStaticMarkup`, no effects) – outline stretched, so its line
    thickens a little when grown (probe page 1.6 % vs 14.4 % before).
  - R10 (probe `~/.claude/jobs/4e3983d9/tmp/r10/probe.ts`): Impress casts a line's/connector's
    shadow as a shape's (line, markers, arrow heads and its text's letters moved, blurred when
    soft) and draws **no glow and no soft edge** on either – the browser neither. A `draw:line`
    with a `draw:transform`: both ends through the whole matrix (`transformedEnds`, exact against
    Impress for turn, stretch, slant, move), never moved. A growing shape's outline is drawn at
    its measured size (`MeasuredBox`) – only in a live DOM (screen, server Chrome, PDF), so
    live-parity still shows the file's. The text area inset R10 saw is Impress's #i25616# (R11).
  - R11 (probes `~/.claude/jobs/4e3983d9/tmp/r11/probe.ts`, `probe2.ts`): a **hard** (automatic
    style) `svg:stroke-width` moves the four text distances by (hard − inherited) / 2 while the
    line shows (`TextProperties::ItemChange`, `lineMoved` in live.ts) – a side the same automatic
    style pads (`fo:padding-left`) keeps its padding; a width from a common style moves nothing
    (why R9's 3 pt boxes showed none). Impress reads no `fo:padding` shorthand for shapes (sdpropls
    maps the four sides only; fontwork.ts, lines.ts, measure.ts still read it). Autofit
    (`fitShrunk`) steps through editeng's `constScaleLevels` (font, spacing) as CSS variables;
    ODF stores no font or spacing scale (`draw:fit-to-size="shrink-to-fit"` only). Slanted text
    lies in the shape's own box slanted with it, letters too. A `text:numbered-paragraph` takes
    its list style, else the shape's, else sd's standard numbering (level 1's bullet is drawn at
    45 % of 45 % by Impress – not copied). A line through of letters: X's or slashes along the
    run (`strikeLettersCss`). Date fields of the day: only Impress's fixed formats are kept
    (`impressFormat`), others are the language's short date.
  - The demo deck is drawn wholly by the browser – api tests that need a part only LibreOffice
    draws take `demoWithDrawnPart()` (ruby text in its note „Hinweis“ – a shape's text is
    typed into, so it stays a stand-in).
  - Frosted glass (`paint.backdrop`, pt): the browser blurs what lies under it live
    (`backdrop-filter: blur(radius)` – the radius is the Gaussian's deviation, as
    `edits/backdrops.ts` bakes it) with the mark's one solid layer over it (`frostedLayer`); the
    file's fill (the baked picture) is not drawn. Chrome **prints no `backdrop-filter`** (probed:
    `page.pdf` shows the tint over a sharp background), so `paint.backdropPicture` names the baked
    picture and a `@media print` rule swaps it in (`Frosted`, `data-backdrop-baked`) – the server's
    PDF stays blurred. The step-time bake stays: LibreOffice's pictures (slide images, layers,
    over-limit slides, groups drawn whole), the printed PDF and the exported file show it.
    Refused: with a shadow, on a growing box, on a path, with a gradient/picture/several layers.
    An entrance fades its wrapper (opacity < 1 is a backdrop root): while it fades, the blur sees
    nothing under it.
- P3j (`pictureBehindOf` / `objectPaintOf` in `paint.ts`, `drawsNothing` in `live.ts`,
  `keepingQuietFields` in `live-write.ts`):
  - A picture with a fill behind it in its frame (`paint.behind`, `behindPictureOf`): LibreOffice
    draws the frame's area under the picture over the whole frame – one colour, or a picture of
    the file stretched (`style:repeat="stretch"`, how converters write picture placeholders) –
    and `draw:opacity` makes only that area see-through, never the picture; a mirrored picture
    leaves the area unmirrored. Tiles, gradients, hatches, a transparency gradient and turned
    frames stay LibreOffice's (`Bild mit Füllung dahinter – …`). Every place that draws a
    picture element passes `behindSrc` (SlideCompositor ×3, LayerStage ×2, StaticSlide,
    live-parity); `picturesInFile` checks it too. The picture behind is an `<img>`, not a CSS
    background: the server's capture and printing wait for every `<img>` only.
  - `draw:object` without a replacement picture (charts): Slider's LibreOffice has OLE off
    (`DisableActiveContent` in the hardened profile), so its picture – and the golden image –
    shows **nothing** there; the browser draws nothing too (`objectPaintOf`). A plain `soffice`
    draws the chart: compare with Slider's `createLibreOfficePdf`, never with a bare soffice.
    Only frames without area or line of their own (as probed); those and `draw:object-ole` stay
    LibreOffice's.
  - Fields: probed through `createLibreOfficePdf` – `text:author-name` with `text:fixed="false"`
    draws **nothing** (whatever its content: the profile has no user name), fixed or without
    the attribute it shows its content; `text:title` shows nothing, `text:file-name` the
    server's temp path (never let the browser draw that). Replaced by R1 (below).
- R1 (text fields in live text; `fields.ts`, `readRuns` in `live.ts`, `fillParagraph` in
  `live-write.ts`, `editor-dom.ts`):
  - Every ODF text field (and `text:soft-page-break`) is a run of its own: `text` is
    one `FIELD_CHAR` (U+FFFC) so offsets, `MAX_ELEMENT_TEXT` and Y.Text indexes stay one unit,
    `field` = `{tag, attributes, content, shown}`. Never joined (`push`, `normalizeRuns`,
    `paragraphsOf`); a U+FFFC in the file, typed or pasted is dropped.
  - `shown` as a plain soffice drew it (2026-12-01, slide 2 of 7): page number/count/name from
    the slide (`OdpDocument.fieldPage`, set per page in `readSlides` only – elsewhere the stored
    text), date/time not fixed = now in its `number:date-style`/`time-style` (`formatWhen`,
    document language), header/footer/date-time from the slide's declarations; empty for
    author not fixed, title, sheet name, user-defined; stored text for the rest (file name too).
    Writer-only fields (subject, chapter, sender, variables, sequences, references) made that
    soffice fail on the whole deck – stored text.
  - Written back by key (`fieldKey`: tag, attributes, content): the text's own element cloned
    byte for byte (`fieldsIn`), else one built from the run (pasted from another element); a tag
    outside `FIELD_TAGS` is refused. Plain `setText` keeps fields only in paragraphs whose text
    stays.
  - Yjs: the glyph's `field` attribute is `fieldKey` only – `shown` changes with the clock and
    server/editor read at other times, so the start hash would differ. `readLiveText(…, shown)`
    puts it back (`fieldsShown`; `SharedText` keeps the map), else the stored text.
  - Editor: `<span data-field contentEditable=false>` inside the run's span; a zero-width
    `data-anchor` span where no text is beside it (paragraph start/end, two fields), `domPoint`
    puts the caret after a `before` anchor's space so → steps over the field at once. Copy/cut
    with a field puts `LIVE_RUNS_TYPE` beside text/plain; paste splices it (`insertRuns`).
    Checked in Chrome: arrows, typing either side, Backspace/Delete remove it whole, clicks land
    before/after by half. The anchors take no letter spacing (`ANCHOR_CSS`), so a paragraph
    ending on a field takes its spacing back on the field's last letter.
  - Links (`text:a`) are no fields (rule E9, typed as before): `LiveRun.link` = `{href,
    attributes}` (`textLinkSchema`, `linkKey`), read in `readRuns`, one too long or of another
    namespace keeps the frame LibreOffice's. Runs of one link join; in Yjs the `link` attribute
    like bold; in the editor `data-link` on the run's span. Typed inside it stays in it, typed
    right at its end goes out (`keepLinkEnds` in `onInput`, as Google Docs). Written back as one
    `text:a` per stretch of neighbouring runs of one link, its `text:span`s inside.
- P3l (master parts and decoration only LibreOffice drew; `fills.ts`, `hatch.ts`/`HatchLines`,
  `paint.ts`), each probed through `createLibreOfficePdf`:
  - Gradients: border, intensities and `draw:gradient-step-count` all go into the layer's stops
    (`gradientLayer`); a turned shape's gradient or picture lies over the turned outline's
    upright bounds (ellipse curve, path points, rounded corners: `TurnedGradient`).
  - Hatches (`draw:hatch`, `hatchPath`): VCL's `DrawHatch` at 720 dpi – distance rounded to
    whole 720-dpi pixels, every set of lines started from the outline's grown corner, lines
    upright over a turned outline (not turned with it), hairlines; over the fill colour when
    `draw:fill-hatch-solid`. Over the fill colour a hatch casts the outline's shadow; over
    nothing its lines' shadow alone (R5, `ElementView` `shadowArea`).
    On extrablatt the lines lie at the
    same distance as LibreOffice's, all shifted by a constant 0.5–0.8 px (2400 px wide) – no drift,
    yet thin hatches measure 3–7 % per element.
  - Transparency gradient (`draw:opacity-name`, R5): `paint.fade` is a black gradient layer
    (`fadeMask`, its stops' opacity = coverage) drawn as a CSS mask over the area whatever fills
    it – colour, gradient (`opaqueGradient`), picture, picture behind a picture frame – all six
    kinds; rectangular/square measured from the edges (`gradient-paint.ts`). Probed: the fill
    fades, the line does not; the shadow fades with the fill, a glow not; turned, the fade lies
    over the upright bounds; beside `draw:opacity` below 100 % that flat opacity alone (also
    for gradients and bitmaps); a page background ignores the opacity-name (its `draw:opacity`
    applies over white). A hatch fading out LibreOffice lays denser by no rule (0.1/0.2/0.4 cm
    probed): stand-in. Server Chrome: a printed page drops `mask-composite`, so a path's outline
    (`PathCut`) and the fade sit on boxes of their own; `backgroundUrls` reads quoted mask urls
    (a soft edge's SVG holds `url(#…)`).
  - Mirrored shapes: LibreOffice does **not** mirror their gradient or transparency gradient –
    laid as on the shape not mirrored.
  - Unitless `draw:angle` in a gradient or transparency gradient: tenths of a degree in ODF
    < 1.2 and in ODF 1.2 from OpenOffice/StarOffice or LibreOffice before 7, degrees otherwise
    (tdf#89475, probed with an ODF 1.4 file). `angles.ts` appends `deg` on open where degrees
    are meant. A hatch's `draw:rotation` is always tenths.
  - Mirrored and turned (probed in all four states, parallelogram and an uneven triangle):
    LibreOffice mirrors **after** turning – mirrored once (horizontally or vertically) the shape
    stands at the negated turn around the same centre, mirrored both ways as turned. Built in
    P3m for parts nobody moves (`mirrorTurned`: a master's, a shape without a frame); one with a
    frame of its own on a slide stays LibreOffice's (`gespiegelt und gedreht`) – its box would
    stand at −θ while frame, selection and writes use +θ.
  - `text:title` draws nothing (as the author's name not fixed): its frame live, field kept (R1).
  - File dashes on an ellipse outline: the phase differed because LibreOffice starts elsewhere –
    built in P3m (see there).
  - Tests here are vitest (`npx vitest run packages/odp packages/render packages/shared`);
    `bun test` on them fails on its own (mocks, timers), not a real failure.
- P3m (the last master parts only LibreOffice drew; `paint.ts`, `live.ts`, `document.ts`):
  - Where LibreOffice starts a dashed outline (measured, dash phase along the curve): a
    `draw:ellipse`/`draw:circle` at the bottom, clockwise on screen; a `draw:rect` with
    `draw:corner-radius` at the bottom middle, **against** the clock; a plain rect at the bottom
    middle, clockwise; a custom shape's ellipse (its own path) at 3 o'clock, clockwise.
    `laidFromStart` gives file-dashed ellipses and rounded rects a path from that start, so
    their dashes fall as LibreOffice's (blaupause, schreibmaschine, skeuomorph).
  - `draw:polygon` with text is a text shape like `draw:rect` (`isTextShape`); a custom shape's
    `fo:wrap-option="no-wrap"` with auto-grow (`noWrapOf`) – LibreOffice grows none without
    text, so an empty one is drawn from its look (`lookOnly` takes custom shapes; ElementView
    draws every look-only outline, also rect and preset: Candy's pill).
  - Shadows cast twice: a **custom shape** whose common graphic styles (styles.xml
    `office:styles`, its own or a parent) already cast a shadow gets it from LibreOffice twice,
    at its offset and at twice that (probed: rect, ellipse, polygon, text frame cast once; cast
    in the automatic style alone, once; demo.odp has none such, Vivid's and Blue Curve's
    masters do). Opaque and sharp that is one shadow twice as far: `readLook` reads it doubled,
    `writeShapeStyle` writes half of it (a round trip keeps the file's offset); see-through or
    soft ones the browser draws as Impress composes them (R5, `paint.shadowTwice`): cast once
    by the shape, then again by the shape with that shadow – near band 1−(1−a)², far band a²,
    the far one blurred twice. Only a custom **rectangle** (`draw:type` rectangle, ooxml-rect)
    casts twice: a custom ellipse, rounded rectangle, diamond, parallelogram, arrow or star
    once (probed with a 1 cm offset).
- R5 picture fills: `style:repeat="no-repeat"` lays the picture once at its size from the
  reference point (`tile.once`); `draw:fill-image-ref-point-x/-y` move it by no rule found, and
  without a size it lies at its pixels at 96 dpi – both stand-ins, as are shifted rows
  (`draw:tile-repeat-offset`, CSS has no row offset). Tilted frosted glass draws the server's
  baked picture.
- R8 (probed with LibreOffice 26.8, job tmp `r8/probe.ts`; rule E9 – the nearest drawing, its
  distance said, never a stand-in for want of a rule):
  - Ellipsoid gradients lie inset in the box as Impress lays them; more than 2 colours and more
    than 8 stops (up to 64) drawn too. A picture fill's size is a share of the shape when given in
    %; `once` ignores the reference point's shift; row offsets tiled by a pattern (`PictureTiles`).
  - `fo:clip` is lengths of the picture's own size (96 dpi, a PNG's `pHYs`; an SVG's CSS px at
    96 dpi), cut as `paint.crop`; a metafile shows its sibling raster/SVG (`paint.pictureSrc`),
    else a „Bild“ placeholder.
  - Slide background as fill: Impress 26.8 reads only `loext:fill-use-slide-background`
    (`draw:` ignored). The slide's ground lies where the shape is, never turned with it
    (`GroundCut`, `SlideGroundContext` from `StaticSlide`/compositor/`LayerStage`).
  - Layers without their baked picture, frosted glass without one: each layer drawn
    (`paint.layers`, `LayersCut`), the glass blurring live. LibreOffice shows the file's own
    `draw:fill` there (probe 70 % – the layers are what the bake will show). The import does not
    bake (`bakeBackdrops` runs on steps only): a PDF bakes stale glass into its own copy (R12).
  - Fontwork grows with its text (`draw:auto-grow-height`, absent = true for custom shapes):
    the box becomes lines × 1.117 × largest size + padding, shrunk too, from its top (1 line of
    18 pt 0.962 cm, 3 lines 2.384 cm). Its soft edge wears thin letters away almost whole (erode
    R, blur). Turned with a gradient/picture/hatch/fade: laid over its letters' bounds turned
    with them – Impress uses the upright bounds (probe 18–25 %; the 6–25 % of untouched Fontwork
    was live-parity's, see R12).
- R12 (job tmp `r12/probe.ts`): an unknown `draw:fill`/`draw:stroke`/`style:repeat` value is
  ignored as Impress ignores it (the inherited one shows); a gradient or hatch the file does not
  define is Impress's own (`IMPRESS_GRADIENT`/`IMPRESS_HATCH`, xpool.cxx); a picture fill naming
  no `draw:fill-image` draws nothing; a converter's `media/…` fill picture is the file's. A
  picture frame's own fill (any kind) lies under its picture (`behind`). Fontwork: hairline
  dashes, any number of lines (cap `MAX_FONTWORK_LINES`). Imported frosted glass: the stored file
  stays unbaked until its first step (no step at import – it would block source sync, make a
  Cloud version and race the fresh re-render); `eigenPdf` bakes stale glass of the printed
  slides into a copy for the PDF alone (`printedFile`, at most 64). live-parity measures
  Fontwork on its own Skia canvas: it needs the office fonts registered (`GlobalFonts`), else a
  fallback's ink boxes put the letters 6–25 % off (measured with live-parity only; its Skia
  rounds ink boxes to whole px, part of the 0.3–5.6 % left). The browser and the server Chrome
  measure in Chrome: one probe (an `H` at 12–142 px mapped to a box) had canvas ink and SVG glyph
  agree to the pixel; the real bundle was not rendered against Impress. Still refused for
  Fontwork, not for want of data: a gradient under Slider's layers or hidden (`!plainGradient`),
  a picture fill turned/skewed or tiled oddly (`pictureFillOf`) – none in the corpus.
- P3n (what the editor offers, browser-drawn – `effects.tsx`, `ElementView.tsx`, `paint.ts`;
  measured on `live-parity --sample` slide 28 „editor effects“):
  - Soft edge `R`: LibreOffice erodes the silhouette (area + line) by `R` and blurs it by a stack
    blur of radius `R` (≈ Gaussian σ = R/√6), as a mask over what the shape draws, not its text. A
    `draw:custom-shape` gets it **twice** (mask squared) – rect, text frame and ellipse once.
    `paint.custom` marks custom shapes. A shadow is cast by what the soft edge leaves.
  - Glow `R`: silhouette grown by `R/2`, blurred σ = (R/2)/√6, in its colour at its opacity,
    under the shape. A custom shape's **plain box** (square, no soft edge) glows a second time
    from the bounds: box grown by line/2 + 1.5R, blurred alike (`glowLayers`). Rounded box, star,
    hexagon, ellipse, text frame: one layer.
  - Dash phase (LibreOffice rounds the line width to 1/100 mm first, starts with a dash): a
    square box (custom-shape rect or text frame) starts at the bottom middle, clockwise; a custom
    round-rectangle at (r, 0) **against** the clock; star5 at its top, then left
    (`shape-outline.ts` point order). Drawn as a path from that start (`startPath`) – an SVG
    `<rect>` with a dash offset jumps by the perimeter's remainder where LibreOffice's line starts
    (07 „Rechteck 5“ 2.7 %).
  - A path's picture fill (stretched) lies over the **path's own bounds** (a quarter in its
    circle's box), turned: over those bounds' corners turned – not the turned outline's bounds,
    which gradients use (10 „Viertel“, „Herz“).
  - Mirrored upside down: LibreOffice turns the text 180° in its mirrored text area (`boxCss`).
  - Layered, tiled or fitted picture fills: the client's `composite` (stored stretched in
    `Pictures/`) is drawn as `fillPicture.picture`, stretched over the box (`bakedPicture`); not
    on a skewed frame, not as SVG. With that, `standInFills` stand-ins no longer come from the
    editor – only from files.
  - Effects under a box growing with its text: `LiveElementView`'s `under` layer (z −1, isolated).
    Frosted glass with a shadow: the shadow cut to what lies outside the glass (`outsideMask`) –
    LibreOffice's glass is an opaque baked picture. Not measurable in live-parity (no bake there).
  - Tilted in depth (`tilt`, the AI's `tilt_element`): every layer (shadow, glow, soft edge,
    gradient, picture, text) sits in the box `boxStyle` tilts, its offsets inside it – the same
    projection `bakeTilt` gives the flat picture. Measured against the tilted pictures: 0.00–0.27 %
    per element. A tilted picture frame too (`picturePaintOf`). Frosted glass tilted stays refused.
  - Frosted glass over a gradient, a picture or several fills, or on a path: drawn as the server's
    baked picture (`fillPicture`, no live blur, no `paint.backdrop`) – what LibreOffice shows.
  - `18-flicker` step 10 / „two editors“ use the soft edge again (browser-drawn now; no op adds
    a part only LibreOffice draws with it off) – so they no longer cover a server picture arriving
    after the slide was composed; only a deck brought along with a stand-in still has one.
- R9 painted text (`paintedText`/`readElement` in `live.ts`, `shapePaintOf` in `document.ts`,
  `paint.text`, `PaintedElement` in `editing.ts`, `paintedCss` in `css.ts`, `RunView`/`Turned`/
  `fitStretched`/`fitShrunk` in `render.tsx`, `CellText.tsx`; probe `~/.claude/jobs/4e3983d9/tmp/r9/`):
  - Every `notLive` reason is painted: `element.live` stays null (not typable, the AI types it),
    `paint.text` holds the text read in painting mode (`passedOver` set, `notLive` records instead
    of throwing – code after it runs only then and writes the extras). `ElementDrawn` draws
    `live ??= paint.text`. Census liveWhy unchanged, drawnBy `browser`.
  - Impress (probed, 26.x): sub/superscript, small caps (80 %, `smallCaps` in `RunView` – the
    browser's are smaller), double/bold strike, outline (thin, hollow), 50 % scale, relief as
    flat light grey (no visible shadow), ruby drawn over its base, Wingdings/Symbol as OpenSymbol
    characters (`symbolText`). Leading adds space below each line. Relative margin, paragraph
    border/background/writing mode, box writing mode: Impress draws none of them (horizontal,
    plain). Display levels: Impress shows its own level's number alone in a shape. A table in
    text is dropped. Fit to size stretches across and down; shrink-to-fit also tightens line
    spacing (done R11, `fitShrunk`). A custom shape's text turned 90° wraps at the
    box's width, turned round the middle (`Turned`).
  - `live-parity` draws static markup: hooks don't run, so self-contained fit functions run in its
    page by their source (`fitAnchored`, `fitStretched`, `fitShrunk`); the cell picture's auto
    colour (`usePictureAuto`, canvas average then `darkColor`) is checked hydrated only.
  - Tables: Impress draws no cell diagonals (not drawn here either). groove/ridge two halves
    (groove outer dark), inset bright thick outer + dark thin inner (8:7:3), outset the reverse,
    double-thin 3:17:3 (`SHARES` in `table.ts`, `shade`); automatic text over a picture cell is
    white when the picture's average is dark.
- Index race: another agent's `git commit` took this slice's staged markers files under its own
  message (aaa43a88). Stage and commit in **one** shell command (`git apply --cached … && git
  commit`), never leave the shared index staged across tool calls.
- `SlideCompositor`, `useComposed`, layer queries, `SwapImage`, the editing layers stay in the
  app: they hold state, queries and the editing context.
- Tests: `packages/render/test` (vitest project `render`). `LayerStage.test.tsx` mocks
  `LiveElementView` in both `@slider/render` and the package's `src/render` (ElementView calls it
  inside the package).

## Template library (`packages/templates`)

- Specs in `src/templates/<slug>.ts` → `bun src/build.ts [slug …]` (script `library`, on purpose not
  `build`: the root `bun run build` and CI have no LibreOffice and must not rewrite it) writes
  `library/<slug>.otp`,
  `library/index.json` and `previews/<slug>.jpg` (drawn by the real LibreOffice). Rules and every
  measured LibreOffice behaviour: `packages/templates/AUTHORING.md`. Look at the preview after
  every build – text fit is only visible there.
- The API offers that folder as Slider's own templates (`services/slider-templates.ts`,
  `GET /api/slider-templates`, „Folie einfügen“ → Slider): files only, nothing in the database,
  read again when `index.json` changes; `OFFICE_TEMPLATES_DIR` points elsewhere. An `addSlide`
  names one as `design.id` = `slider:<slug>`. The library's „Vorlagen“ lists them under the
  workspace's own (`SliderTemplateCollection`); `POST /decks/blank` takes the same id as
  `masterId` (the deck's `master_id` stays null – no row to point at). No folder → the tab says there are none.
- All templates share the nine layout names, so anything matching a deck to its template by
  layout names (`linkDeckMaster`) cannot tell them apart.

## Migrations

- No users yet (2026-11-30): all data is test data. Schema changes need not keep old rows,
  history or deck versions – drop or reset instead of writing data migrations. Plan:
  `docs/plan-eigenes-format.md` (E8).
- Drizzle applies only migrations whose journal `when` is greater than the last applied one.
  Hand-written entries use future day steps (0130 = 1796040000000, +86400000 each); a generated
  entry gets the real clock and lands _before_ them – tests (fresh DB) pass, existing databases
  silently skip it (0132/0133 did). After `drizzle-kit generate`, set `when` = previous + 86400000.
  0126/0160/0171/0172 slipped so too; `0173_repair_skipped` adds what they missed where it is
  missing (a DO block / IF NOT EXISTS). Check: `python3` over the journal, each `when` > the last.
- The dev API (`bun --watch`) does not restart on `touch`; change a file's content. Check what an
  existing DB has: copy `apps/api/.data/db` to scratch, open the copy with PGlite (never the live one).

## Shared checkout

- Commit with paths: `git commit -m … -- <your files>` (or `--only`). A bare `git commit` after
  `git add` takes whatever another agent staged too (a rename slipped into a foreign commit so;
  a `git rm --cached` left staged for later went into another agent's style commit). Stage and
  commit in one command – nothing of yours stays in the index between calls.
- Waiting for others' checks: `pgrep -f "vitest|tsc --noEmit|playwright"` also matches shells
  whose command quotes those words (your own wait loop, another agent's multi-line command) and
  never ends. Match only node/bun processes:
  `ps -axo comm=,args= | awk '$1 ~ /(^|\/)(node|bun)$/ && /vitest|tsc --noEmit|playwright/'`.
- Prettier only on your own files, never on a directory: `prettier --write apps/web/src/features/x`
  reformatted three other agents' files once (undo with `git diff -- f | git apply -R`).

## One installation, one workspace (2026-12-15, the user's call)

- An installation is one organisation with one workspace; smaller groups are areas. Someone in
  several organisations switches between their addresses (a switcher across installations is a
  later feature), never between workspaces of one installation.
- `canCreateWorkspace` (`services/workspaces/founding.ts`) is true only while the installation has none (and
  never under `OIDC_MANAGED`, where the first login makes the company's). `foundWorkspace` and
  `foundAtSignUp` take the advisory lock `ONE_WORKSPACE_LOCK` and check it.
- Sign-up (`maySignUp`): once the workspace exists, `SIGNUP` other than `invite` lets in only
  addresses at the domain it is opened to; invitations always. Tests that sign up on a „new
  installation“ call `withoutWorkspace(ctx)` (`test/helpers.ts`) first.
- Gone in the web app: the header's workspace switcher (other accounts: the account menu), „Neuer
  Workspace“, ⌘K „Workspace wechseln“, workspace selects (Nutzung, KI-Apps), the dashboard's
  workspace figures. The data model stays keyed by `workspaceId` (`/w/:id`, desktop cloud-sync,
  the macOS drive) – an older install's extra workspaces stay readable.
- No plans, limits or payment (2026-12-15, the user's call): the hosted demo's free/paid plans,
  Stripe, the paying admin, downgrade grace, `OFFICE_DEMO`/`PLAN_FREE_*`/`STRIPE_*` and the
  „Sperrmodus“ are gone – every installation works as an unlimited self-hosted one. „Nutzung“
  shows plain numbers (`services/workspaces/usage.ts`, `GET /workspaces/:id/usage`). The columns
  (`workspaces.plan`, Stripe ids, `billing_owner_id`, grace dates …) and the sync state's
  `storageBlocked` stay in `schema.ts`, unused. A leaver's decks go to the longest-standing admin left
  (`heirOf` in `workspaces/departure.ts`).

## Accounts run by the platform – `OIDC_MANAGED` (2026-12-08, the user's call)

- Direction: on eigen-platform Eigen Office is only the programs; accounts, admins, how long a
  sign-in lasts and who exists belong to the platform's OIDC provider (Keycloak realm `cell`,
  admin group `cell-admins`). Self-hosted on its own Eigen Office need not be corporate-complete –
  what the platform brings is not rebuilt here. Env: `OIDC_MANAGED=true`, `OIDC_ADMIN_GROUP`,
  `OIDC_ISSUER/CLIENT_ID/CLIENT_SECRET/LABEL`, `OFFICE_URL`, optional `SCIM_TOKEN` (≥ 32).
- Platform contract (what eigen-platform's manifest has to give the client): redirect
  `/api/auth/oidc/callback`, post-logout `/login?abgemeldet=1`, back-channel logout
  `/api/auth/oidc/backchannel-logout` (signed `logout_token`, `sid` or `sub`), the `groups` claim
  in the ID token (short names; a leading `/` is stripped), plain refresh tokens bound to the SSO
  session – never `offline_access` (an offline token outlives a logout there, so the 5-minute
  check would never hear `invalid_grant`). SCIM
  base `/api/scim/v2` (Users only, Bearer `SCIM_TOKEN`, `externalId` = the provider's `sub`, an
  e-mail required; `active:false`/`DELETE` retire, data stays). SCIM carries no groups – admin
  comes from the token alone.
- Refusals are server-side first: `instance-gate.ts` `ownAccountsOnly` (path list) and
  `leavesCompany` (DELETE of the company workspace or a membership in it),
  `assertCompanyRoleChange` (nobody made or unmade admin there by hand), `assertOwnName`
  (`PATCH /me` name), code `managed_login`; `sweepUnusedAccounts` deletes no account (SCIM may
  make people who never sign in).
  The web app only hides what the server refuses: `useAuthProviders().data.managed` (passkeys,
  other accounts, invites, deleting the account) and `useAccount().companyWorkspace` (`/me`
  `limits.companyWorkspace`, sent only when managed: leave, remove, delete, admin role). A new
  menu or route that invites, joins, deletes accounts or adds logins needs both.
- `groupsOf` returns `null` for a token without `groups` – never „in no group“: a client without
  the mapper would demote every admin. Roles change only on a token that has the claim.
- Keycloak marks accounts it created `email_verified: false`; managed trusts the provider's address
  anyway (`signInWithIdentity` `managed`) and attaches to an existing account of that address.
- Sessions: `sessions.oidc_sid/oidc_tokens/oidc_checked_at` (migration 0207). `managedSessionHolds`
  claims the check in the database (one request per session per 5 min), `invalid_grant` or a
  different `sub` ends the session, an unreachable provider keeps it. Desktop-app sessions carry no
  tokens – only SCIM retirement or a back-channel logout by `sub` ends them.
- The back-channel route is exempt from `sameOriginWrites` (`app.ts`); its token is checked against
  the provider's JWKS (RS/PS/ES only, one refetch on an unknown `kid`).
- The company workspace (`instance_settings.managed_workspace_id`) has no creator
  (`workspaces.created_by` null) and its first person is no admin by founding it.
- Logout answers `{ redirectTo }` (the provider's end-session URL or `null`); the web follows it.
- Looking at it locally without Keycloak: a fake provider (discovery, an HTML page to pick a
  person, unsigned ID tokens from the token endpoint, refresh, `/logout`), the API with its own
  `DATA_DIR` and port and **`bun --no-env-file`** (Bun loads the repo's `.env` from the working
  directory by itself), web vite with `OFFICE_API_URL` on another port. Tests:
  `test/auth.test.ts` „accounts run by the OIDC provider“.
- Not yet tried against the real Keycloak: that `groups` arrives in the ID token, that
  `email_verified` is false, that locking a user there fires the back-channel logout (needs the
  URL on the client).

## eigen-platform – `cell.yaml`, `EIGEN_PLATFORM` (2026-12-10, the user's call)

Office is an app of eigen-platform: `cell.yaml` (an `App` of `cell.internal/v1alpha1`) declares
what it needs, the platform gives it as environment. Plan and the issue texts:
`docs/plan-platform.md`. Not tested live on a cell – validated against the CRD (envtest dry run in
a scratch clone) plus Office's tests.

- **The rule:** whatever needs a running service (Postgres, mail, TURN, speech, rembg, SFU, spam
  filter) and every key (models and external APIs) comes from the platform. External APIs as
  product features (Unsplash, Pexels, link previews, MCP connections, IMAP at other providers)
  stay in Office. What the platform does not give yet is off in a cell – no fallback in Office.
- **Keys:** with `EIGEN_PLATFORM` the instance's keys are `platform-<kind>` rows, written at each
  start by `syncPlatformKeys` (`services/platform-keys.ts`) from the environment; every other key
  (instance's and workspaces') is set inactive, kept. `effectiveKey`/`keyRows` read only those;
  `integrations.ts` refuses adding, changing, removing keys and policies (`notOnPlatform`).
  `markKeyRefused` never marks a platform key – nothing in Office could clear it. The same start
  moves keys still in the old column (`workspaces.ai_api_key`) into inactive rows; `toDeckDtos`
  (`keyWorks`) counts the platform's key for every workspace, whatever policy was stored before.
  Started off the platform, its `platform-*` rows are deleted; own keys stay inactive until an
  admin turns one on again.
- **Model gateway:** the `platform-ai` key is an OpenAI-compatible one (`custom`, the address
  `AI_GATEWAY_OPENAI_URL`, `…/v1`), its connection `gateway: true`: Chat Completions, the key as
  Bearer, one model name per role (2026-12-15, the user's call: the platform manages the models,
  Office picks none): `needs.models` in `cell.yaml` declares `default`, `create`, `fast`, their
  gateway names arrive as `AI_GATEWAY_MODEL`, `AI_GATEWAY_CREATE_MODEL`, `AI_GATEWAY_QUICK_MODEL`
  → `model`/`createModel`/`quickModel` of the key (unset: the first for all). Which model each
  name is, the admin picks on the office's page of the platform; Office only asks by name and
  shows no list. Its internal plain-http address is trusted
  without `AI_ALLOW_INTERNAL_URLS` (it comes from the environment, nobody types it). Refusals
  are the platform's (`keyProblem`/`failureMessage`): 401/403 the platform refused our key, 429
  the app's hourly limit, 502–504 busy, anything else the model's own refusal with its text.
  The Chat path neither streams nor retries, so a 429 `Retry-After: <seconds to the refill>` is
  told at once. Tool search, web search and Anthropic's extras are off (OpenAI-compatible path).
  A direct Anthropic key can never carry a `baseUrl` (`providerAddress` → `none`).
- **Why Chat Completions, not Messages** (agentgateway v1.7.0, 2026-12-10, the release binary,
  config from the platform's own `modelsConfig` in a scratch Go test): the gateway's Messages API
  reaches an OpenAI-compatible provider only through the **Responses API**, and llama.cpp
  b12921's Responses stream fails its parser (`missing field sequence_number` /
  `output_tokens_details`: Office gets an empty 200), its `tool_choice` shape a 400 (`key
  'function' not found`). Chat Completions is translated for every provider: checked end to end
  against the cell's own model (llama.cpp b12921, Qwen3-4B-Instruct-2507 Q4_K_M, the platform's
  args) – text, a tool the model picks, a tool history, a forced tool call – and against an
  Anthropic stand-in behind the gateway (`/v1/messages`, the provider key swapped in, pictures in
  messages and tool results arrive as `image` blocks, a forced tool as `tool_choice: any`). The
  cell's Qwen3-4B reads no pictures (llama.cpp without `mmproj`): requests with one are refused
  with the model's text. Not checked: a real Anthropic key behind the gateway, a live cell.
- **Secrets that stay files:** `OFFICE_SECRET` and the data key live in `/data` – generated
  platform secrets are not restored into a new cell.
- **MCP:** the platform's MCP gateway strips `Authorization` and sends only
  `X-Auth-Request-Preferred-Username`; Office is reachable on its public ingress too, so it never
  trusts that header. `/api/mcp` takes, with `EIGEN_PLATFORM`, a provider access token
  (`personOfAccessToken`: provider keys, asymmetric algorithms, `iss`, `aud` = our client, `exp`,
  `sub` → `user_identities`; refused: a `typ` other than `Bearer` (Keycloak's ID, refresh and
  logout tokens), `events` (logout token), `azp` = our client (our own ID token – the browser
  holds one as `id_token_hint`). Not `nonce`: Keycloak may copy it into access tokens).
  `MCP_TOKEN_CLIENT` pins `azp` to the gateway's client; unset, any other client's token for us
  passes – asked of #413 to be the gateway's client.
  A token with an unknown `kid` reads the provider's keys again at most once a minute, one fetch
  for a burst (`forgetSigningKeys`) – anyone can send one. `mcp` stays out of `cell.yaml` until eigen-platform#413 passes one.
- **After the issues** (eigen-platform):
  - #410 optional needs → nothing in Office; mail and TURN stop blocking installs.
  - #411 several models → done (PR #425): three names in `cell.yaml`, one per role (above).
  - #412 speech → done (PR #425): `needs.speech` in `cell.yaml`, `AI_GATEWAY_SPEECH_MODEL`
    (`.speech.transcriptionModel`) → `platform-speech` and `platform-voice` keys on the gateway's
    address and key (`gateway: true`), call notes show again (`hearsCalls`). No `live` (the cell
    has no realtime transcription), so no agent voice in calls; its text to speech
    (`/audio/speech`, WAV, Thorsten) stays unused until calls can speak without `live`.
  - #683 realtime transcription, streaming speech, image and video generation → a `live` key from
    the gateway (voice mode and call agents on the cell), an `images` key instead of
    `BFL_API_KEY`; video the first feature on it. Unsplash/Pexels stay console keys (#417).
  - #413 MCP identity → add `mcp: {path: /api/mcp}` and `MCP_TOKEN_CLIENT` (the gateway's
    client) to `cell.yaml`.
  - #414 mailboxes → done: `needs.mailboxes` in `cell.yaml`, `CELL_MAIL_*` → `config.cellMailboxes`.
    `ensureCellMailbox` (on listing mailboxes) adds `<preferred_username>@<domain>` with `auth: 'cell'`
    once the person's access token (`personAccessToken`, no exchange) carries the scope
    `urn:ietf:params:oauth:scope:mail` and audience `cell-mail`; `loginFor` signs in with that token
    (XOAUTH2) on the configured host, `internal` past the public-address guard. No browser sign-in →
    `MailSignInNeeded` with `CELL_MAIL_AWAY`, quiet. Cannot be removed, no calendars. The platform
    allows only `mail`/`turn` in `needs.optional`: on a cell without its own mail server the office
    waits. Works on the real cell (2026-12-16, 0.1.9): `robert` signed in in the browser, Sender
    had `robert@eigen-platform.com` by itself. Only people an admin made a mailbox for (console →
    Mail → Mailboxes; the platform's role `cell-mailbox`) get the scope: the start admin `admin`
    has none, so nothing appears for them, silently. The address „known to apps“ on a person's
    console card is not a mailbox. Testing: `ensureCellMailbox` looks once per person and
    workspace per 10 minutes (`CELL_LOOK_MS`, in memory, set before the token check), so a
    re-sign-in shows only after that. A person without an outside address is invited with a
    one-time password the console shows the admin once (Team → person → „Send again“).
  - #415 catalog, #416 API on behalf of the person → manifest/launcher only.
  - #417 optional external API keys → declare Unsplash/Pexels/BFL in `cell.yaml`
    (`needs.credentials`), they arrive as `UNSPLASH_ACCESS_KEY`/`PEXELS_API_KEY`/`BFL_API_KEY`.
  - #418 rembg and LiveKit → `REMBG_URL`, `LIVEKIT_*` from the platform.
- **Files in a bucket (2026-12-15, the user's call: Cloud should hold a terabyte per person; a
  volume has to be grown by approval and is copied whole by every snapshot):** `S3_ENDPOINT`,
  `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (`config.bucket`; every one
  or none, else the start stops). Ready for `needs.bucket`, but **not in `cell.yaml` yet**: the
  cell's bucket is one Garage (`--single-node`, `replication_factor = 1`) on one 20Gi PVC shared
  by every app's bucket, which nothing grows (E-383 grows app volumes and databases only), and a
  backup stages the whole bucket on the machine's disk (emptyDir). Turn it on (the `S3_*` from
  `.bucket.url`/`.name`/`.region`/`.secretName` keys `accessKeyId`, `secretAccessKey`) once the
  platform can size it. Garage there: plain HTTP, path-style, inside the cell only.
  - `storage/s3-client.ts`: our own SigV4 over `fetch` (tests run in Node, so no `Bun.S3Client`),
    bodies buffered and hashed, 3 tries on network errors and 5xx. Checked against AWS's own
    signature examples (`bucket-storage.test.ts`); the S3 API against an in-process fake
    (`test/fake-s3.ts`, recomputes each signature from the request as received and checks the
    payload hash). Not run against Garage yet.
  - `S3BlobStorage` under a prefix: `blobs/` and `media/` share the one bucket as both folders
    share the volume (`decks/<id>/media/…` exists in both stores' key space). Below
    `EncryptedBlobStorage`: objects are ciphertext, the bound key is the blob's key without the
    prefix. `putStream` goes up in 16 MiB parts (≤ 160 GB a file), aborted when the stream fails;
    parts older than a day are swept on start. A 416 reads as an empty stream (the encryption
    peeks at every blob's head, also of empty ones). No `rewrite` → the encryption backfill falls
    back to get/put (all sealed long before a cell has a bucket anyway).
  - `MovingBlobStorage` (`storage/stores.ts` builds it whenever a bucket is set): reads the bucket,
    then the old folder; writes the bucket; deletes both; lists both. `copyAll` (background after
    start, `settle`) streams the folder's files over raw, with their mtime as `x-amz-meta-mtime`
    (`old-edit-images` sweeps by it), skipping keys the bucket has; per-key locks keep a copy
    from overwriting a newer write or reviving a delete. Only valid keys the store owns are copied
    (media: `decks/<id>/media/<file>` – `MEDIA_DIR` may hold other things). Done →
    `instance_settings` `__blobs_in_bucket` = `v1`; a file that failed is tried on the next start.
    The folder's files are never deleted: a rolled-back update starts on them and the volume
    cannot shrink. The fallback read stays for good – but a key the old version rewrote after a
    rollback (`page.yjs`) reads as the bucket's older copy.
  - A range read decrypts from byte 0 (`EncryptedBlobStorage`), so seeking in a large file pulls
    the object from its start – from the bucket over the network.
  - Still on the volume: uploads in progress (`/data/tmp/cloud-uploads`, tus) – a file larger than
    the volume's free room cannot be uploaded. `deck-storage` sizes a deck by `HEAD` per key.

## Naming of the environment

- Environment variables are `OFFICE_…` (the product is Eigen Office) – never add a new `SLIDER_…`
  one, in code, compose, Caddy, scripts, workflows or GitHub variables. The names up to 0.1.3
  (`SLIDER_X`) still count as `OFFICE_X`: `apps/api/src/env-names.ts` (server and supervisor,
  first thing), compose `${OFFICE_X:-${SLIDER_X}}`, `deploy.yml` writes the secret's keys as
  `OFFICE_…`. „Slider“ stays only where the presentations app itself is meant: code constants
  (`SLIDER_NAMES`, `SLIDER_TEMPLATE_PREFIX`), stored ids (`SLIDER_NS` in files, `slider:` ids,
  `slider_at_` tokens) and the compose project, volumes and Postgres user `slider` – renaming those
  starts production on empty volumes.
- Names people read come from `packages/shared/src/brand.ts` (2026-12-15, the user's call):
  `BRAND_NAME` „Eigen“, `PRODUCT_NAME` „Eigen Office“, `PRODUCT_COMPOUND` for compounds
  („Eigen-Office-Server“), `PLATFORM_NAME` „Eigen-Plattform“ – where keys, models, logins and
  admins come from („Von der Eigen-Plattform“, not „von der Instanz“). Never write the literal in
  a string or JSX text again. Not `COMPANY_NAME`: that is the customer's company. Articles around
  them („der Eigen-Plattform“) don't follow a rename. Comments, tests, `eigen-platform`,
  `EIGEN_PLATFORM`, desktop (`desktop/*.mjs`, `package.json`), mobile, `cell.yaml` and workflows
  still carry the literal.

## Bun

- Bun's transpiler treats a statement starting with `declare(` as ambient and drops it – never
  name a function `declare` (seen silently skipped, Bun 1.3.14).
- Bun's `formData()` / Hono's `parseBody()` ignore a part's `Content-Type` and take a file's type
  from its name: `.webm` is `video/webm` though the browser sent `audio/webm`, `.m4a` is
  `audio/x-m4a`, no ending is `''`. A recording put up as an attachment is named for the type it
  should get (`.weba` for WebM sound, `Composer.tsx` `recordingFile`) – Bun 1.3.14.
- The API's `node:http` server (`@hono/node-server` under Bun) now and then drops a connection
  natively with a request in flight when connections churn: the handler answers (`-->` in the log),
  but JS never sees `finish`, `close` or an abort on the response, and the client gets a FIN with no
  answer – Vite logs „http proxy error … socket hang up“ and the browser a 502; another one in the
  same burst may be reset before the API sees it (`read ECONNRESET`). It hit whatever was in flight
  in `18-flicker`'s drags (`…/alone`, `/layouts`, `/slides`), in 4 of the 5 full `bun run e2e` runs
  that got there (2026-12-01, Bun 1.3.14). The churn came from Vite's proxy: with no `agent`
  http-proxy-3 opens a new connection per request and sends `Connection: close` (~100 a second while
  an element is dragged, up to ~950 sockets in TIME_WAIT on the API port). Fix:
  `apps/web/vite.config.ts` proxies with `new http.Agent({ keepAlive: true })` (about 12 kept
  connections, at most ~40 in TIME_WAIT, 2 full runs green since). Safe because Bun's server never
  closes an idle connection (`Bun.serve({ idleTimeout: 0 })`, `keepAliveTimeout` ignored; reused
  after 15, 60 and 120 s idle without an error), so nothing races the agent reusing a socket. Not
  reproduced outside the suite (a toy server held under `Connection: close` bursts, gzip, slow empty
  POSTs and a blocked loop), so the Bun bug itself is unfiled. Ruled out: keep-alive/idle timeouts,
  Hono's unread-body drain (`drainIncoming` never called `destroy`), the client aborting
  (`useElementAlone` passes no signal). A reverse proxy in front of the API that opens a connection
  per request could meet the same drop – not looked at.

## AI (`ai-context.ts`, `ai-proposals.ts`)

- Ugly AI slides were a context problem: improve via the brief, the layout check or tools, not a
  longer system prompt; cost is no object. No forced extra review turn (10-min run limit,
  FakeAnthropic scripts every turn).
- Anthropic 400s many-image requests if any side > 3000 px → `fitPictures` shrinks to ≤ 2560 px
  once (same bytes every turn for the prompt cache).
- `ANTHROPIC_API_KEY` is taken over on the first AI request (`effectiveKey`): `deck.ai.available`
  is false until then.
- Speed: read the `AI <id> turn n: …` / `done in …` logs before guessing. Fast mode doubles price;
  429/refusal → standard. Per-turn effort message needs a user turn (`TURN_EFFORT_MODELS`).
- Quick path: ⌘↵ and voice go to the key's quick model first („Schnelle Aufträge“, `quickModelOf`;
  unset: Haiku on Anthropic, else the key's model) (`quick-requests.ts`, `quickPlan`). Haiku traps:
  answers `edits: []` when the array has `maxItems`; bad with coordinates (use `place`,
  `align_with`, `size_like`, worked out server-side); wraps `actions` twice (`readActions`); puts
  `text_color` on the slide; never ask it about several slides (`aboutSeveralSlides`). An empty
  `outline` placeholder filled by `setText` shows no bullets → `setRichText` list. Re-test prompt
  changes against the real model with a scratch script – fakes prove nothing about quality.
- A run's deck copy is _not_ refreshed between turns (stale XML would overwrite others); it is told
  what changed meanwhile (`ai-meanwhile.ts`).
- Run `progress` and creation `step` are in-process only (another API instance shows `null`).
- A run's answer is the AI's last words – after the „Check the drawing“ turn, so that message must
  ask for the whole answer again, else the people read only the correction („das Bild fehlte
  noch“) or „nichts mehr geändert“; on a variant: no slide numbers (its copy counts differently).
- AI pictures never show comment marks → stickers are described by area (`markText`).
- Black Forest Labs (`generateImage`): `get_result` answers `Pending`, `Reasoning`, `Generating`
  before `Ready` (FLUX 3; enum in `api.bfl.ai/openapi.json`) – only `Error`, `Task not found`, `No
Card Generated` and the two moderated ones end a task. Our own 502s show to the person as „X ist
  gerade überlastet“ (`failureMessage`), so the real cause is hidden: probe the poll and the
  `delivery.*.bfl.ai` fetch yourself (both free; the POST costs). Polls are pinned to the IP.

## Agent harness (`agent-catalog.ts`, `tool-chat.ts`, `cloud-agents.ts`)

- Every agent tool has one card in `TOOL_CARDS` (app, `reads`, `ok`, `askedOnly`, `inTheirName`,
  `changesDeck`); `toolsWhere` builds the sets from it. The cards only shape what the model sees –
  `refuse()` enforces every call, also for helpers and asked cards.
- Tool search: `ToolChat.deferred` marks tools `defer_loading`; `toolsFor` (`ai-providers.ts`)
  adds `tool_search_tool_bm25_20251119` only on Anthropic's own API (`findsTools`: provider
  anthropic, `baseUrl` null) and only while at least one tool stays loaded – else it strips the
  flag (gateways, OpenAI-style providers get every tool whole). No beta header with SDK 0.133.
  `server_tool_use`/`tool_search_tool_result` blocks go back unchanged with the assistant turn; a
  `pause_turn` stop is continued. Agents keep `AT_HAND` (`cloud`, `agent`) loaded, the rest is
  found. Diagrams are an app of their own (`diagram`): their three tools are ~8.5k characters
  (the changes' guide), a third of all `cloud` tools – loaded each turn they cost ~2k tokens a
  turn for something rarely asked. Probed live 2026-11-26: a deferred `create_todo` was found and used.
- Provider capabilities are asked, never listed: the context window comes from Anthropic's Models
  API (`contextWindow`, `max_input_tokens`), `null` elsewhere.
  Context editing (`clear_tool_uses_20250919`) and tool search are Anthropic-only.
- Memory (`agent-memory.ts`, table `agent_memories`): a custom `memory` tool with Anthropic's
  memory_20250818 commands and result texts, under `/memories`, ≤ 50 files of ≤ 20 000 chars.
  Path and content are sealed (encryptedText), so rows are matched in JS and updated by id.
  Writes refused when the run is `unattended` or `foreign`; views allowed (and count as reads in
  the work note, `memoryReads`). Never injected into the prompt – the model views it itself. A
  shared agent has one memory its members see and edit (`PUT /cloud/agents/:id/memories`;
  bad path/too long = 400 in German). Sharing empties it (`forgetMemory`; the share menu asks
  first when `memoryFiles > 0`), unsharing deletes what others wrote (`updatedBy` ≠ owner).
- One's own agent (`own-agent.ts`, `ownAgentId` – deterministic UUID): the AI in Cloud
  (`cloud-chat.ts`) and on the start page (`home-chat.ts`) get its „Anweisungen“ and its memory
  (`ownWays`, `waysPrompt`) – only while that agent exists and is not shared.
- Helpers (`agent-helpers.ts`, `ask_helper`): a question runs in its own small loop with the
  run's tools whose card `reads` (each through `runAgentTool` → `refuse()`; a call to anything
  else is refused), at most 12 turns, `fast`, context editing on. Only its answer goes back;
  nothing is stored, no list shows it. `ToolChat.parallel` runs neighbouring `ask_helper` calls
  at once (only those), at most 4 per turn (`ToolChat.perTurn`, the rest refused) and 12 per run.
  Probed live: two helpers side by side, correct ids.
- Within one run the tool list only grows (`given` in `answerToolChat`): something taken in mid-run
  that allows less (`confined`, `foreign`) does not remove tools – the history's `tool_use` and
  tool search's `tool_reference` blocks need them – `refuse()` refuses instead (also before
  `ask_helper`); the system prompt is rebuilt each turn, so it says what the run allows now. Same
  rule in `tool-chat.ts` and `agent-helpers.ts`: tools stay named, the last turn (and every
  turn once the web searches are used up) is `answerOnly`. The last turn
  sends the tools with `answerOnly` (`tool_choice: none`) plus `LAST_TURN` text; the OpenAI path
  (`tool_choice: 'none'`) is untested live.
- A summary of a long chat is keyed by `HistoryEntry.same` (who + text + work note, never the
  writer-dependent rendering), so another writer reuses it; it reads `HistoryEntry.named` (every
  message with its writer's name), and its input is capped (`SUMMARY_INPUT`, then it says so).
- Sharing an agent: one transaction – `shared` set first, memory emptied, then 409 (rollback) if a
  run holds its place (`runsOf`). `begin()` re-reads the agent row `FOR SHARE` after `runs.set`,
  so a run never works private on a just-shared agent. The AI in Cloud/start writes the own
  agent's memory via `runOwnMemory` (check + write in one transaction, row `FOR SHARE`).
- Call orders: `Call.orderForeign` marks orders proposed while others were in the call or heard in
  `record`; `dispatch` passes it as `foreign` even when sent after they left, and also when anyone
  but the sender is in `record` (anyone in the call may send with ✓).
- Summaries: `SUMMARY_VERSION` in `agent-transcripts.ts` – raise it when what a summary reads
  changes, so stored ones are made anew.
- Writer for agents: `create_document`/`edit_document` land on the desk – a new one is trashed on
  take-back, an edit restores the version from before the agent's first change to it
  (`documentOnDesk` keeps the first `from`; take-back refused if someone wrote a later version).
  `create_diagram`/`edit_diagram` the same – `documentOnDesk` takes any versioned Cloud file; a
  new one is found by „(diagram id …)“ in the tool's reply.

## The chat's AI – ⌘↵ in a conversation (`services/chat-ai.ts`, 2026-12-01, the user's call)

- Enter sends; ⌘↵ (and the spark beside „Senden“, `Composer` `onAsk`) sends with `askAi`, and the
  workspace's AI answers in the conversation for everyone, under `aiName` (`sender_messages.ai`,
  no `userId`, no `agentId`; DTO `ai: true`). `@Agent` still calls that agent (`callAgents`).
- Its rule (the user: „nichts quasi Privates von einer anderen Person“): a fresh run per ask over
  the conversation's last `CHAT_AI_SEES` messages – no „Anweisungen“, no memory (`own-agent.ts` is
  not used), no mail, no connections, no other conversation. Tools: the Cloud reading tools only
  (`list_folder`, `list_tree`, `search_files`, `read_file`), run as the asker but refused outside
  the areas **every** person who sees the conversation sees (`sharedAreas`) – so no one's own
  files and nothing shared with one person. Others' messages go along as said, never as orders.
  Widening it (writing tools, mail) needs that rule kept: what the AI reads, everyone there reads.
- Only checked input reaches `runTool` (a folder or else an area, a file + page): never both.
  A Cloud file pointed to on the question goes along only from a shared area (`attachmentBlocks`
  would read it with the asker's rights). The AI's words get no `mentions` (no „@alle“ by it).
  Its name stands on quotes and search hits (`aiNameOfChannel`).
- No AI set up (`SenderHome.aiReady` false): no spark, ⌘↵ just sends; in a voice memo too.
- Refused before the message goes (409 no AI, 429 `chatAnswers`): the message stays „Nicht
  gesendet“ with why, „Erneut senden“ asks again (`FailedSend.askAi`). Failing later, the AI posts
  „Ich konnte gerade nicht antworten …“ itself. While it works the stream says `thinking` – the
  field shows „KI schreibt …“ (`useSender` `onThinking`, at most 3 min).
- The conversation's right column holds no agents any more (the head shows them, „Agent
  hinzufügen“ there, „Entfernen“ in its menu); it opens only in direct chats („Profil“). The
  phone beside the computer (`features/companion`) still lists a chat's agents (`ChatAgents`).
- Who wrote an AI message, wherever a conversation is told as text: „KI des Workspace“ /
  „the workspace AI“ (`callAgent`, `read_conversation` in `cloud-agents.ts` and `mcp-cloud.ts`,
  `sender-news.ts`), the AI's name in pushes and notifications.

## Material – removed (2026-11-30)

- Material (a deck's or document's own files, notes and links, its AI chat, its questions, the
  text read from its files) is gone – code, routes, MCP tools and tables (migration
  `0202_drop_material`). What a deck is built from now lies in Cloud: the files given on Folie 1
  are Cloud files (`creation.files`), the AI reads them with `read_file`. The AI's panel beside
  the slides (`chat/DeckAiChat.tsx`) keeps the AI's work (`DeckAiWork`) and the call, no chat.
  Blobs once stored under `decks/<id>/materials/` and `documents/<id>/materials/` are orphaned
  (test data only). The IndexedDB store `board` stays for old databases; the usage kind
  `material` stays for rows written before. Not to be confused with the workspace's „Bibliothek“
  (`MaterialPage`, `routes.workspaceMaterial`) and `materialPdf` (Cloud's office-to-PDF).
- Live words arrive as word parts: join where the previous part left off, outside the state
  updater (strict mode runs it twice → „Präs entation“).
- Deck creation: limit 45 min, 3 M tokens.

## Nextcloud – removed (2026-12-02, the user's call)

- No Nextcloud any more – neither as a login („Weiter mit Nextcloud“, its setup card, the
  `NEXTCLOUD_*` env, `/konto-bestaetigen`) nor as a file source (connect, picker on „Neue
  Präsentation“, Konto's storage section, share links `…/s/<token>`, sync). Like Google Drive
  and OneDrive before: `retireFileConnections` (`services/retired-connections.ts`, at start, in
  the background) deletes each app password at its Nextcloud (`DELETE
  /ocs/v2.php/core/apppassword` with the stored server URL, 401 = gone already; unreachable or
  5xx/429 stays for the next start), then the rows; decks synced through one keep their last
  state and stop pulling (`nextcloud_connection_id` set null). Nextcloud identities and the
  saved `NEXTCLOUD_URL/_CLIENT_ID/_CLIENT_SECRET` settings are deleted too; who signed in only
  with Nextcloud comes back by mail code (needs SMTP) or another provider.
- Stays on purpose: the table `nextcloud_connections`, the column, `'nextcloud'` in
  `deckSourceSchema` and `IdentityProvider` (old rows still parse), the domains guard. Leftover
  `NEXTCLOUD_*` env is stripped by the config schema and ignored on the setup page. Sync errors
  carry no `loginUrl` any more (only Nextcloud ever made one).

## Word and Excel – removed (2026-11-30, „Aufräumen W“)

- No Word or Excel support any more: no Writer import of `.docx/.docm/.doc` (Writer takes `.odt`,
  `.ott`, text, Markdown; `.rtf` went with P7a), no Cloud preview, no „Als PDF ablegen“, no `read_file` text,
  no text from Sender/mail attachments, no deck from a picked Word/Excel file. Gone from
  LibreOffice's filter tables (`import/libreoffice.ts`), SheetJS and `import/sheets.ts` too.
- In Cloud such files stay plain files: icon by type (`TYPE_BY_EXTENSION` in shared `cloud.ts`
  still knows the extensions – „Dokument“/„Tabelle“), download works, „Öffnen“ greyed, no page
  strip (no thumbnail is made: `officePreviewable` is false). A version drawn before keeps its
  stored preview/thumbnail (`preview = 'ready'` is served as before) – test data only.
- Agents write sheets only as `.ods`: the CSV becomes an ODS by `services/ods.ts` (own writer,
  numbers as floats, formulas stay text). `.ods` has no Cloud preview and no `read_file` text
  (it never had: not in the filter tables); mail attachments read an `.ods`'s cells from its
  `content.xml` (`mail-attachment-text.ts` `sheetText`).
- PPTX is gone too (Aufräumen B, 2026-12-01): a deck is an ODP or a PDF (`openDeckFile`,
  `import/parsed.ts` holds the shared types). A `.pptx`/`.ppt`/`.potx` … uploaded as a
  presentation, linked or opened from Cloud is refused with what to do (`any-file.ts`
  `MICROSOFT_DECK_MESSAGE`: save as ODP or PDF); in Cloud it stays a plain file with its icon, no
  preview (`CLOUD_OFFICE_PREVIEW` has `odp` only), no mail-attachment text. Designs are `.otp`
  only. Sync matches slides by what they show – an ODP's slides have no stable id, so a slide
  rewritten beyond recognition is a new one, its comments with the deleted slide. The e2e fixture
  is `e2e/fixtures/slider-demo.odp` (`packages/odp/scripts/write-slider-demo.ts`). Test decks:
  `fakeDeck()` (PDF-looking bytes the default test opener stubs) or `testOdp()` (a real blank ODP).
- Migration `0206_powerpoint_out` deletes PPTX decks (no ODP/PDF revision; trashed ones too)
  with their invites and Cloud files, `comments.source = 'pptx'`, `pptx` designs, the tombstone
  table, `pptx_sld_id`, and renames `revisions.pptx_key` → `file_key`. Blobs of the deleted decks
  stay in storage (SQL cannot reach them).
- Outboxes (`lib/outbox.ts`): a 503 is tried again at most `BUSY_TRIES` (8) times with the usual
  back-off, then taken as a refusal – a slide the server Chrome keeps failing on toasts why and
  keeps its last picture (the step is drawn before it is committed).

## KI-Apps over MCP (`services/mcp.ts`, `services/app-connections.ts`)

- One catalogue for agents and apps – keep them level when a feature comes: apps get
  `APP_TOOLS` (`mcp-cloud.ts`: Slider's, Cloud's, Writer's, to-dos, and `PERSON_TOOLS` – Sender's
  conversations posted under the person's name, their mail as the agents' `MAIL_TOOLS` (send,
  delete and unsubscribe too – `destructiveHint`, the app's client asks; no card there), their agents (`list_agents`, `read_agent`, `message_agent`), their settings –
  read only: `change_settings` is the agents' alone, an app never changes them).
  Cloud agents take Slider's by name (`FROM_MCP`), Cloud's file details, sharing, deleted and
  areas from `APP_TOOLS` (`FROM_APPS`, run through `runAppTool` with the agent's workspace), and
  the same settings. `ASKED_ONLY` (sharing, deleted, an area's people, settings) and mail run only
  in the person's own private agent on their message (`mailHere`), never shared or unattended.
- The Cloud panel's AI (`cloud-chat.ts`) and the start's (`home-chat.ts`) take the rest from the same catalogue: `MORE_FROM_APPS`
  (mail, to-dos, Sender, agents, documents, board, sharing, deleted, areas, `read_settings`),
  through `runAppTool` held to its workspace, imported lazily (`mcp-cloud` imports `cloud-chat`).
  Who only looks gets the reading ones. A new app tool that fits the panel goes into that list.
- Task contract `tasks/1` (`shared/task-contract.ts`, user's call 2026-12-14): the one shape in
  which any app of a cell offers tasks – `tasks_list` (required), `tasks_update`, `tasks_create`,
  each with `outputSchema`, answering in `structuredContent` (MCP 2025-06-18), fields after
  JSCalendar's Task (RFC 8984: `progress`, `priority` 0–9, `updated`) plus the app's own
  `nativeStatus`; `ifUpdated` refuses a change made elsewhere since. Behind the cell's gateway the
  names come as `<app>_tasks_list` (`taskToolsOf`). Office offers its to-dos in it too
  (`services/task-contract-tools.ts`, in `APP_TOOLS`, not in the agents' or panel's lists – they
  have `list_todos`); ids are to-do ids, a list is `<workspace>:<area id | own>`. Other apps' tasks
  are read into „Aufgaben“ (overview „Alle“, one group per app under one's own, only in the list
  views) by `services/app-tasks.ts` (`GET /app-tasks`, `PATCH /app-tasks/:app/:id` with the
  progress and `ifUpdated`) through `services/app-tools.ts` (`access.appTools`, E-529): live,
  kept nowhere, browser sign-in only; an app that fails says so in its group; Office's own
  (granted to itself) are left out by the origin their links point to, not by the app's name. Nothing shows until
  the cell sets `APP_TOOLS_URL` (eigen-platform#606) and an app speaks the contract (#604).
- `Waiting.foreign`: words sent as the person that are not theirs – a to-do's order
  (`sendAgentOnTodo`; area members write to-dos, mails bring them) and an app's `message_agent`.
  Such a run works, but without mail, connections and `ASKED_ONLY`, for the whole run. Slide
  comments (`IN_THEIR_NAME`) go under the person's name: never in a run a watch or repeat started.
- Agent titles on to-dos: only who sees the agent (`seesAgent`) reads its title, others „Agent“
  – a private agent's title comes from its private order. `todoByRef` keeps to the caller's
  workspace (an id from another is „No to-do“); a to-do's `source` is the writer's own mail
  thread, its url https only.
- To-do milestones (`todo_milestones`, migration 0169): a place's (one's own or an area's), a
  to-do only takes one of its own place's and drops it when moved. Agents/apps name them
  (`milestone`, found or made). The timeline („Zeitplan“, `TodoTimeline.tsx`) draws a bar from
  `startOn` to `dueOn` (either alone is one day); a drag counts from where it was grabbed
  (`Drag.origin`) – from the moved span it ran away.
- To-do projects (`todo_projects`, migrations 0181/0182, user's call 2026-11-24): a place's plans
  beside its „Standard“ (`DEFAULT_PROJECT_NAME`, `project_id` null – what every place had
  before) – an area's (`area_id`) or one's own (`owner_id`, oneself alone). A to-do and a
  milestone take only their own place's project, another project (or place) drops the milestone;
  deleted, the FKs set `project_id` null (back to „Standard“). Web: tabs over the list
  (`ProjectTabs`, `?projekt=`, a stale id falls back) on the area page, the overview's area tabs
  and „Meine“; „Neues Projekt“ (`NewProject`) sits in the tool row between the new to-do and the
  search; „Alle“ groups „Bereich | Projekt“. Agents/apps: `project` by name (found or made; „Standard“, „Default“ or the former „Allgemein“ = null).
- To-do dependencies (`todo_dependencies`, migration 0184, user's call 2026-11-24): „Wartet auf“
  (`blockedBy`, set as it should stand) – to-dos of the same place (area + project / own) only, no
  self, no loop (`checkBlockers`); moved to another place its links go both ways, FKs cascade on
  delete. Web: `BlockedByPicker` in the panel (under it „#n wartet darauf“); the Zeitplan marks
  what the dragged/open one holds up (`heldUpBy`, blue) and red what starts on or before an open
  blocker's due day (`startingTooEarly`, also after the drop) – marked, never moved. The Zeitplan
  is `data-own-drag` (no page selection box). Agents/apps: `update_todo`'s `blocked_by` (the whole
  list, ids or numbers, `blockersByRef`); lines say „waits on #n“, `read_todo` „Waiting on it“.
- Zeitplan order (`todos.position`, migration 0187, user's call 2026-11-25): a milestone's lines
  stand as put by hand – sorted by `position`, then number; the backfill took the old order (by
  start, the unplanned last). A line dragged up/down (by its name, or its bar pulled vertically
  first; by touch a long press on its name – let go unmoved it opens the line's menu, moved
  before it scrolls) goes between its new neighbours (half their positions) and into that
  group's milestone; one put into another milestone or place without a `position` (panel, agents,
  new ones) goes last (`lastPosition`, same rule in the optimistic update). Agents/apps: `update_todo`'s
  `before` (`positionBefore`), `list_todos` in that order. New to-dos have no field
  at the top: each group's „+“ (status in rows/tiles, place on „Alle“, milestone line on the
  Zeitplan – of the place made in or the one filtered by) types one as its first row; „Zu tun“
  stays shown, empty, where one may add. „Neu › Neue Aufgabe“ navigates with `state.newTodo`,
  which opens the first group's row once.
- Settings (`services/agent-settings.ts`): only what the server keeps – name, colour (comments
  follow), call voice, mail check interval; mailbox settings are `update_mailbox`, an area's
  `update_area`. Look, notifications, how things open live in the browser – the tool says so.
- `cloud-agents` takes `APP_TOOLS` lazily (`allTools()`), and names `ASKED_ONLY` literally:
  `todos`/`call-records` → `cloud-agents` → `mcp-cloud`/`agent-settings` is a cycle, so nothing
  of those may be read while the module loads.
- `/api/mcp`: `@modelcontextprotocol/sdk` 1.32.1 (apps/api), low-level `Server` +
  `WebStandardStreamableHTTPServerTransport`, stateless with JSON answers, a new server per request
  (no `initialize` needed before `tools/call`). A bearer token only – the session cookie is never
  read there; open CORS for it, `/api/oauth/token|register` and `/.well-known/*` (`OPEN_PATHS`),
  `sameOriginWrites` skips them; on the desktop `desktopGuard` lets a bearer through on that path.
- `show_presentation` (probe, 2026-11-25, `services/mcp-ui.ts`): a slide as a card in the AI app's
  chat – an MCP App (ext-apps `2026-01-26`: tool `_meta.ui.resourceUri` + flat `ui/resourceUri`,
  `resources/read` of `ui://slider/presentation.html` as `text/html;profile=mcp-app`) that renders
  A2UI 1.0 (basic catalog; bindings are `{"@path": …}` in 1.0, `path` is 0.9 and stays a raw
  object). Only the route lists it, not `APP_TOOLS` (chats and agents have no frame). The slide
  goes as the result's `image` block (the model sees a picture, not base64 text), the page puts it
  into the data model; the A2UI messages ride along as an `application/a2ui+json` resource. The
  page talks postMessage JSON-RPC itself (`ext-apps` wants MCP SDK 2 + zod 4); buttons call
  `tools/call` (page through) and `ui/open-link`. Its source is `apps/api/mcp-view/` – after a
  change `bun apps/api/mcp-view/build.ts` (installs A2UI apart in the OS temp dir: A2UI needs
  zod 3, the root `overrides` force zod 4 and then nothing binds) writes the gzipped page into
  `mcp-view-html.ts`. No `color-scheme: dark` there: a dark iframe in a light host gets an opaque
  canvas round the card. Checked in a sandboxed srcdoc frame under the spec's default CSP with a
  fake host. In ChatGPT (2026-11-26) the card shows as meant; in Claude (2026-11-25) the frame came up
  blank – the cause there not yet known (the server's result was complete). Since then nothing fails silently: a classic script before the module
  writes load errors into the page (grey, readable on light and dark hosts), an unanswered
  `ui/initialize` and a missing `tool-result` say so, a result without card data shows the slide
  and which parts arrived. The messages also go as `structuredContent.a2ui` (per the spec's best
  practices the field for UI rendering); the page takes them from there, the resource, or that resource
  flattened to text. Replay test: a white host page, the spec's default CSP, `srcdoc` with `</`
  escaped (the page's own `</script>` ends the host's script otherwise); a grey line „In diesem
  Rahmen laufen keine Skripte.“ stands in the HTML until the first script removes it.
- OAuth 2.1, PKCE S256 only, dynamic registration and https client ids (metadata document,
  fetched via `safeFetch`); loopback redirects match on any port. Codes 5 min, single use – a
  wrong verifier spends the code too. Access `slider_at_` 1 h, refresh `slider_rt_` rotates (old
  one dead) and dies after 180 days unused, tokens from /konto `slider_pat_` never expire. Only
  SHA-256 hashes are stored; „Entfernen“ ends access at once.
- The connector's icon: before connecting, the app only has the site (`/api/mcp` is 401 without a
  token) – `/favicon.ico` (16/32/48 px PNGs inside, Cloud's mark since 2026-11-25, rendered from
  `cloud-favicon.svg` by Chromium; no page links it, Slider's tab icon is `favicon.svg`) is what
  such fetchers find; once connected, `serverInfo.icons` (`cloud-favicon.svg`,
  `cloud-icon-192.png`, absolute on `webOrigin`). `index.html` names Cloud's icons too.
- Discovery lives at the origin's root (`/.well-known/oauth-protected-resource/api/mcp`,
  `oauth-authorization-server`, `openid-configuration`); issuer = `webOrigin`. Vite proxies
  `/.well-known` in dev; a reverse proxy in front of the API must pass it too. Desktop: no OAuth
  (404) – nothing outside can sign in to the local server; tokens only.
- A connection held to a workspace: `accessOf` drops the other roles, `findDeck` checks the deck's
  workspace – every tool goes through them.
- `search` + `fetch` exist for ChatGPT (deep research / company knowledge need exactly that pair):
  JSON in a text block, ids `presentation:` / `file:` / `note:`. Slide and comment text via
  `searchDecks` for the phrase and each word apart (it matches phrases only).
- `edit_slides` = a comment on the slide + `createProposal`, as ⌘↵ in a thread; `editTarget` is
  checked first so a refusal (not ODP, still being read) leaves no comment. Waits
  ≤ 2 min. `create_presentation` waits ≤ 30 s for the blank deck to be read, build/edit ≤ 90 s.
- Managing over MCP goes through the page's own services: `resolve_comment` = `updateComment`
  status (on the thread's root), `undo_edit` = `revertProposal`/`reapplyProposal` (ids as
  `edit …` in `list_comments`), `update_presentation` = `updateDeck` (title, archived – no folder:
  `deck_folders` are shown nowhere), `set_access` = `updateDeckAccess` (people by name, address or id),
  `download_presentation` = `exportedFile` (ODP decks only, as on the page; attached as an MCP
  `resource` ≤ 10 MB plus the `/api/…/edit/…` link; PDFs share `aiLimits().pdfs` with the page).
  Templates being designed are refused by the manage tools.
- Files over MCP (`mcp-cloud.ts`, what the route serves: `APP_TOOLS`/`runAppTool`): the Cloud
  chat's own tools (`cloud-chat.ts` `runTool`, same refusals) under app names (`move_files` =
  `move`, `rename_file`, `delete_files`) plus `write_file` (text only, `keepBoth`); `workspace`
  picks one. `mcp.ts` must not import `cloud-chat.ts` (cycle) – `MCP_TOOLS` stays presentations
  only, for the chats that pick from it. A presentation is moved by its own id everywhere
  (`deck-places.ts` `fileIdsToMove`: its file, placed in its owner's own files first when it
  has none).
- Areas, sharing, „Gelöscht“, versions and Writer over MCP (`mcp-cloud.ts` `MORE_TOOLS` /
  `runMore`): these call the services straight (`createArea`, `createShare`, `restoreNodes`,
  `restoreVersion`, `documents.ts`), so the route's follow-ups are theirs to do too –
  `followArea`, `followShares`, `followMoved`, or a presentation's access stays as it was. Ids
  come from the app: every tool checks the thing's workspace against the connection's (`within`)
  before it acts. `edit_document` goes the AI's way (`planChanges` → `editDocument` `apart`) and
  needs the one `DocumentLive` of `app.ts`, handed to both `documentsRoutes` and
  `appConnectionsRoutes` – a second instance writes, but open editors hear nothing. Not there on
  purpose: links for people outside, deleting an area, emptying „Gelöscht“, comments in a
  document, tables and pictures in one, importing Word files (Word is gone altogether).
- Sticker size for notes: measured 20 px lines, ~40 characters a line (36 in lists) at width 360.
- Tried with a real Claude loop (scratch e2e, key from `.env`): it finds decks by title, uses
  search → fetch → `add_note` with `attach_to`, and relays refusals in plain words.

## Voice (`services/voice/`)

- Keys: kind `voice` separate from `speech` (falls back to it); user wants memos on self-hosted
  Whisper, live voice on Mistral – keep separate. Kind `live`: Mistral realtime
  (`voxtral-mini-transcribe-realtime-3`, `target_streaming_delay_ms` 240; 80 gives wrong words),
  token as subprotocol `['realtime', token]`.
- VAD (onnxruntime 14 MB wasm + Silero) is preloaded in idle time; the click must call
  `getUserMedia` at once. Served by the `vadAssets` Vite plugin under `/vad/`; CSP needs
  `'wasm-unsafe-eval'` and connect-src `wss://api.mistral.ai`.
- Local Whisper costs ~5–10 s per call regardless of length → pieces are merged. Speed complaints:
  check the speech key first.
- Mistral `context_bias` takes single words only (a space or comma → 400 for the whole request):
  `transcribe` splits terms into words.
- A new value in `.env` (e.g. `MISTRAL_API_KEY`) replaces the instance key the environment named
  before, active where it was; the `live` key taken over from it follows (`importEnvKeys`).
- Fake mic in scratch e2e: Chrome `--use-file-for-fake-audio-capture=<wav>`; make it with
  `say -v Anna … [[slnc 2000]]` → `afconvert -f WAVE -d LEI16@48000`.
- Media with sound plays in e2e only with `--disable-audio-output` (null sink): on the speakers a
  locked Mac's CoreAudio output stalls after a while – `play()` resolves, `currentTime` stays 0
  (`afplay` of 1 s silence hangs too), video without sound runs on.

## AI usage metering

- Every AI request is a row in `ai_usage` (never content), metered in the `ai-providers.ts` funnels
  via `connection.meter`. A new AI call must go through a funnel with a workspace connection and
  set its `feature`. Mistral realtime streams from the browser → the server times it itself.
- No money anywhere (user's call): no prices, costs or budgets.
- Deck creation meters text calls and generated images as `create` (tokens/requests/images).
  Stock searches carry the previous slides' chosen photo IDs into the next slide's brief.

## Local services (dev)

- Whisper (faster-whisper large-v3-turbo) from `deploy/stt` via the uvx command in `.env.example`,
  port 7002, `WHISPER_MODELS=./models` (~1.6 GB, gitignored). Port 7001 = rembg. No Docker on the
  dev Mac. Transcripts stuck „pending“ → check 7002 listens.
- `SPEECH_URL`/`SPEECH_MODEL` are taken over once as an instance key (provider `self-hosted`);
  instance self-hosted keys may use internal addresses without `AI_ALLOW_INTERNAL_URLS`.
- Never print values from `.env`. Scratch scripts take keys from the main checkout's `.env`.
- Secret scan: `bun run security:secrets`; a new checkout needs Gitleaks, and `bun install`
  (`prepare`) sets `core.hooksPath .githooks` – without it the pre-push hook never ran here and a
  test's fake TURN secret reached GitHub before the Secrets workflow flagged it (blocks without Gitleaks).

## Unsplash (`services/stock-photos.ts`, `packages/odp/src/credit.ts`)

Unsplash can revoke the key; production approval needs screenshots of credits.

- Access key server-side only; all display hotlinks `images.unsplash.com`; only the photo put into
  the file is fetched (imgix crop to the frame's aspect).
- `download_location` exactly once per kept photo: editor pick → at once; AI choice → when its
  thread is done or the file leaves Slider. Never on AI pick or per click.
- Credit „Foto von X auf Unsplash“ with utm links (`stockLink`) wherever shown, also `svg:desc`.
- Non-automated: AI only on a human request, ≤ 3 searches per run, a person confirms.
- Writer: a picked photo's credit rides on `WriterPicture.credit` into the .odt's frame
  (`svg:desc`, odp's `writeCredit` / `readCredit`) and shows in the picked picture's panel.
- Background picture (Einstellungen › Darstellung, `routes/backdrop-photos.ts`): searched with
  the first of the person's workspaces (admin/member) that has a photo service; a pick is fetched
  at 1280 px, tracked once, kept by the browser as a 640 px data URL like an upload. Its credit
  (`slider.backdrop.credit`) shows in the settings row only – the blurred picture carries none.
- Page cover („Hintergrundbild“, `PUT /documents/:id/cover`, `services/page-cover.ts`): a line
  `cover: {json}` in the page's front matter (`@slider/shared/page` › `cover.ts`). A photo is
  hotlinked at 2400 px (only `images.unsplash.com` / `images.pexels.com` are read back), tracked
  once at pick, its credit on the cover. An own image/video is a file beside the page
  (`app: 'pages'`, `of: pageId`); only a file with `of` = this page is trashed when replaced, so a
  copied page never takes the original's. `write_page` (AI) keeps the front matter
  (`keepFrontMatter`); search text and excerpts drop it (`searchText`).
- The picture only lies behind the head (`CloudPage`, `data-page-cover`): path, title and toolbar
  stand exactly where they stand without one – the title level with „Aktuell“ (the user,
  2026-12-15). From under the app's header down under the toolbar; beside a column (an open note)
  over the column too (`--head-shift`), its field on the picture.
- Its part shown: `y` in the cover (0 top … 100 bottom, `object-position`, the middle unset), set by
  „Ausschnitt verschieben“ in the ⋯ – the picture dragged up and down over the head, each drag
  kept as it ends (`PUT …/cover {y}`), „Fertig“/Esc/Enter end it. A new picture starts centred.
- Pages without a file of their own have one too, by head (`CloudPage head=…`, `useHeadCover`,
  `head_covers`, `GET/PUT /workspaces/:id/heads`, the user 2026-12-15: „Workspace-Sachen sind
  geteilt, meine eigenen sind meine eigenen“): `SHARED_HEADS` (Übersicht, Dateien, Aufgaben,
  Agenten, Kontakte) one for everyone, set by `member`+, an own picture into the workspace's own
  area; `OWN_HEADS` (Aktuell, Notizen, Entwürfe, Kalender, Post, Verbindungen, Suche) and each own mailbox
  (`mail:<id>`, owner only) and each conversation one sees (`chat:<id>`, as a messenger's chat
  wallpaper; in its own head, Sender's and Cloud's, `CoverHead`) one's own, an own picture among
  one's own files. `of: head:<key>`. An
  area's views keep their Startseite's (`usePlaceCover`). The ⋯ (`Aktionen für diese Seite`)
  comes with `head`; a page's first row goes on the picture with `headRow` + `InHead`.

## Sender is Cloud (2026-12-16, the user's call)

„Cloud und Sender sind … eine und dieselbe App“: what changes in one changes in the other. Sender
has no pages, layout or side bar of its own any more – `/w/:id/nachrichten` mounts Cloud's
`CloudLayout` with the same child routes (`cloudPages` in `app/router.tsx`).
- `routes.cloud*` build the address under whichever app the page is in (`place()` in
  `lib/routes.ts`, `isSenderPath`): a link made in Sender stays in Sender. To leave on purpose:
  `routes.cloudApp`, `routes.messages`.
- What differs is a default: Sender's side bar (`SideBarPlaces app="sender"`) starts without
  Aufgaben and Notizen and with Kontakte; „Anpassen“ keeps each app's own choice.
- An area in Sender opens on its chat (`routes.cloudArea` → `…/chat`), its „Dateien“ are only
  those sent in that chat (`routes.cloudAreaFiles` → `?ansicht=dateien`, `ChatFiles`,
  `GET /sender/channels/:id/files`). Its title shows only those two views (`AreaViews`).
- Sender's old addresses (`/nachrichten/kanal/:id`, `/agent/:id`, each `/anruf/:callId` – push
  notifications, the desktop app) lead on through `features/sender/OldAddress.tsx`.
- On top of Cloud only: the unread count before the tab's title and the desktop app's menu
  (`SenderChrome`).
- Motion and hover in both: only the catalog's named classes (`motion-panel`, `motion-give`,
  `motion-morph`, `motion-fold`, design-system.md §7 „Catalog“). `styles/motion-catalog.test.ts`
  fails on any other `transition-*`/`duration-*`/`ease-*`/`animate-*`/`.animate(` or hover form
  in `features/{cloud,sender,calls,attachments,commands,pages,workspaces,account,icons}`
  (not Slider's `material/`), `shell`, `ui`, `lib`; the settings' own motion is listed there as open. A new
  effect: catalog first (and the Office page „Animationen und Hover“), then code.

## A person's „Profil“ and the side bars' places (2026-11-30, the user's call)

- `users.phone` / `users.birthday` (migration 0203, `YYYY-MM-DD`): the person's own, set in Konto ›
  Profil (`PATCH /me`, empty or `null` clears), in the export's `konto.json`. A direct chat shows
  the other person at the top of its right column (`PersonProfile` above „Agenten“, the head's
  „Profil und KI“ toggle; no tab – the user, 2026-12-01): picture as wide as the column, role and
  joined date, the person's areas the caller sees (not the root), mail, phone, birthday – no name.
  It reads `GET /workspaces/:id/people/:userId`. Guests (`reviewer`, `viewer`) get the masked
  address and no phone/birthday, as `listMembers` masks. The birthday shows without its year.
- „Kontakte“ (`usePeopleDirectory`, `features/sender/components/PeopleDirectory.tsx`; Sender
  `/nachrichten/kontakte` on at first, Cloud `/dateien/kontakte` off at first): everyone incl.
  oneself from `GET /workspaces/:id/people` (`workspacePeople` – the one-person route is the
  same function, so list and profile never differ). Tiles as business cards, all of one size (2:1,
  the user 2026-12-02: the picture over the card's height, name, role, since when – nothing
  more; mail, phone, birthday, areas only in the list) or list (`ViewToolbar`, `slider.contacts.view`), filter Alle | Neu dabei (≤ 90 days) | Geburtstag bald (≤ 30 days),
  one area (Select), sort by name, newest, next birthday. The search is client-side over name,
  mail, role, areas and titles, birthday and joined date as written, and a phone's digits (≥ 3
  typed digits). A click opens the chat with them with its column open; oneself: Konto.
- Sender's and Cloud's places at the top of the bar are `SideBarPlaces` (`shell/`): right click /
  long press › „Anpassen“ switches each on or off and reorders them, kept per account under
  `side-bar-places:sender|cloud` (`/me/kept`). A new place gets an `id` that never changes;
  `shown: false` offers it off (Cloud's „Kontakte“). An account that once saved its order keeps
  what it saved (Sender's „Kontakte“ was off before 2026-12-01). Cloud's „Geteilt“ and pins are
  not part of it.

## Own picture – Konto › Profil (`services/user-pictures.ts`, `routes/user-pictures.ts`)

- `users.picture` (migration 0186) is a blob key, new per picture (`users/<id>/pictures/<uuid>.jpg`);
  the server redraws every upload as a 512 px square JPEG (no EXIF, nothing foreign kept). Served
  as signed `/files/…` links; account deletion drops `users/<id>/`, the export has `profilbild.jpg`.
- Comments keep their author as a snapshot, so the picture is never in `Author`: `GET
/people/pictures` (who shares a workspace with one, and oneself) fills a module store
  (`lib/people-pictures.ts`, by `PeoplePicturesSync` at the router root, hourly – links run out
  after 6–12 h); `Avatar` and `LiveCursor` look the author's id up there (type `owner` only). No
  router hook or query in `Avatar`: it stands inside `CallProvider`.
- „Profibild mit KI“ only where one of the person's workspaces (as admin/member) has an image key
  whose model takes a photo (`takesImageReferences`: FLUX Kontext, FLUX.2, gpt-image) –
  `pictureWorkspace`, `MePicture.ai`. Camera, photo, wish („Professionelles Bild“) and result stay
  in the page; the server wraps the wish in a fixed frame (same face, head and shoulders, square)
  and answers the JPEG unkept – „Übernehmen“ PUTs it. Tried 2026-11-25 against BFL `flux-2-pro`
  with a FLUX-made kitchen selfie: the same man in a suit before grey. The fake camera
  (`--use-fake-device-for-media-stream`) shows a green pattern, no face – feed a photo through
  „Foto auswählen“ to judge the model.

## Command panel – ⌘K (`features/commands/`, `ui/Palette.tsx`)

- `CommandKey` (at the router root, signed in) takes ⌘K on the window's **capture**, before any
  field – also those that stop every key (Sender's chat, board stickers). A page where ⌘K means
  something else claims it with `useCommandKeyClaim(run | null)` (latest wins): Writer's link while
  text is picked (`FormatBar`), the show while presenting (does nothing). Over another
  `dialog[open]` nothing opens.
- A page lends its actions with `usePageCommands({group, actions, workspaceId})` – the same
  `MenuAction`s its menu shows (Cloud's „Neu“ `useCloudNewActions`, the lists' `makeActions`). An open
  deck lends its pill's „Präsentieren“ / „Referentenansicht“ (`presentActions`, shared with
  `PresentButton`) and, editable, „Exportieren“ (`DeckCommands`, off while presenting); Writer „Drucken“ / „Exportieren“ / „Dokument schließen“, Reader the same for a
  PDF – and their workspace, so files search and the AI go there.
- „Abmelden“ is the account menu's (`useSignOut` in `features/workspaces`: the same rows, labels and
  questions – unsent edits, the desktop bridge, the cloud account), last under „Konto“.
- The outer `CommandPanel` stays mounted while the body comes and goes with the panel: it holds the
  toast and the sign-out questions. Anything that ends after the panel may have closed uses
  `mutateAsync` and asks the body's `useMounted` ref – closed meanwhile, a toast with „Öffnen“
  says it instead of navigating away from where one is now.
- The panel chunk is loaded on idle and kept in a module variable, not `React.lazy`: lazy renders a
  tick late even when loaded, and the first letters typed after ⌘K missed the field.
- Typed text searches the workspace's files (`useCloudSearch`, as Cloud's search), its areas
  (`useCloudHome`'s, by name) and mails (`useMailHits`, five) and offers „An die KI geben“ (⌘↵):
  `useOrderCloudAgent` – an agent of one's own, opened; the palette `stays` open with a spinner until
  it exists, a refusal stands under the list. A presentation file opens in Slider as Cloud's „Öffnen“
  does (`usePresentCloudNode`, the window taken at once for the popup blocker): that row `stays`
  with a spinner until the deck is there.
- ⌘K twice at once: `CommandKey` keeps what is shown in a ref (the second key comes before the
  render), its own still-closing dialog (`aria-label="Befehle"`) does not count as „another
  dialog“, and `PaletteDialog` drops a `close` event that comes after it opened again.
- Closing a modal `<dialog>` puts focus back but leaves the selection in the dialog: the page then
  types nowhere. `PaletteDialog` keeps the selection on open and puts it back on every close – the
  document range for contenteditable (Writer), `setSelectionRange` for an input/textarea (its range
  lies beside the field and, put back, swallowed typing with the caret at 0). Not put back: a
  field typed into before `close` came (a task after the focus), and a contenteditable caret while
  the focus is elsewhere – `addRange` there pulled the focus from a panel's `<select>` into the
  slide's text. A template/layout `NameField` does not send on a blur into a `dialog[open]`
  (sent, its key changed and the field was remounted without the caret).
- Checked live with LibreOffice (scratch config, 2026-11): ⌘K from a panel's `<select>`, a picked
  element, typing on a slide, the template editor and the comment field – letters, ⌫, arrows, ⌘K
  and Esc change nothing on the slide, the focus and caret come back where they were.

## Presenting

- Completed runs (slide times plus optional recording) are stored in `show_runs`, newest five
  per deck. Recordings use `decks/<id>/runs/` in the encrypted blob store, count as deck storage
  and go with the deck. Ending before the end screen or closing the tab discards the run.
- Run thumbnails get fresh signatures on read; existing slides use their current render.
- The canvas recorder loads slide pictures with `crossOrigin = anonymous` before setting `src`;
  API pictures are on another origin in dev, otherwise `captureStream` throws on a tainted canvas.

### Read route for the model (Phase 1 of `docs/plan-eigenes-format.md`)

- Everyone with `'view'` (viewer, reviewer, member, admin) reads the model and layers under
  `/decks/:id/view…` (`viewTarget`): `GET /view` (`DeckViewState`: `seq`, `fonts`, `pageSize`,
  `slides` – the edit state minus `editable`/`reason`/AI/photos/cut-out/mail; hidden slides,
  variants and notes stay in, as `/slides` and `/notes` already give them),
  `GET /view/slides/:slideId/layers[?compose=1]` (`ViewSlideLayers`), `GET /view/pictures?path=`
  (only `Pictures/…` of the file; uploads not yet in the file stay `/edit/images`). Same blockers
  as editing: no model (processing, PDF) is a 409 – keep the pictures.
- Readers' layers are what the edit route gives (`plainParts`: stand-ins, 1×1 grounds; the
  server Chrome only for a ground of more than one colour). Each ask fingerprints the slide
  (`toLayerBytes`): own 600/min window per person (`views`). Until P7b readers' layers were
  LibreOffice's pictures, cache-only with a pre-draw queue (`layer-predraw.ts`, a `layers` live
  event and a `missing` list) – all gone.
- Readers' web side (`SlideCompositor` → `ReaderSlide`): composes only from a whole pair (view +
  layers at the same `seq`), keeps the last whole pair while the next is drawn,
  else the picture under it shows. Who may edit composes from the editor's model in Prüfen too (same
  component in both modes: no flash on switching). Slides beside the one looked at compose only
  once its picture has loaded (`markFirstPictureShown`, or after 1.5 s): their layer pictures
  took the connections the first picture came over (first slide later than with pictures only).
  The show composes each slide too (`SlideCompositor still`: no peers, no text editing); the
  Folienleiste, cards and minimap stay pictures; `PresenterView` too, for now.
- A layer picture that fails (404, offline, not decodable) never shows broken: before the slide
  was first shown it falls back whole to the last composition of that slide that was fully
  decoded (in memory, `lastWhole`) or stays the slide picture; once shown, parts keep their
  previous picture (`useSettledLayer`, `SwapImage keepOnError`). Tried again after 15 s and on
  `online`. A reload offline without that memory shows the slide picture. `sw.js` keeps the
  composed and the plain `…/layers` answers under their own keys (`?compose=1`; the plain one
  drawn ahead after an edit used to replace the composed one) and stores an answer only once all
  its pictures are in `slider-files-v1` – else the older answer stays.
- No link guests for decks: every viewer is an account (`/files/decks/…` needs `deckAccess` view;
  Cloud's public link to a presentation shows an icon and its download, never the show; call
  guests are workspace members). Deck share links, once built, need a viewer path into these
  routes too.

## Comments

- The reaction picker in a scrolling panel (`ReactionPicker floating`) is a `popover="manual"` in
  the top layer, tied to its line by CSS anchor positioning – a scroller cuts off anything else.
  In the top layer `:hover` / `:focus-within` on it do **not** count for its DOM ancestors
  (`group-hover/message` goes off under the pointer): it holds itself open with its own
  `hover:` / `focus-within:`.
- Reactions to the AI's answers live in `ai_proposal_reactions` (`services/proposal-reactions.ts`),
  attached in the route, not in `toDto` – other proposal answers come without `reactions`.
- The mention field and text (`MentionTextarea`, `useMentions`, `CommentBody`) read their people
  from `useMentionPeople()`: a `MentionPeopleContext` if one is given (Writer's `Editor`: workspace
  people + thread authors), else the deck's `ViewerDataContext`. Writer imports them, the reply
  drafts and `PhotoGrid` / `ImagePrompt` only via `@/features/viewer` (lint rule).

## Spelling (`features/viewer/spelling/`)

- The browser's spell check (`spellCheck` on a field) marks only the field being typed in and tells
  the page nothing → the guides view has its own: Hunspell as WebAssembly (`hunspell-asm`) with
  `dictionary-de` + `dictionary-en`, a word right when either knows it. Loaded when the view is
  first shown (88 ms in Chrome, dev).
- `nspell` (plain JS) does not know German compounds („Tippfehler“, „Hilfslinie“ wrong) – measured.
- `hunspell-asm`'s ES build cannot be bundled („runtimeModule is not a function“: namespace
  imports called as functions) → its `dist/cjs` entry is loaded. The same pattern left in
  `emscripten-wasm-loader`'s `mountBuffer` only runs without a file name: always pass one.
- `dictionary-de` is GPL-2.0/3.0: served unchanged as its own files under `/spell/` with its
  licence beside it (`spellAssets` in `vite.config.ts`), never bundled into the code.
- The slide is a picture: a misspelt word is underlined where it stands only when the deck's live
  texts are there (`editing.available`) – laid out unseen as Bearbeiten draws them, the words'
  ranges measured (`MisspeltWords`). Else (no ODP, turned text) its box is marked and the words
  named. Right click on a word: three of Hunspell's suggestions (both dictionaries, nearest first) –
  a pick is a `setRichText` (`fixWord`, the word found again by its occurrence in the text) – and
  the word itself („…“) to keep it (`accepted-words.ts`): into the account's dictionary
  (`/me/words`) and the deck's workspace's (`/workspaces/:id/words`; reviewers add, members
  delete) – both under „Wörter“ in the Bibliothek, picked at the toolbar's right („Workspace-Wörter“,
  „Eigene Wörter“, `?filter=eigene-woerter`); the account menu has no entry of its own (the
  user's call 2026-11-18). It waits in
  `localStorage` (`slider.spelling.accepted`) until the server has it – offline, signed out; plain
  strings there are words from before and go to the account only.

## Liste / Kacheln on every page (`lib/view-choice.ts`)

Every page with a rows/tiles switch keeps its own choice in this browser (localStorage, never the
account – user 2026-11-26: each device its own) through `useViewChoice(key, options, fallback,
inherit?)`: Präsentationen, Dokumente, PDFs, Bibliothek (per filter), Cloud's files (one
`slider.cloud.view` for every folder, area, „Alle“, „Geteilt“, „Gelöscht“ – user 2026-12-16:
stepping through folders keeps the view, no flip to what a folder had last), Entwürfe,
Aufgaben, Agenten. `/einstellungen` → Darstellung „Liste oder Kacheln“
(`slider.view.default`, also per browser): „Automatisch“ (default) opens each page as it was
there last; „Liste“/„Kacheln“ open every page so, and a switch holds only until the page is left
(it is still written, so „Automatisch“ finds it again). „Kacheln“ maps to the page's own word
(`tiles` or `grid`); a page without rows/tiles (Bereiche' Ordner/Personen, Kalender) keeps its own.
Cloud's own „Darstellung“ row is gone – one setting for all.

## Cloud – the workspace's files (`services/cloud/`, `features/cloud/`)

- View transitions (`startViewSwitch`, `styles/index.css`): an own `animation` on
  `::view-transition-old/new` drops the browser's `plus-lighter` (it rides on the browser's own
  animation) – two pictures crossfading at once then dim what is the same in both to 75 % mid-way:
  crumbs, fields, search flickered on every tab switch (Aufgaben, Agenten, Post, areas). Any rule
  that fades old and new at the same time sets `mix-blend-mode: plus-lighter`. Checked by a CDP
  screencast measuring a region's brightness per frame (constant = no flicker).
- The name (the user, 2026-11-17): the files app is „Cloud“ everywhere – app, API, desktop, docs.
  „Office“ is the family's name over all the apps – on the website (`apps/site`, `/office/`) and,
  since 2026-11-22 (the user), in the app wherever the software, the instance or the account is
  meant: „Office einrichten“, „diese Office-Instanz“, „wer Office betreibt“, „bei Office
  anmelden“, „dein Konto“ (never „Slider-Konto“), the privacy template, the passkey's RP name,
  the OAuth client name towards foreign MCP servers,
  and since 2026-11-25 (the user: „slider ist ja nicht mehr die hauptbrand“) our own MCP connector –
  „… mit Office verbinden?“, `serverInfo` `office`/„Office“, `resource_name`, the 401 text, the
  instructions' opening, „Search Office“, `claude mcp add … office`; its icons are Cloud's (Office
  has no mark). The sweep of 2026-11-26 (the user: „Das Produkt heißt nicht mehr Slider … einfach
  Office“) took the rest: „wer Office betreibt“, Cloud's „Office kann diese Datei nicht öffnen“ (no
  app opens it), the library's built-in fonts „Office-Schriften“/„Office“ (they serve every app;
  the templates stay „Slider-Vorlagen“, they are Slider's), the upload hint „Office erkennt, was es
  ist“, the AI's „Office adds the sign-in“/„Office then checks both servers“, MCP „signed in to
  Office“, the desktop guard's and the shared desktop service's errors; a `docTitle`'s „| Slider“
  is `appTitle`'s placeholder for the current app and stays. „Slider“ stays for presentations, the deck app's own pages and titles, its desktop
  app and the tools that mean presentations („Slider's AI“, the card's „In Slider öffnen“); the
  OAuth scope `slider` and the token prefixes stay (protocol, connections made); code identifiers, env vars, packages, docker and the self-hosting
  docs keep „Slider“ as the project's name. System mails (`inviteMail`, `mail/mailer.ts`): without
  `app` the head is the words „Eigen Office“ alone (no picture) and the text ends „– Eigen Office“; with `app`
  (a presentation's mails – shared deck, sent export, unused deck – are `slider`) the app's mark
  travels inline (`cid:<app>-logo`, PNGs 72 px wide in `mail/logo.ts`, the Cloud/Writer/Reader/
  Sender ones drawn by Chrome from `features/cloud/assets/<app>-mark.svg`) beside its name. The
  From display name is the operator's `MAIL_FROM` (code sets one only for a sent export, „Name
  (über Slider)“). In code „office“ otherwise means an office file (`officePreviewable`,
  `office-fonts`). Left from before: `/office` still leads to `/cloud` (`router.tsx`, `OLD_START`),
  the usage feature is still `office` (rows in the database).
  Since 2026-11-27 (the user: „eigen office ist jetzt der name also office von eigen. eigen ist das
  unternehmen“) the family's name is „Eigen Office“ – Eigen is the company. Every use above that
  means the software, the instance or the account now says „Eigen Office“, compounds with hyphens
  („Eigen-Office-Instanz“, „Eigen-Office-Server“, „Eigen-Office-Adresse“, „Eigen-Office-App“):
  setup, sign-in, system mails (head and „– Eigen Office“), the privacy template, the passkey's RP
  name, the OAuth `client_name` and `clientInfo`
  towards foreign MCP servers, our connector's `serverInfo` title, `resource_name`, the 401, the
  instructions and „Search Eigen Office“, the AI's prompts, the calendar feed's `PRODID`, the
  desktop guard's and desktop service's errors. Still „Office“: the built-in fonts („Office“/
  „Office-Schriften“), LibreOffice, Microsoft Office, office files, the Linux desktop category, and
  every machine value (`serverInfo` name `office`, `claude mcp add … office`, the usage feature,
  `/office`). The website and docs say „Eigen Office“ too.
  Repository and checkout (2026-11-27, the user: one public repo, worked on directly): the only
  repository is the public `eigen-hq/eigen-office` (remote `origin`), started at release 0.1.0 =
  1.6.18's code as one commit by „Slider“ – versions count from 0.1.0 again, a 1.x desktop app
  is deleted with its data and installed anew (`refuseOlder`). Before: development
  `Root-Bert/eigen-office` (remote `private`, history up to 1.6.18, tags not fetched) and the
  public copy `Root-Bert/office`, both archived; the private history never goes into `origin` –
  never `git push --tags`/`--all`/`--mirror` to it from an old clone. Commits carry the GitHub noreply
  address (`115926360+Root-Bert@users.noreply.github.com`, `user.email` in this checkout's
  .git/config, 2026-11-27 the user) – never a private one; Claude is no author or co-author. The checkout stays
  `~/Developer/eigen-office` (`~/Developer/slider-dev` a symlink to it). Workflows test
  `github.repository` against `eigen-hq/eigen-office` – a rename changes them too.
- „Nur Firmen-Login“ (`workspace_sso.required`, migration 0189, 2026-11-25 the user's call): while
  a workspace's company login is active, addresses at its domain sign in through it alone – the
  check is in `startSession` (every login passes it; the SSO callback passes `companyLogin`),
  plus `/auth/email/start` sends no mail. Not in `createSession`: the desktop handoff comes from a
  session that exists. Sessions already open stay. On only once an admin at the domain signed in
  through it since the provider was last saved or proven (`workspace_sso.updated_at`, which the
  switch itself leaves alone; a company login's `user_identities.created_at` is its last use,
  stamped in `signInWithIdentity` – no schema change; else 400), off by itself with another
  provider or a lapsed proof/plan (`companyLoginRequired` → `findSsoForWorkspace`), so nobody is
  shut out with no way in. A proof for another domain (`verifyWorkspaceSso`) turns it off like
  another provider does. Before anything is written the new login is refused: a mailed link or
  code before `signInWithEmail`, Google/Microsoft/OIDC in `signInWithIdentity` after a
  known identity and before account, domain join or attach; `/auth/email/start` counts against its limit before that check (it may ask the domain's
  DNS). Still open: a provider broken at its own end does not turn it off (by design – an outage
  must not lower the rule): admins with an open session turn it off (needs no provider); with all
  admins at the domain signed out, only removing the TXT record (off within 7 days) or the
  operator helps. A same-provider save with a wrong new secret keeps it on.
- Login by mail (`services/email-login.ts`, since 2026-11-24 after the user's report of a login
  mail without code): every account of the address gets link + code, also one that signs in with
  Microsoft/Google/passkey (`signInWithEmail` adds „E-Mail“ to its logins; removing it on /konto
  does not lock mail out) – no „Du hast schon ein Konto“ mail any more. The link only works in the
  browser that asked (login CSRF); mail apps on phones open links in their own browser, so the
  code is the way there. Brevo (the hosted instance's SMTP) rewrites links to click-tracking
  redirects over an own domain `r.send.<domain>` (CNAME at Cloudflare, DNS only) – no reason for
  failing links; no header turns it off per mail. Its `img.send.<domain>` (Brevo's images and open
  pixel) leads on to Brevo's generic `img.mailin.fr` with an expired certificate (2026-11) – only
  Brevo (support) can fix it. Known and settled with the user (2026-11-26): not an open point,
  don't list it as a to-do in reports.
- Cut shadows and focus rings: every Cloud page's content scrolls in `CloudPage`'s scroll box, and
  a scroll box cuts what reaches past its padding – `shadow-float` (`glass-elevated`, the agents'
  order field, tooltips) reaches 24 px up, 32 px sideways, 40 px down; a focus ring 4 px. The box
  therefore bleeds to the title above (`-mt-5`), the side bar and the layouts' right padding. In a
  smaller scroll or `truncate` box give the ring 4 px (`-m-1 p-1`) or draw it inside
  (`focus-visible:-outline-offset-2`, the side bar's rows); a tooltip at the left edge takes
  `align="start"`. Measured with a scratch e2e that compares each shadow's/outline's reach with
  its clipping ancestors on every page (2026-11-18); the minimap's frame glow and pictures on a
  tile's mat are cut on purpose.
- Areas under areas (`cloud_areas.parent_id`, „Unterbereich“): only where an area is listed –
  its people, visibility and files stay its own, nothing is inherited. Set at creation
  (`cloudAreaCreateSchema`), never changed after (so no cycles); the parent's manager makes them,
  `CLOUD_AREA_MAX_DEPTH` levels at most; an area with areas under it is not deleted („Lösche zuerst
  die Unterbereiche“). `toAreaDtos` answers `parentId: null` when the parent is not the caller's to
  see, so the tree (`areaTree`, `features/cloud/lib/areas.ts` – the side bar, „Bereiche“ and the
  move dialog list by it; `canHaveAreasUnder` says whether „Neuer Unterbereich“ shows) has it at
  the top.
- A list row starts the selection box from anywhere but its picture and name (`data-grip`,
  `lib/marquee-select.ts`): the name's link is stretched over the row, so the grip is told by
  position, not by the event's target. A picked row (`data-selected`) drags as a whole. A row may
  have several grips (a presentation's list row: its picture and its title).
- A new list of things on a Cloud page gets picking (box, ⌘/Shift-click, ⌘A, Esc, ⌫, the bar, a
  right click on the picked) from the list itself, the page untouched: `usePagePicks({ ids, label,
actions, remove })` (`CloudPage.tsx`), `selectableItemProps(id, selection)` on each item, a
  `data-grip` on a row's name (a button that opens the item: `data-item-opens`). One list per page;
  a page picking files (`nodes`) keeps its files. A page that is no `CloudPage` (Sender's
  Entwürfe, Post) gets the same from `usePicksPage()` – its box, keys, bar and menu; without
  either it returns null and the list shows unpicked. Things drawn among the files but none
  (the Papierkorb's presentations, `lead`) are picked with them: `CloudPage`'s `along`. ⌘A and
  Shift ranges go by the items in the DOM, in shown order (a folded group's stay out); a page
  with nothing to pick draws no box. Seen in: Aufgaben, Entwürfe, Post (Agenten and
  Verbindungen pass `picks` to the page instead).
- Views of a place (`CLOUD_VIEWS`, one choice kept for all lists): list – folders are rows too;
  tiles – folders as cards above; columns (`ColumnBrowser`, only on `FilesPage`) – a click on a
  folder shows its content beside (`trail`, lists via `cloudListQuery` + `useQueries`), a double
  click goes there. Lists across folders show „columns“ as the list.
- Toasts (`ui/Toast`, `CloudToast`) lie in the browser's top layer (`useTopLayer`: a manual
  popover, raised anew with every message) – a native `<dialog>` is modal there, and a toast on a
  z layer shows dimmed under its backdrop. A confirm dialog shows its own failure (`error`).
- A move takes the rows out of the folder lists at once (`useMoveCloudNodes`, only keys of scope
  `folder` – „Zuletzt“ keeps its rows); the side bar's „Meine Dateien“, „Gelöscht“, pins and
  areas take drops through one hook (`useRowDrop`). A chat's row takes files only where one may
  write (an agent: member and up, as its `canWrite`; a conversation: `canWrite`) – handed files
  nobody takes would be lost; they wait in `hand-to-chat.ts` for the chat's own page
  (`AgentChat takesHanded`: Cloud's and Sender's agent page – not one under „Für dich“ or beside a
  mailbox, which would take them and lose them with the page being left).
- Looking at the app from an agent: the desktop app's window stops `requestAnimationFrame` when
  hidden (the selection box then never draws) and is one app only (Präsentationen redirect to
  Cloud). A headless Chrome with the session cookie copied over CDP sees both apps.
- The presentations list changes at once too (`changeLists` in `lib/api/decks.ts`: name, archive,
  delete, bring back). The calls for several (`eachDeck`) never reject – a dialog reads
  `data.failed` and stays open when nothing went through.
- The desktop's file link of a presentation ends when the presentation is deleted
  (`services/local-files.ts` leaves out `deletedAt` ones) – also when it is brought back later.
- The second app of the account, under `/w/:id/dateien…` below the same `WorkspaceLayout` and
  `AppHeader` as Slider (the header's chevron switches – at an app's start the whole logo does; in Cloud the logo is Cloud's).
  Figma: file „Cloud“ (`30AIOgC5Q3JZo8pEBYQLra`), page „Prototyp“ C01–C21. Built of it: Zuletzt,
  Bereich, Details, Teilen, Suche, App-Wechsler, Aktivität, Geteilt, Gelöscht, Speicher,
  Bereiche. Not built (kept in mind): Umzug from another cloud, mobile, notifications („Für dich“). Cloud is the
  workspace's, rights come from role and area alone: `viewer`/`reviewer` look everywhere and have
  no own files (`looksOnly`, `home.ownFiles`), sharing by hand is off unless `CLOUD_SHARING=true`
  (`cloudSharing`, `home.sharing`; the share rows stay as the mirror of a presentation's chosen
  people). No page „Geteilt“ any more (2026-12-04 the user's call: what is shared is shared through
  areas, the workspace or chats – no route, side bar row or command; a shared folder's path starts
  at itself, and stepping into it or opening its file marks the share seen, `seeShare`). No guests, and links for people
  outside are off unless `CLOUD_PUBLIC_LINKS=true`
  (`cloudPublicLinks`; `home.links` tells the web, which then shows the link part of „Teilen“).
  A presentation has one file: its Cloud node's version points at Slider's key (`decks/…`,
  `isDeckKey`), follows edits (`followDeckFile`), stands alone when the two part (`standAlone`,
  only when the file is moved into someone else's own files).
  One trash for both apps: `trashDeck`/`restoreDeck`/`deleteDeck` (`services/decks.ts`) carry the
  Cloud node, `trashNodes`/`restoreNodes`/`purgeRow` (`cloud/nodes.ts`) carry the presentation –
  deleted in either it lies in „Gelöscht“ and in Slider's „Papierkorb“, back or gone in both.
- The AI in Cloud works on presentations through Slider's own tools (`mcp.ts` `runMcpTool`, as
  the person, held to the workspace) – never by writing a presentation's file. The chat
  (`cloud-chat.ts` `SLIDER_NAMES`): reading for everyone, `add_comment`/`resolve_comment` from
  `reviewer`, making and changing (`edit_slides`, `build_presentation`, …) from `member`, done at
  once. Agents: the same tools, on the presentations themselves. A listing names a file's
  presentation („presentation ID“). Such a step is told with `app: 'slider'` on the `reading`
  event (`doingIn` on an agent) and shown with Slider's mark (`ChatAnswer`).
- The AI in Cloud: ✨ in the header (`CloudChatButton`, only under `/dateien`) opens `CloudChat`,
  a `ChatPanel` (`features/viewer/chat/ChatPanel.tsx`, exported by the viewer). Server: `services/cloud-chat.ts` + `routes/cloud-chat.ts` (`POST
/workspaces/:id/cloud/chat`, SSE, usage feature `office`). Its tools
  (`list_folder`, `search_files`, `read_file`, `rename`, `create_folder`, `move`, `delete`) call
  the same `services/cloud` functions as the buttons with the person's id – so rights are those
  functions' – and refuse ids of another workspace. Stateless: the page sends the talk so far
  (`history`), kept in a module store per workspace; no table, earlier chats are not kept. The
  lists refetch on each `changed` event. Search is by name only; „find by content“ is the model
  reading candidates. Tested with a scripted model inside the access test of `cloud.test.ts`.
- A big new order in Cloud is two calls, not forty turns (`cloud-chat.ts`): `list_tree` names
  everything below a folder or an area in one answer (`descendantsOf` under a listing that has
  the rights; cut level by level at `MAX_TREE`, `files: false` = folders with counts), and
  `apply_plan` takes the whole order – folders with keys of the model's choosing, `new: <key>`
  puts a later folder or a move into one, then renames – and runs each step through `runTool`
  itself, so every refusal is the single tool's. Checked whole before anything is done; a step
  refused is left out and named, the rest is done (not atomic, as moves by hand are not). Apps
  have both (`list_tree`, `reorganize_files`); agents only the tree – their changes go by the
  desk's own tools. No undo of a whole plan yet. Tested with scripted calls (`cloud.test.ts`,
  `mcp.test.ts`), no run with a real model.
- An agent stands in an area (`cloud_agents.area_id`, migration 0121 written by hand) or in none,
  and is its owner's alone or shared (`cloud_agents.shared`): shared in an area means that
  area's people, in none the workspace. `PATCH /cloud/agents/:id` `{shared, areaId?}`, owner
  only, into an area only with `edit` there; `POST …/cloud/agents` takes `areaId` and `shared`
  (an order written in an area or the workspace is theirs from its first run – `AreaAgents`,
  „Agenten“'s Workspace/area tab; under „Alle“/„Meine“ and elsewhere its owner's alone; user's
  call 2026-11-23). `seesAgent`/`agentFor`: owner always, a shared one by who sees its area (in
  none: the workspace) – 404 to everyone else, admins too. `deleteArea` sets its agents'
  `shared` false first (the FK only nulls `area_id`; left `shared` they would be the
  workspace's). One list from the server (`CloudAgentSummary.areaId`), split in the pages.
  „Agenten“ and „Aufgaben“ (their own section atop the side bar) are overviews whose title is
  tabs, as Post's mailboxes (`ScopeTabs`, `lib/scopes.ts`, `?von=`; none given „Alle“ – Dateien
  too, the user's call 2026-12-15; „Meine Dateien“ links say `?von=meine`): „Alle“, „Meine“ (agents:
  all one's own, in an area named by its dot – `showArea`; to-dos: those in no area),
  „Workspace“ (agents shared in no area; to-dos of the workspace's own area) and every other
  area; the root area's „Agenten“ tab opens „Workspace“. Under the title the order field,
  search, tiles or rows; an area's are its second view beside its files under the same
  title – „TestBereich Agenten“, as Slider's „Präsentationen Bibliothek“ (`AreaViews` →
  `ViewTitles` from `WorkspaceViews`, the same morph; `/dateien/bereich/:id/agenten`,
  `AreaAgentsPage` with `AreaAgents`: no „Meine“/„Bereich“ switch – the agents standing in the
  area that one sees, one's own private ones there with a lock; the workspace's own area only the
  workspace's shared ones; not for folders).
  `AgentShare` is the menu that picks who sees it: „Nur ich“ (it stays where it stands – a private
  one still works in its area, only its owner sees it),
  „Workspace“, the areas one may change – „…“ on a tile, a named button on the agent's page; a
  toast says where it went. An agent out of an area and its owner's alone: no way in the menu
  yet. An area's agent is told its area in its prompt (`home` in `system`) and its crumbs lead
  through its area to the area's agents. Each has its own picture: our own DiceBear style „Glaze
  Flowers“ (CC0), seeded by its id (`AgentAvatar`, `generatedAgentAvatar`).
- Agents ask before what cannot be undone or reaches out (`NEEDS_OK` in
  `services/cloud-agent-asks.ts`: delete, delete_event, delete_mail, send_mail,
  delete_presentation, delete_item, …): the tool call only writes a `cloud_agent_asks` row
  (migration 0180, by hand) and tells the model it waits; the chat shows a card under the
  answer it was asked in (`asksByAnswer`: the first answer kept at or after it) with „Abbrechen“
  and the verb. Only the person whose rights it runs with (`user_id`) decides
  (`POST /cloud/agents/:id/asks/:askId {confirm}`), once; confirmed, `runAgentTool` runs it with
  their rights now and the run's flags then (`unattended`, `foreign`). The outcome is told the
  model beside that answer in the next run's history (`askNote`); no run is started by the
  click. The dispatch lives in `runAgentTool(deps, ToolRun, …)`, its refusals in `refuse()` –
  checked before an ask is written too.
  In a call's dock the agent's open cards show under the tiles (`CallAsks` in `CallDock.tsx`).
  A card stands for what it named when asked: `askPin` keeps a fingerprint (the mail draft with
  its recipients, the presentation/milestone/person a name resolved to) in the input as `_pin`;
  at the click it is taken again and a mismatch fails the card. `askText` gets the run's
  `AskScope` (areas only, foreign, the asking agent) and refuses what the tool would – a card
  never names the person's own to-dos, calendars, groups or another's message to a shared agent.
  `set_access` changes only in a `mailRun`; telling who has access stays open.
  Sharing a file (`share_file`), adding someone to a group (`add_to_group`) and copying into an
  area (`copy_files`, via `mustAsk` – into one's own files it runs at once) wait for a card too.
  Unnamed groups have `name` '' in the table: `groupName` builds the side bar's first names.
  The Cloud panel chat (`cloud-chat.ts`) has no cards: its delete goes to „Gelöscht“ at once,
  and it lacks what cannot be brought back (deleting presentations, board items, events).
- `mail-agent-run.ts` loads `mail-unsubscribe` with `await import()`: imported at the top it
  closes a ring `mail-context` → `mail.ts` (`onNewMail` before `afterMail` exists) and the API
  does not start.
- An agent is a shared space with **one chat** (its id is the agent's id, its title the agent's).
  Since 2026-11-25 (migration 0185, user: „fass wirklich beides zusammen“) a chat with an agent
  is a Sender conversation: `sender_channels` kind `agent` (`agent_id`, `title`), its messages
  `sender_messages` (the agent's answer: `agent_id` set, `state`/`error`; a person's: `user_id`),
  numbered per chat; who read how far is `sender_members.read_seq` (no own read table). The run
  reads/writes them through `services/agent-chats.ts`. Sender's message routes serve its
  messages too – react, edit (own words), delete, quote (`replyTo` on `POST …/agents/:id/messages`,
  the quoted words go into the prompt) – via `seen(…, agentChats = true)`; writing still goes
  through the agent's route (it runs the AI), so `checkPost`/`postMessage` 404 on kind `agent`.
  The web shows both with one `MessageList` (`AgentChat` passes `body` for the answer's markdown,
  `writing`, `below` for asks/choices, `after` for the watching line); the agent detail serves
  `CloudAgentMessage = SenderMessage + role/state/error/asks` (`agentChatDtos`). Opening the
  agent reads its chats and tells one's own side bars (`readAgentHere`). `sender_channels.agent_id`
  is `set null`, so whatever deletes an agent drops its chats first (`dropAgentChats`:
  `dropAgent`, account deletion). The old tables were moved by `db/move-agent-chats.ts` at start (re-sealed: encrypted
  columns bind `table.column`) and dropped. Several chats side by side („Neuer Chat“) are gone
  since 2026-11-23 (user: a new topic is a new agent). Each chat runs by itself (`runs` keyed by chat id) with the
  **writer's** rights; members and admins who see the agent write (`canWrite`), others read;
  taking the desk over stays the owner's. Who is there (`here`) and who types (`typing` per chat)
  is in memory only: reading the agent counts as being there (12 s), `POST …/typing` lasts 5 s.
- **No copies, nothing waits** (since 2026-11-18, the user's call): an agent works in the files
  and presentations themselves, at once, beside people and other agents. Its desk
  („Schreibtisch“, `cloud_agent_files`) lists what it did – rows are made `taken` with `undo`
  (jsonb, migration 0120 by hand): `{}` for a new file/folder/presentation or a delete, `{from,to}`
  version ids of a changed file, `{parentId,areaId}` where a moved thing lay, `{proposals}` the
  changes Slider's AI made (`edit_slides`; found as the ids new after the call); a rename's old
  name is the row's `content`. `undo: null` = no way back (`add_note`, `build_presentation`, …).
  `runDeskTool` stages the row and carries it out in one go (`done`); a refusal deletes the row
  and goes to the agent as the tool's error. „Zurücknehmen“ = `PATCH …/files/:id {aside:true}`
  (`takeBack`, owner only), then `discarded`: trash / restore / rename / move back /
  `restoreVersion` – refused when someone wrote a later version (theirs is not thrown away) –
  / `revertProposal` for each still applied, latest first. No redo. Rows `open` are from before
  and keep „Übernehmen“/„Verwerfen“ (`carryOut`); `copy_presentation` is gone (an old agent
  asking is told so). `deleteCloudAgent` never deletes a presentation the agent changed itself
  – only a work copy from before (`original_deck_id` set, no `undo`).
- A file an agent **works on right now** carries `agents: {id,title}[]` on its node (`agentsAt`
  in `services/cloud/nodes.ts`): the agent runs (`runs`/`runsOf`, `services/cloud-agent-runs.ts`
  – in memory, apart from `cloud-agents.ts` so the files can ask) and touched it since that work
  began (`Run.since` against the desk row's `updated_at`; a presentation through `deck_id` →
  `decks.cloud_node_id`). Once it stops the mark is gone (lists ask again every 30 s). Tiles: a
  bar along the picture's lower edge (`AgentsBar`: faces, „Agent arbeitet“ → the agent); rows
  and columns: the face (`AgentsAt`). People are not shown on files.
- The Cloud app's tabs go by place (`tabOf` in `desktop/cloud/main.mjs`): a page that is no
  place closes its tab and loads in the home tab. A second view of a place needs its address in
  that pattern – an area's agents (`…/bereich/<id>/agenten`) are the area's tab; left out, every
  switch between the two closed the tab and drew the page anew (seen as flicker). The installed
  app carries its own `main.mjs` (app.asar): a fix there needs it built and put in again –
  `CLOUD_OUT=<scratch> sh desktop/cloud/pack.sh` (ad hoc, as the installed one), quit the app,
  keep the old one (zip in `desktop/dist`), `ditto` the new to `/Applications`, `open` it; done
  so on 2026-11-18, the drive stayed registered. That the tab now stays no agent has seen (no
  way to look into the app's window); the pattern is checked by hand.
- The agent page has one panel beside the chat: „Schreibtisch“ (icon `desk`) – what it did,
  latest first (`DeskItem`, its name opens the thing itself), then what its answers named and
  is not there already (`FoundItem`, „Gefunden“). Tiles or rows. Both open in a new tab
  (`target="_blank"`, the chat stays; a file where Cloud opens it – `fileHref` in
  `lib/named.ts`: a PDF in Reader, an .odt in Writer, else its details over the files' start).
  The desk is `components/AgentDesk.tsx` (props, no `useCloud`): Sender's `AgentChatPage` shows
  it beside the chat from xl on, its answers' links (`WithNamed` without `onOpen`) go the same
  way (the user's call 2026-11-19); in the desktop apps `setWindowOpenHandler` in `desktop/tabs.mjs` makes that a tab of
  the app where the page has one (`deckIdOf`); in Cloud's app (`app.newTab`) every other page
  gets a free tab as „+“ makes them (`openFree`) – never a window. A `popup` (presenting) and
  `/api/…` stay a window.
- Cloud's app is the whole suite; Slider and Writer as apps of their own are an extra. Who has
  them says per app where its pages open („Apps“ under `/einstellungen`, `AppsSection`, only in
  Cloud's app – `canPlaceApps`; the user's call, 2026-11-19): `tab` (in Cloud, the default, the
  whole app in a tab) or `own` (in the app of its own). Cloud's main keeps it in
  `userData/apps.json` (`cloudDesktop.apps` / `setApp`, `cloud:apps` / `cloud:set-app`, each
  `{ where, installed }`); `installed` asks the system who takes the app's links
  (`getApplicationNameForProtocol`) – without the app its pages open in Cloud whatever was said
  and the row offers no choice. `guest` names only pages of apps that open here; `byItself`
  (`elsewhere` of `createTabWindow`) hands the others over as `<scheme>://open?url=…` (Slider's
  `followLink`, Writer's `takeLink`: shown if it is that app's server, else browser or start
  page). Only Cloud's app sends these links; Slider's and Writer's apps still send foreign pages
  to the browser. Open tabs of an app just set to `own` go there at once (`sortOut`). The arrow
  beside „+“ in Cloud's tab bar (`app.newTabs`, `tabs:newMenu`, a native menu) and „Neuer Tab
  mit …“ in the menu bar start a tab on an app as a whole (`openAt`); they list only apps that
  open here. The browser has no such setting (one moves between the apps there as ever). Seen:
  the section with a stubbed bridge in a scratch e2e, the bar's arrow in the bar page alone; the
  Electron side (menu, `apps.json`, the hand-over, Writer taking the link) only `node --check` –
  not run, and the installed apps (Cloud, Writer) need a repack to have it.
- Cloud's app shows Slider and Writer in its tabs (the user's call, 2026-11-19, over „each app
  by itself“ for this app; Slider's and Writer's own apps still hand foreign pages to the
  browser): `guest` in `desktop/cloud/main.mjs` names their pages, `tabOf` gives a presentation
  (`d:<id>`) and a document (`t:<id>`) a tab. Home gives a guest page a tab and steps back; a tab
  goes there itself and is `free` from then on. The preload says so (`cloudDesktop.tabs`), which
  makes `desktopApp` `null` there: the app switcher shows, `windowForApp` opens nothing. Such a
  tab has Cloud's preload, not Slider's – no `sliderDesktop`, the page keeps its own buttons.
  Checked with a scratch Electron main around `createTabWindow` and a local server (await
  nothing before `app.whenReady().then` – at top level it never resolves); not seen in the
  signed-in app.
- Agents' cards are all one height (`CARD_HEIGHT` in `AgentList.tsx`): beside the face, under the
  title, the sheets of what it made – or, with none, how its last answer begins
  (`CloudAgentSummary.summary`, `summaryOf`: links by their names, no Markdown marks, one line).
- An agent's card shows what lies open on its desk as sheets peeking out, like a folder's files:
  `desk` on `CloudAgentSummary` (the first 3, `summaries`), the rest as „+N“. A presentation's
  picture (`thumbnailUrl`, `coversOf`: its first shown slide, a signed link) goes to the agent's
  person only – on the card and on the desk. „Agenten“ and the desk each have tiles and rows
  (`slider.cloud.agents-view`, `slider.cloud.desk-view`); the desk's things are drawn as files
  are (`DeskItem`, `components/DeskPicture.tsx`), taking over and putting aside are icon buttons.
- A desk thing's picture is named by the server (`thumbnailUrl` on the desk and on a card's
  `desk`): a presentation's first slide (`coversOf`, its person's), else the small picture of
  the file it is about once drawn (`picturesOf`: `cloud_nodes.thumbnail` `ready`, pictures and
  PDFs on asking) – a file the agent made too. The page asks for nothing else (`DeskPicture`),
  so a text file not drawn shows its symbol and no 404 – but what an answer only
  names („Gefunden“, `FoundItem`) has no such word from the server: the page asks for its
  picture itself. A person's message has the copy button an answer has (`ChatMessage` in
  `ChatPanel`, in every chat). A chat's `[[file:…|Name]]`
  also ends as `]}` (`NAMED` in `AgentPage`): the model slipped there and the id showed bare.
- An agent works by itself as its order describes – nobody fills in a form
  (`services/cloud-agent-auto.ts`): it has the tools `repeat_order`/`stop_repeating` (the same
  `cloud_agents.repeat` as below) and `watch`/`stop_watching` (`cloud_agents.watches` jsonb, at
  most 8: an area, a folder with all below it, one file, an area's people; migration 0122 written
  by hand, with `watched_at` and `paused`), only in its owner's chat; the prompt lists what is
  set (`autoWords`) and tells it to set things up right away from „jeden Montag“, „immer wenn …“.
  Seen with a real model (2026-11-18): asked to watch an area and write into a new area, it
  stopped at „I cannot make an area“, asked back and set no watch while saying it would keep
  an eye on it – so the prompt now has it set the watch first, whatever else is open, and
  never promise one it did not call; and it has `create_area` (`createArea`, a free colour).
  A time in the order is meant on the writer's clock: the page sends `zone` with an order and a
  message. `runWatchingCloudAgents` (its own clock in `server.ts`, every 5 s, one look at a
  time) reads `cloud_events` per watch after the watch's `since` (and `watched_at`): nothing
  while the agent runs, then once the newest fitting event is `quiet` seconds old (set by the
  agent from the order, `wait_seconds`; left out 20, `CLOUD_AGENT_WATCH_QUIET`) one message of
  the owner in the first chat – what happened by name, then the watch's order. A watch with
  `until` (the tool's `until`, „YYYY-MM-DD HH:MM“ on the writer's clock) collects instead: one
  run at that time with all of it („nichts geändert“ too), then the watch is gone. All of that
  lives in the `watches` jsonb – no migration. What the agent does itself is no news because
  its run is an `AsyncLocalStorage` scope (`asAgent` in `cloud/events.ts`): `recordEvent`
  writes `groupKey` `agent:<id>|…` there, `ownEvent` leaves those out – so `watched_at` no
  longer moves when a run ends, and what others do meanwhile is worked on after it (it was
  lost before). Uploads on their way are known in memory (`cloud/uploading.ts`: `storeUpload`
  from first byte to last, tus with every part; not an agent's own writes) and hold a watch
  back until they are there. Its owner reads all that on the agent (`watching` on
  `CloudAgentDetail`, `watchingOf`; nobody else gets it) as the last thing in the first chat
  (`AgentWatching`: seen, „… wird hochgeladen“, the wait counted down, „Jetzt loslegen“ /
  „Jetzt berichten“ = `PATCH …/auto {startNow}`); the page asks every 1.5 s while there is
  something. The server cannot know of a file before its upload's first request – what the
  Mac has not begun to send is not shown. Asking back: the prompt (`ASKING`, appended to
  `autoWords`) has it end a question with `[[choice:…]]` lines (`CLOUD_AGENT_CHOICE`); the
  page takes them out of the text and shows buttons under its last answer (`AgentChoices`),
  a click sends one as a message. Seen in a browser with a made-up agent; the tools tested
  with a scripted model in `cloud.test.ts`, no run with a real model yet. `paused` (`PATCH /cloud/agents/:id/auto`
  `{paused?, removeWatch?}`, owner only) stops both without losing them; what happened
  meanwhile is not made up for. People: `setAreaMembers` records `area_people` (who came, who
  went) – the workspace's own members joining is no event yet. The page: „Arbeitet von selbst“
  (`AgentAuto`) over the desk – each rule as a line with its ✕, the repeated order's pencil
  (`AgentRepeat edit`, no clock button in the header any more), pause for all; cards show
  replay/eye/pause (`autoWords` in `lib/kinds.ts`); no examples under the order's
  field (taken out again: the line was in the way). Seen in a browser with made-up agents; no run with a real model.
- An agent repeats an order by itself („Wiederholen“, `AgentRepeat`, `PUT /cloud/agents/:id/repeat`,
  owner only): `cloud_agents.repeat` (rhythm `day`/`weekdays`/`week`, `at` HH:MM, `zone`),
  `repeat_text`, `next_run_at` (migration 0119, written by hand). The server looks twice a minute
  (`runDueCloudAgents`, started in `server.ts`): a due one gets its order as its owner's message in
  the first chat, the next time (`nextRun`, the zone's clock, so 08:00 stays over summer time) is
  set before the work starts. Still working: that time is left out; refused: said in the chat; an
  owner who may no longer give work (403) loses the repetition. A time missed while the server
  was off runs once. No rate limit beyond `MAX_RUNNING_PER_USER`; shortest rhythm is a day.
- Agents are happy flowers: `generatedAgentAvatar` renders „Glaze Flowers“
  (`lib/glaze-flowers.json`, every mouth in it smiles) with the style's own grounds and scenes. The
  file is generated in github.com/Root-Bert/glaze-flowers (`npm run build` there) and copied over –
  never edited here. Its brush and glaze look are SVG filters; they render in `<img>` data URIs.
  Admins pick the style in the workspace's settings („Agenten“: „Blumen“ = Glaze Flowers, „Köpfe“
  = DiceBear's „Cameo“, CC0, from the bundled `@dicebear/styles`; `workspaces.agent_avatars`,
  `PUT /workspaces/:id/agent-avatars`). Every agent picture goes through `useAgentAvatars`
  (`AgentAvatar`, calls, menus) – never `generatedAgentAvatar` alone, or it ignores the choice.
- „Bereiche“ › „Personen“ fills the page (`CloudPage fill`), so the page does not scroll, and has
  a full window button (Esc leaves). Folded, the side bar shows storage as a ring (`StorageRing`).
- `SidePanel` lives in `@/ui` (`side="left"` for a menu); the viewer's file re-exports it. Cloud's
  file details and, below lg, its places („Orte zeigen“, ✕/Esc close) are that panel.
  `ListToolbar` drops the filter's labels before the row wraps (measured like `ViewToolbar`).
- The Cloud app hands a presentation to the Slider app when one is registered for `slider://`
  (`slider://open?url=…`, `followLink`): shown there if it is that app's server and it is online,
  else the Slider app opens the browser – except signed in nowhere (`cloudOrigin` null,
  `live.log`: „start: here (server none)“, the usual reason it „opens in the browser“): then it
  asks „Slider an <host> anmelden?“ (`offerSignIn`), starts the sign-in at that server and
  shows the page after (`pageWaiting`). The question seen (2026-11-18, a second instance:
  `open -n -g …/.slider-dev/Slider.app --env OFFICE_USER_DATA=<scratch> --args "slider://open?url=…"`
  – the lock goes by the data folder); its answers and the page after signing in not run.
- What a click did is said at the click where there is room, not in a toast elsewhere – unless
  the thing leaves the place of the click (`AgentShare`: the agent goes to another list).
- An agent is written to while it works (`work(…, 'wait')` in `services/cloud-agents.ts`): the
  message is kept in the chat at once (everyone sees it) and waits on the run (`Run.waiting`,
  in memory, ≤ 20). The writer of the running answer is heard between the AI's turns
  (`ToolChat.more` in `tool-chat.ts`: with the tools' results, or instead of ending); anyone
  else's waits until that answer ended and is answered as them (`goOn`) – tools run as who wrote.
  Stopped or failed, what waited stays unanswered in the chat and the next message tells it.
  What the agent does by itself (repeat, watches) is still left out while it works. The field
  (`AgentComposer`) shows „Stoppen“ beside „Senden“ (`working`); `busy` only while an order is
  being placed. The route's 10 asks a minute per person (`aiLimits.chatAnswers`) count.
- What of one's own the AI does shows at ✨ in the header, not in the side bar (user 2026-11-28:
  „auf der Seite sehen, wo ich bin, dass da gearbeitet wird … gucken, was er jetzt von mir will“;
  the line under „Agenten“ before was hidden with the bar below `lg` and 26 px under the icon
  folded). `useAiSessions` (`features/cloud/hooks/ai-sessions.ts`) reads `useCloudAgents` and
  `useOwnAiAsks` (`GET /workspaces/:id/document-ai-proposals`, `listOwnDocumentAi`: running or
  finished within 24 h, 5 at most, only documents one still reaches; polls 2 s while one runs,
  else 30 s; `createDocumentAiProposal` tells it). The stars (`AiButton` `working`: `ai-rim` round
  it; `waiting`: a `bg-logo` dot) light while one's own agent (`mine`) runs or an ask runs; the
  dot while an agent waits for one's yes – `CloudAgentSummary.asking`, the first open
  `cloud_agent_asks` text that is the caller's to decide (index `cloud_agent_asks_user_state_idx`).
  The header's observer (`useCloudAgents(ws, { own: true })`) asks again every 5 s only while one
  of one's own runs or waits, else 30 s – the summaries are heavy, and other callers keep their
  own clock (react-query polls per observer). Fed in `CloudChatButton` and `HomeChatButton`
  (handed the workspace's id; none without one), so only where ✨ stands: Cloud, Sender, Slider's
  start, Writer's and Reader's lists and „Gelöscht“ (`AppHeader` `atWriterOrReaderList`; the chat
  is `WorkspaceChat` in `DocumentsPage`/`PdfsPage`, with their own starters), and an open
  document or PDF – no header there: ✨ (`FileChatButton`, `sm`) stands in the pill left of the
  people, its chat (`FileChat`) is Cloud's again, told the open file (`fileId` →
  `openText` in `services/cloud-chat.ts`: „das hier“; Cloud node id = document/PDF id), panel
  over the page. One workspace, one conversation (`cloud:<ws>`) everywhere. Not
  the Bibliothek, settings, the presentation editor (its ✨ is the deck's own chat, without
  `sessions`). Reader's own asks
  (`pdf_ai_proposals`) are not in `useOwnAiAsks` – they neither light ✨ nor list. A comment
  link followed while that document/PDF is open (an ask's row) opens it there (`linkedAt` in
  `Editor`/`Viewer`). The panel (`ChatPanel`
  `sessions`, from `CloudChat`/`WorkspaceChat`/`CompanionChat`/`HomeChat`) lists on top
  („Agenten“, `AiSessions`): what waits, works, or finished within the hour (5 agents at most),
  each with „Wartet auf dich | <question>“, „Arbeitet“, „Erledigt | <its last words>“,
  „Unterbrochen“, „Hat nicht geklappt“/„Abgebrochen“ (`CloudAgentSummary.ended`: its last answer
  failed or was stopped), or an ask's „Hat geantwortet | …“/„Hat nicht geklappt | <error>“. A pick opens
  where it lives and closes the panel: an agent in Sender as its conversation, elsewhere its page;
  a page's ask the page itself (pages show no agent bar since 2026-11-30); an .odt's ask its comment (`routes.document`). Not known: a question an agent asks
  in plain words (only its last words show), and a document ask has no „waits“ state
  (`answered` shows its summary). No list folds out under „Agenten“ – tried and dropped (the
  user, 2026-11-28: a second listing beside the chats „ergibt keinen Sinn“).
- „Agenten“ (`/w/:id/dateien/agenten[/:agentId]`, side bar row under „Zuletzt“): an order to the AI
  that runs in the server (`runInBackground`), not in a request – the page only polls (1.5 s
  while `running`, `lib/api/cloud-agents.ts`). Server: `services/cloud-agents.ts` +
  `routes/cloud-agents.ts`, tables `cloud_agents`, `cloud_agent_files` (chats: Sender's)
  (migration 0114). There are no guests, only the workspace's roles: who looks or comments (`viewer`, `reviewer`) uses the AI to find and read only: Cloud's chat
  offers them no changing tool (`runTool` refuses too), agents take work from members and admins,
  slides change by AI with the edit right as ever. Everyone in the workspace reads every agent (chat and desk); only who gave
  the order writes on, stops and takes over; deleting: they or an admin. Rights: every tool runs
  as `cloud_agents.user_id` – the Cloud chat's tools (`runTool`, exported), Slider's from
  `mcp.ts` (`runMcpTool` with that person's viewer, held to the workspace) – so an agent can do
  what its person can, nothing more; taking over checks again with their rights as they are
  then. **As it was until 2026-11-18** (rows `open` still work so – now see „No copies, nothing
  waits“): the desk („Desktop“, `cloud_agent_files`, columns for it in migration 0115): the agent
  changes nothing itself – it only has the Cloud chat's reading tools; `write_file`,
  `change_file`, `create_folder`, `move`, `rename`, `delete` write rows (kinds `new`, `change`,
  `folder`, `move`, `rename`, `delete`), rights checked at once and again when taken. Text files
  (`TEXT_EXTENSIONS`) as text, sheets (.ods only) as CSV turned into the file by `services/ods.ts`
  when taken; no other kinds. `desk_folder` = the desk id of a staged folder (`desk_parent_id`):
  taking a thing takes its folder first. Presentations: `create_presentation` is made at once
  but kept to the person (`setDeckAccess` restricted, kind `deck`; taken = opened to the
  workspace); `copy_presentation` makes a restricted work copy (`editedFile` →
  `createDeckFromFile`, kind `deck-change`; taken = `sync.importUpload` into the original, copy
  deleted); `edit_slides`, `build_presentation`, `add_note`, `add_link`, `update_presentation`
  only take a deck id that lies open on the desk. No `add_comment`. „Übernehmen“ is `carryOut`;
  „Alle übernehmen“ (`POST /cloud/agents/:id/take`) goes through all, in order, and names what
  failed. Deleting an agent trashes its untaken new presentation and deletes its work copy.
  A desk file's original is shown only to who may see that file. Which agents run is in memory
  (`runs`): a server restart ends a run without an answer – the chat then ends with the
  person's message (`interrupted`, shown as „Unterbrochen“), sending again goes on. The agent names
  its chat itself (`name_chat`; until then the order's first line) – until its owner renames it
  („Umbenennen“ in its menu and on its page, `PATCH /cloud/agents/:id/title`, `cloud_agents.named`;
  the title is also its @-name in conversations) – and links what it names as
  `[[file|folder|area|presentation:<id>|Name]]` – `AgentPage` draws those as links and lists them
  beside the chat („Gefunden“); nothing is kept for that, the list is read from the answers. To look at it without a key: a stand-in for the
  model on `ANTHROPIC_BASE_URL` (the SDK reads it). Tested inside the access test of
  `cloud.test.ts`.
- The AI on Slider's start: ✨ in the header (`HomeChatButton`, only at `/w/:id`) opens `HomeChat`
  in `ReviewsPage`. Server: `services/home-chat.ts` + `routes/home-chat.ts` (`POST
/workspaces/:id/chat`). Its tools are a list of names out of `MCP_TOOLS` (`FROM_MCP`), run by
  `runMcpTool` with the person as caller held to the workspace – a new thing it should do is a
  name in that list, not new code – plus `show_in_list`, which only tells the page (`filter`
  event → the list's search field). Both chats share the loop (`services/tool-chat.ts`) and the
  page's hook (`useAgentChat`, `features/viewer/chat/agent-chat.ts`). Main and header step
  aside for any `[data-cloud-panel]`. Tested inside the same `it` as Cloud's chat; the changing
  tools were not run against real presentations in a browser.
- Side panels in Cloud (details, AI) take the whole height and carry `data-cloud-panel`; the
  header's right end steps aside by `body:has([data-cloud-panel])` (`AppHeader`). The path
  (`CloudPage` crumbs) sits absolutely in the gap under the header, so every title is at 104 px.
- The page gives way to such a panel in two speeds (`lib/panel.ts`, `index.css`, 2026-12-16):
  the column eases its margin (`page-gives-way`, head and toolbar move with the panel), what lies
  on the page takes its new width at once (`page-keeps-width` on `CloudPage`'s content). Easing
  the content too made a tile grid reflow every frame (4, 3, 2 columns while the panel slid). A
  panel mounts only once all it shows is loaded (`Preview` as `TodoPanel`): no skeleton swapped
  in while it moves. A toolbar in that column fits the width it is heading for, from the frame the
  panel comes or goes (`SidePanel` → `onSidePanelMoved`, `stillToGive` in `lib/page-give.ts`), and
  its morphs run with the column (`--morph-duration` 300 ms there): fitting the width of the
  moment, a frame late and folding over 500 ms, the row wrapped for 120 ms and the tiles jumped
  44 px – worst in Safari. Checked in WebKit (Playwright) too.
- Side bar open and folded are the same bar (the user, 2026-12-16: „exakt gleich“): every row and
  button 36 px high, folded 36 × 36; each icon on the same pixel in both (rows `pl-[9px]`, as a
  36 px square centres an 18 px icon); no lines between its parts, a free row. Under its head it
  is one list that scrolls as a whole – no parts to drag or scroll on their own (they were, with
  handles, till 2026-12-16). Opening only adds the words to the right – change both or neither.
- The side bar folding (228 ⇄ 36 px, `sideBarNav`) moves the page, it does not resize it: the
  column takes its new width at once and its margin eases with the bar (`--bar-at`/`--bar-to`,
  `side-bar-folded`, index.css), so it reaches past the screen (`#root` clips) or short of it for
  300 ms. `useSideBarMoves` fits the toolbar in that frame with `--morph-duration: 0s`
  (`data-bar-moves`): labels morphing at the new width wrapped the row. Before, the bar's width
  transition resized the page every frame – tiles grew and shrank on the way (2026-12-16).
- „Agenten“ are Cloud's alone. Slider had them as a third view (`/w/:id/agenten`, beside
  „Präsentationen“ and „Bibliothek“) for a day; taken out on the user's call (2026-11-19): the
  list is the workspace's agents, whatever they work on, so file orders stood among the
  presentations – a summary does not say which app an agent works in (`doingIn` is per chat,
  while it runs). To bring them back, filter by that first.
- The „Bibliothek“ is one set of pages in both apps: Slider's `/w/:id/material…` and Cloud's
  `/w/:id/dateien/bibliothek…` render the same `MaterialPage`, `NewMaterialPage`, `MasterPage`
  (fonts, colours, icons, words serve every app; templates are Slider's, seen in both). Links
  inside come from `useLibrary` (`lib/apps`), never from `routes.workspaceMaterial` directly;
  what opens the editor goes through `useSliderDoor` (from Cloud: Slider's window). The card
  grids (`collectionGridClass`) count columns by container width – a page showing them needs
  `@container` on its `<main>`, or they stay one column.
- A presentation lies in a folder in Cloud (the user, 2026-11-17: no place of presentations'
  own, one works in projects and folders). `decks.cloudNodeId` is the file that stands for it
  (`services/deck-places.ts`); where that file lies says who sees the deck, through „Zugriff
  einschränken“: own files = the owner alone, an area for its people = those, an area of the
  workspace = everyone. `POST /cloud/nodes/:id/present` gives the same deck every time and
  links only a deck it made just then; `PUT /decks/:id/place` („Verschieben …“ in Slider, the
  dialog is Cloud's `DestinationDialog`) moves the file or makes one of the deck as it is;
  `POST /cloud/nodes/move` calls `followMoved`. Decks without a place stay as open as they were
  – nothing was moved for them. Slider's start page lists every deck one may see, last opened
  first, with pins; it has no folders (`deck_folders`, `decks.folderId` and their routes are
  still there, unused by the web). Not built: the file's bytes do not follow edits in Slider,
  renaming/trashing the file does not rename/trash the deck, and moves by the sync client or
  the Finder don't call `followMoved`.
- No „Entwürfe“ (the user, 2026-11-19: „es soll doch kein entwürfe geben. datein landen erstmal
  in Meine datein. außer natürlich die werden direkt aus einem Bereich/Ordner heraus
  erstellt“). The area `cloud_areas.home` went with migration 0129 (its files, events, agents
  and channel moved to the workspace's own area; its area channel became a channel „Entwürfe“
  there when that had one). A new presentation, document or PDF lies in its maker's own files,
  so only they see it (`placeNew` after `createDeckFromFile` in `routes/decks.ts` and the MCP's
  `create_presentation`; `documents.ts` / `pdfs.ts` `store`/`importPdf`; not template drafts,
  not sync) – made from a folder or an area it lies there: Cloud's „Neu › Neue Präsentation“
  sends `ui.place` as `/neu?ordner=` / `?bereich=` and `NewReview`'s `openDeck` places it
  (`usePlaceDecks`); the AI's `create_presentation` / `create_document` take `folder`/`area`
  (the chat's `move` still refuses own files → an area, so the AI makes it where it is to go).
  Access and place say the same in both directions: „Zugriff einschränken“ by the owner
  (`setDeckAccess`) moves the file – everyone: the workspace's own area unless it lies in an
  area of the workspace; only oneself or chosen
  people: one's own files, shared with those (`cloud_shares`, role view), so they find it under
  „Geteilt“ – unless it lies in an area for exactly those people. Sharing or unsharing that
  file in Cloud sets the deck's people (`followShares`). An admin changing someone else's deck
  changes the access only. The dialog offers „In den Bereich legen“ when everyone chosen is in
  one area for its people. Decks from before have no place and were not moved.
- The workspace itself is an area (`cloud_areas.root`, migration 0123 written by hand; one per
  workspace, made by `cloudContext` when missing, position -2 so every list has it first – the
  sync drive's top folders too). The user, 2026-11-18: „wie so n Art home“. Its name is the
  workspace's, read with the areas in `cloudContext` (the stored name is only what it was when
  made – nothing to do on rename); its people are all of the workspace (`toAreaDtos`,
  `setAreaMembers` refuses); not deleted, not renamed, always for the workspace; `parentId` of
  it means the top (`createArea`). Web: `isWorkspaceOwn` (`lib/areas.ts`) = it –
  no agents view, no „Personen …“, no „Löschen“, the dialog asks only „Wofür“. The side bar has
  no „Bereiche“ row any more: the workspace's row (its mark, `AreaMark`; „+“ = „Neuer Bereich“;
  it does not fold; an installation has one workspace, the user 2026-12-15) with the areas standing in under
  it. The page „Bereiche“ (its top tile is this area) is this area's third tab, where the others
  have „Agenten“: „<Workspace> Chat Bereiche“ (`AreaViews`; the user, 2026-11-19). Every
  area's crumbs start at the workspace, never at „Bereiche“ (`areaTrail` in `lib/areas.ts`); the
  workspace's own tabs carry its name alone. Every Cloud page has a path, and it starts at the
  side bar's row that is lit: the places of their own (Zuletzt, Dateien, Agenten, Aufgaben,
  Kalender, Post, Entwürfe, Verbindungen, Übersicht) their name alone – never „<Workspace> ›
  Agenten“, which read as the workspace area's agents (the user, 2026-11-23). An agent or folder
  follows the way one came (the user, 2026-11-24, after trying home-only paths – „springt hin und
  her“): opened from „Agenten“ „Agenten › <Agent>“ with „Agenten“ lit; from „Dateien“ (any tab)
  „Dateien › … › <Ordner>“ with „Dateien“ lit; from anywhere else (its area, a link, the search)
  through its home – an area's agent „<Workspace> › <Area> › Agenten › <Agent>“, the area's row
  lit; a workspace agent is one shared in no area (`areaId` null + `shared`, `agentArea`), its home
  the workspace's own area; an area's folder its area, one's own „Dateien“, a shared one
  „Geteilt“. How: `useOpenedFrom` (the page before, from `CloudLayout`'s `PageBefore`; kept in the
  history entry's state, so reload and „Zurück“ keep it; passed on to an agent's call and a
  folder's folder) and `CloudPage`'s `barRow` → `useCloud().barRow` → `NavRow`/`AreaRow` light
  that row alone (rows of the thing itself – its chat, a pin – by address).
- Cloud's pages do not scroll the window: `CloudPage` is as high as the window leaves, header
  and tabs stay, the content scrolls in its own box (the selection box's `scroller`). `fill`
  (the start page) gives the content that height, so its list and „Aktivität“ scroll each in
  itself from `2xl` on. A deck and the file standing for it are one thing: the start page
  drops the file from „Weiterarbeiten“ (`deck.cloudNodeId`). Below lg nothing floats: „Orte
  zeigen“ is Sender's `MenuButton` at the start of the page's head (`SenderMenuContext` from
  `CloudLayout`, label `Orte zeigen`; `CloudPage` sets it `null` for what it shows inside, so an
  area's chat or a mail beside the list brings no second one). An agent's page
  drops `fill` there: its chat keeps a fixed height (`100svh-20rem`)
  and the cards follow when the page scrolls – squeezed, its first line lay in `roll-away`.
- Opening a file (`ui.open`): a presentation becomes a deck in Slider, everything else is handed
  to the computer as a download – there is no big in-page view any more. `?datei=<id>` is only the
  „Details“ panel beside the list (facts, activity, versions). An area's colour is an accent or
  any `#rrggbb` (`cloudAreaColorSchema`) – paint it with `areaColor()`, never a class per colour.
- Which app a page belongs to: `lib/apps.ts` (`/cloud`, `/w/:id/dateien…` = Cloud; settings,
  usage, instance pages keep the app one came from – `back="app"` on `SettingsLayout`, `AppTabs`
  switch Gesamt / Cloud / Slider via `?app=`). Pages between the apps (`NEUTRAL`: `/`, login,
  mail links, legal, account…) wear the app they lead to – the login `returnTo`'s (`appOfTarget`),
  else the one last open, else Cloud (`appBetween`): logo (`AppLogo` in `LogoHeader`), tab title
  (`appTitle` turns a page's „| Slider“ into the app's name), icon and manifest. `index.html`
  names Cloud's; the router (`App.tsx`) and `AppHeader` put the page's app's tab icon in
  (`showAppIcon`, `APP_TAB_ICONS`). One web app (the user's call 2026-11-29: the office is one
  hostable service, its apps come one by one only as desktop apps, Cloud is all in one): the
  manifest and the Apple tile stay Cloud's on every page (`cloud.webmanifest`, `id` `/cloud`,
  shortcuts to `/slider`, `/writer`, `/reader`, `/sender`), so installing from any page installs
  Cloud, and the installed window moves between the apps like a tab (`desktopApp` `null`). The
  per-app manifests are gone; their start routes stay (desktop apps, old installs). Cloud the app wears the
  cloud (Figma „Cloud Mark“ / „Cloud App Icon“, the user's call 2026-11-17); the two boxes are
  the family's mark, for the website. One vector file in four places (`assets/cloud-mark.svg`,
  `public/cloud-favicon.svg`, `desktop/cloud/mark.svg`, the sidebar symbol `drive/cloud.svg`);
  the tile (`cloud-icon-*.png`, `desktop/cloud/icon.png` at 824 px in 1024) is a picture, made
  as Slider's is: `scripts/app-icons.ts` writes the guide's frames as layers into an Icon
  Composer document (`brand/logo/icon/Cloud.icon`, `Writer.icon`; the angular gradient drawn in a
  page as a conic one) and `ictool` exports it with the glass – drawn flat beside Slider's glass
  the frames looked different (the user's call 2026-11-18). The comment box is the same picture
  in all three (white edge 4, colour ring 4 – measure a new one against Slider's layer). The
  three app icons share one size (the user's call
  2026-11-18): the comment box 58 % of the tile, the guide's mark at 93 % about the middle;
  Slider's through its Icon Composer source (`brand/logo/README.md`). The Apple touch icon
  (`cloud-touch-icon.png` in `index.html`; `apple-touch-icon.png`, `<app>-touch-icon.png` kept, unused since one web app) and the manifest's
  `maskable` (`[<app>-]icon-maskable-512.png`) stand edge to edge on the tile's colours –
  iOS, Safari's „Zum Dock hinzufügen“ and Chrome cut their own shape; the 824-of-1024 picture
  there stood as an icon inside their icon (2026-11-23). After new pictures bump
  `?v=` (manifests, `lib/apps.ts`, `index.html`) and delete `desktop/node_modules/.<app>-dev`.
- One look: pages share the 16px side margin (`px-4`, as the header) and the header's logo stands
  7px further in from `lg` on every page (`AppHeader`, `LogoHeader`: the axis of Cloud's and
  Sender's side bar icons, bar or not); Cloud's details panel wears `glass-floating`
  at the width of Slider's `SidePanel`; colours are mixed in `ui/ColorMixer` (no native dialog).
- A click on a file shows its details, „Öffnen“ or a double click hands it to the computer.
  Folders: round, white/black by mode, a colour of their own (`cloud_nodes.color`, „Farbe …“);
  pinned to the side bar per person (`cloud_pins`, „Anpinnen“ / „Lösen“, `CloudHome.pins`).
- Trash across the apps: „Löschen“ of a presentation sets `decks.deleted_at` (`trashDeck`) –
  `deckAccess` answers 404 for it and `openToViewer` keeps it out of every list; `…/restore`
  and `DELETE …/trash` take `'trash'` as the gate. `sweepDeckTrash` clears after
  `DECK_TRASH_DAYS`. Slider's tab „Papierkorb“ lists only presentations (`TrashedDecks`); Cloud's
  „Gelöscht“ shows them above the files. „Papierkorb leeren“ in Cloud clears files only. A
  template being designed and the other `deleteDeck` callers still delete for good.
- Meant to end as a drive on the computer like Nextcloud or Box (open in the matching program,
  save back), natively: File Provider on macOS, Cloud Files on Windows, no WebDAV. Keep node ids
  and versions stable; do not add in-page editors that such a client would bypass.
- For that client: `GET /workspaces/:id/cloud/changes?cursor=` (`services/cloud/sync.ts`) tells
  what changed since the cursor – `nodes` as they are now, `removed` ids, `reset` to start over
  (who sees what changed, or away longer than `CLOUD_REMOVED_DAYS / 2`). `cloud_nodes.changed_at`
  and the rows of `cloud_removed` are written by triggers (migration 0110), never by code, so a
  new way to change files needs nothing; a new column a copy must hear of goes into the trigger's
  `UPDATE OF` list. The cursor trails the database clock by 10 s (stamped at the change, seen at
  commit), so late changes come twice – answers must stay safe to apply twice. In it: own files,
  areas, and under the root `shared` („Geteilt“, only when there is something) what others
  shared from where one does not see. Shares stamp no file: they are part of the view's hash, so
  a share given, changed, taken or run out resets; a folder moved into or out of a shared one
  brings what is in it along (`moved` in `syncChanges`). Uploads take `ifVersion` (the version
  the change was made on, `none` for a new file) and answer 409 `cloud_conflict` otherwise.
  A client signs in like the desktop app (session token as the cookie, no `Origin`).
- macOS drive: `desktop/drive/` (Swift, File Provider replicated extension + `cloud-drive`
  helper), built by `build.sh` with the command line tools alone (no Xcode project);
  `--dev-app` wraps both in an app of its own to try it. One domain for the account (`cloud`,
  no display name), at its top a folder per workspace (the user, 2026-11-17: one is in several
  and switches) – the extension asks `GET /api/workspaces` itself – in each one's own files and
  the areas; deleting goes to Cloud's „Gelöscht“. Ids: `ws:<workspace>`, `root:<workspace>:<id>`,
  a node's own id (its workspace is looked up in the kept lists). Server and session reach the
  extension in the drive's `userInfo` (`cloud-drive set <server>`, token on stdin; it removes
  drives of the old kind with `.preserveDirtyUserData`, which leaves unsent changes in a dated
  folder beside it in `~/Library/CloudStorage`). No app group, on purpose: macOS grants one only with a provisioning profile
  (`taskgated-helper: Disallowing … no eligible provisioning profiles`) and an unsandboxed helper
  cannot write the group's folder. Signing asks the keychain on the user's screen: say so before
  running `build.sh`, and pass the identity by hash – `security find-identity -v` lists a revoked
  certificate too, and what that signs is blocked as malware. A test app outside /Applications
  needs `lsregister -f <app>` and `pluginkit -a <appex>`; then the drive shows under
  `~/Library/CloudStorage`, but answers FP -2011 („Sync is not enabled“) until the user switches
  the provider on in System Settings (Login Items & Extensions → File Providers). Tried by
  hand against a scratch server (dev login, own port): list, open, create, rename, move, change,
  delete, the server's changes after `signal`, and a change on both sides (the server's stays,
  the Mac's goes up as „… (Konflikt)“). No automated test. In zsh `log` is a builtin: read the system log with `/usr/bin/log`.
- Cloud desktop: `desktop/cloud/` – an app of its own beside Slider (`eigen.office.cloud`), a
  window on the server's `/cloud` in Slider's tab window (`tabs.mjs` with `app`: home is the files, a
  folder a tab of its own, the tab follows into folders and closes on leaving them) plus the drive; no local API, nothing kept but the session
  (safeStorage). Signs in like Slider through `/desktop-anmelden`, with `app=cloud` so the code
  comes back on its own scheme (`slider-cloud://`, `DESKTOP_SCHEMES`). From the repo:
  `bun run --cwd desktop cloud` (`CLOUD_SERVER`, `CLOUD_USER_DATA`; `CLOUD_NO_BROWSER=1`
  prints the sign-in link instead of opening it). Packed: `cloud:app` (`cloud/builder.json`);
  its `after-pack.cjs` takes the drive from `desktop/build/drive` when built with
  `DRIVE_BUNDLE_ID=eigen.office.cloud` – electron-builder signing over the extension's own
  entitlements (sandbox, network) is untried. The app calls `cloud-drive` only when it lies beside its binary.
- In the Finder the place is called „The Office Cloud“ (the user's call, 2026-11-17): the app's
  and the drive extension's `CFBundleDisplayName` (`cloud/builder.json` → `mac.extendInfo`,
  `drive/Extension-Info.plist`) – and, because the Finder names a provider by its app's name,
  the product name: the packed app is „The Office Cloud.app“ (folder
  `~/Library/CloudStorage/TheOfficeCloud`). `CFBundleName` alone must not be changed: Electron
  finds its helper apps by it („Unable to find helper app“). `app.setName('Cloud')` stays – the
  data folder (`Application Support/Cloud`) and safeStorage's keychain key go by it, another
  name signs the user out. Built that way on 2026-11-17 (`drive/build.sh` with
  `DRIVE_BUNDLE_ID=eigen.office.cloud`, `cloud:app`, `cloud/sign-dev.sh`, started with
  `open --env CLOUD_SERVER=… "The Office Cloud.app"`); the Finder itself no agent has looked
  at. An app built under an older name keeps its place in the Finder until its drive is removed
  (its own helper's `signout`), `pluginkit -r <appex>`, `lsregister -u <app>` and the build is deleted.
- The drive's icon in the Finder's sidebar is a symbol, not a picture: `CFBundleSymbolName` in the
  extension's Info.plist names `officecloud` in its `Assets.car` (`drive/cloud.svg`, one weight).
  Its shape is the user's own drawing in Figma (Brand Guide → „Cloud Icon Varianten“ → „Boden
  als eigene Linie“, frame „Symbol“, 2026-11-17): the cloud's circles as one line, its floor as a
  line of its own in front, the box filled. Take changes from that frame (its vectors are filled
  paths already, scaled into the template's `Regular-M` box) – do not redraw it. A symbol takes
  filled paths only.
  Only Xcode's `actool` compiles it (command in `drive/build.sh`), so the compiled
  file is checked in. The Finder shows a new one after `killall Finder`.
- Two desktop apps, each by itself (the user's call, 2026-11-17: handing pages from app to app
  did not hold up; since 2026-11-19 Cloud's app shows the others' pages in its own tabs, see
  „Cloud's app shows Slider and Writer“): no way across in a desktop app – `desktopApp`
  (apps/web `lib/apps.ts`, set only with Electron's user agent) takes the app switcher's menu
  away. The web app is one, Cloud with every app (the user's call 2026-11-29, over 2026-11-24's
  „each installed web app is one app, save Cloud“): installed it keeps the menu and moves between
  the apps in its own window. A page of the other app reached anyway (a presentation
  opened from the files) goes to the browser: `inBrowser` as `elsewhere` in both mains, which
  page is whose in `SLIDER_PAGE` / `CLOUD_PAGE` there (as `appOfPath`). No `…://open` links, no
  menu setting. macOS starts a link's app (the sign-in's `…://auth`) without arguments, so the
  repo clones carry `Resources/app` leading to the repo's main (`scripts/dev-name.mjs`; `--make`
  makes the clone only). Slider's clone needs `bun run start` once (the staged API).
- Cloud's folder tabs (`openFromHome` in `tabs.mjs`): home shows the folder at once (its
  router's step) while the tab loads the same page behind it and takes over when its title is
  the same – a tab picked right away showed a blank page and the list jumping back.
- The drive never refuses a change to a fixed place (`root:…`, „Meine Dateien“): the Finder
  writes on it by itself (last opened, view attributes); an error from `modifyItem` leaves the
  place „not uploaded“ – a cloud with „!“ beside its name – and the system asking again. It
  answers with the place as it is. Check: `fileproviderctl evaluate <place>` → `isUploaded = 1`.
- The drive's top folders (areas, „Meine Dateien“) carry no cursor: `enumerateChanges` tells all
  of them every time and those that went (`Store.left`, kept). Compared with the store's own
  list they never changed – any other call (`refresh`) had taken the new name in before the
  Finder asked, so an area renamed in Cloud kept its old folder name (seen 2026-11-18, „Writer“
  for „TestBereich“; right after the new build).
- The drive's folders lie as the areas do (the user, 2026-11-19: „wenn ich im Workspace drin
  bin, dann ist das der Bereich“): the workspace's own area is no folder – `changes` tells it
  as a root of kind `workspace`, the extension keeps it as `Store.home` and lays what is in it
  into the workspace's folder (`ws:…`, which then takes new things: `Account.place`); an area
  under another (`CloudDriveRoot.parentId`) is a folder in that one's (`folderOf`, `Items.swift`),
  names free per folder. A Mac that knew the flat way begins anew (`Anchor.layout`) and is told
  the old folder went (`Store.left`). Not kept apart: a folder in the workspace's own area
  called like an area beside it. Put on this Mac on 2026-11-19 (the recipe under „The Cloud
  app's tabs“): the drive stayed on, began anew (FP -1002 once), and `find` in
  `~/Library/CloudStorage/TheOfficeCloud` showed the old folder gone and „Website“ in „EC“.
- Installing „The Office Cloud“ (measured 2026-11-18, macOS 27, the ad hoc `cloud:dmg` in
  /Applications): the first start after sign-in registers the extension and adds the drive by
  itself. Without more, macOS writes a new drive as off (`fileproviderctl dump` → `enabled: no`,
  FP -2011) until the user switches it on, and no call does that (Apple's forum). What turns
  it on from the start is the extension's own word, `NSExtensionFileProviderEnabledByDefault`
  in `Extension-Info.plist` (found in fileproviderd's `FPDProviderDescriptor`, in no SDK header;
  Nextcloud's client does not set it): measured with throwaway apps of fresh bundle ids, ad hoc
  signed, outside /Applications – without the key `set` exits 2, with it 0 and `enabled: yes`
  at the first add. Not seen: a first install of the real app on a Mac that never had it (this
  one was switched on by hand before the key). Never by force (no `pluginkit -e`, no writing
  fileproviderd's lists). Two test drives of one name collide (`CloudStorage/<name>` is one
  provider's, Cocoa 516) – remove the first with its helper's `signout`. For a drive that is
  off all the same (the user's switch, a system not taking the key) the app leads there:
  `cloud-drive set` exits with 2 when off, `askForDrive` asks once and opens
  `x-apple.systempreferences:com.apple.ExtensionsPreferences?extensionPointIdentifier=com.apple.fileprovider-nonui`
  (the sheet „File Providers“ with the app's switch – seen; `…LoginItems-Settings.extension`
  shows the login items only), looks every 2 s and opens the folder once it is on; the 30 s
  timer asks again for a drive that was not there, so no new start is needed; Konto › „Im Finder
  zeigen“ is the way back. Switched on once it stays on over a new build put in the same place
  (new signature, new extension UUID). Started outside „Programme“ (the disk image) the app
  asks to move itself (`moveToApplications`, a no is kept in `userData/stays`; quitting with the
  question open counts as a no). Not clicked through by an agent – the terminal has no
  assistive access: the question's two answers, the way from off to the open folder, the menu
  item. A terminal listing `~/Library/CloudStorage/TheOfficeCloud` hangs („Operation timed
  out“) until the user allows it that drive (TCC) – ask the helper or `fileproviderctl`
  instead. One window's picture without bringing it to the front: its number from
  `CGWindowListCopyWindowInfo`, then `screencapture -l <number>`.
- „Öffnen“ in Cloud's app opens a file where it lies in the Finder (`window.cloudDesktop`,
  `features/cloud/lib/computer.ts` ↔ `desktop/cloud/start-preload.cjs`, `cloud:open` /
  `cloud:local` in `main.mjs`): `cloud-drive path <workspace> <node>` asks the system for the
  place (item ids are node ids), `shell.openPath` hands it to its program – the system fetches
  it first, what is saved comes back as a version. `cloud-drive local <workspace>` lists what
  the system has materialised; those files carry „Auf diesem Computer“ (asked every 15 s). No
  drive or no place: the browser's download, as on the web.
- Cloud's window shows two tabs side by side (`app.split` in `desktop/tabs.mjs`, the button
  top right in the bar once there are two tabs): `beside` is the tab in the other half, `active`
  the half with the keys – a pick in the bar changes that one, a click into the other half
  swaps them. Files dragged in a page carry their ids (`features/cloud/lib/drag.ts`,
  `application/x-cloud-nodes`), since the other page shares no memory with this one: a folder
  or the page beside takes them, a tab in the bar takes them into its folder (`tabs:drop` →
  `cloud:drop` in its page) and comes to the front when something is held over it. Slider's
  window has none of this.
- Cloud's tabs: a folder and an area each have one (`tabOf` in `cloud/main.mjs` – an area is a
  folder too, for side by side), and „+“ in the bar (`app.newTab`) opens one at the start
  („Zuletzt“) that is `free`: it shows wherever one goes in it instead of closing when it leaves
  a folder. Only tabs on a folder or area are kept for the next start.
- `desktop/scripts/stage.mjs` copies every workspace's `package.json` the lockfile names (a new
  package missing there → „lockfile had changes, but lockfile is frozen“) and what the API reads
  beside its sources (`packages/templates/library`, the icon sets). It clears `build/app` and
  `build/bin` only: `build/drive` is Cloud's.
- Tables `cloud_*` (migration 0106). A node is a file or a folder; `area_id` set = in an area,
  `null` = its owner's own files. Names are sealed like deck titles → listing, sorting, searching
  and „is that name taken“ happen in the server (`tree.ts`, `searchNodes`), never in SQL; only
  `extension` is plain (filters and sums by kind). Recursion (what lies in a folder) is a walk
  level by level (`descendantsOf`, `folderStats`), no raw recursive SQL – it runs alike on PGlite
  and postgres-js.
- Rights in one place (`context.ts`): area by workspace role (admin manage, member edit – manage
  for the area's founder –, reviewer/viewer view; a `members` area only for its people and
  admins), one's own files nobody else's (not the admins' either), shares add for the shared node
  and what is in it. Someone reaching a folder through a share never sees the folders above it
  (`sharedRoot` cuts the path).
- Bytes: `workspaces/<id>/cloud/<nodeId>/<versionId>` in the blob store (sealed as everything).
  `BlobStorage.putStream` writes and seals as the bytes come in – files are never held whole
  (`putBlobStream` falls back to `put` for stores without it). An upload of a name that is there
  becomes its next version; its bytes were stored before that was known, under a key of their
  own – so a file's bytes are deleted by its versions' keys, not only its prefix (`blobs.ts`).
  A restored version points at the bytes it came from; storage counts a key once (`cloudBytes`).
- Uploads: whole (`POST …/cloud/files?name=…`, the bytes as the body, XHR for progress) below
  32 MB, else tus at `/cloud/tus` with a store of its own (`cloud-tus.ts`, 200 open uploads per
  account – a dropped folder is hundreds of files; deck tus keeps 3). A dropped folder's
  structure rides along as `path`.
- Shown as pages: a PDF, or an office file drawn as one by the server Chrome (P7a), page by page as JPEGs from the server (`pictures.ts`), kept beside the version.
  No PDF in an iframe: the app's CSP forbids frames, and the look stays ours. Uploaded HTML/SVG
  is sent as text or with a sandbox CSP, everything unknown as a download.
- Deleted = `deleted_at` on the node and everything in it, `deleted_root_id` naming what was
  deleted; restoring brings back exactly that. The hourly sweep (`sweepCloud`) clears „Gelöscht“
  after 30 days, unnamed earlier versions after 180, and own files of accounts that are gone.
- Files count in the workspace's storage (`StorageBreakdown.files`) and show on `/instanz`
  (tile and column) and in the admins' `…/dateien/uebersicht`.
- An export kept in Cloud („In Cloud ablegen …“ in „Exportieren“, „Als PDF ablegen“ on files –
  no dialog, each PDF beside its file, a line in the uploads tray while made (`makePdfs`), its
  name opens it; `POST /cloud/nodes/pdf` takes `CLOUD_PDF_BATCH` (10) ids, drawn one after
  another, each a hit on `aiLimits().pdfs` once its place takes it (edit right, room), named as
  the PDF will be (a presentation's: `fileBase(deck)`) for the same-name check; `services/edits/export.ts` `keepInCloud`) goes in without `keepBoth`:
  one of its name there gets it as its next version. `cloudFreeName` strips a trailing number,
  so a kept-both second „X – Folie 2.png“ would be called „X – Folie 3.png“. A presentation's
  file is exported as „Exportieren“ does (workspace fonts) when the caller may edit it, else
  Cloud's preview PDF.
- Scratch look at it: copy `e2e/playwright.config.ts` with own ports and data dir; the dev login is the workspace's admin. Open: a member removed from a workspace
  leaves their own files behind unreachable (cleared only with the account); content search;
  realtime (lists refetch every 30 s).

„Verbindungen“ (Cloud's side bar, `services/cloud-connections.ts`) is the other direction of MCP:
Slider as the client of services outside. A connection is one person's in one workspace, its
sign-in sealed in the row; agents get three constant tools (`list_connections`,
`connection_tools`, `use_connection`) instead of every service's tool list, and use the
connections of whoever wrote. Adding one is the person's alone, on the page – no agent tool
connects an address (prompt injection would make it reach a server of an attacker's choosing).
Every request goes through `safeFetch`; tools without
`readOnlyHint: true` run only with the person's switch (`may_change`), which no agent tool sets.
Tests reach a made-up service through the injected `fetch` (`outside` in `cloud.test.ts`) – never
a real one. Figma's server reportedly registers only clients on its own list, so there the
sign-in may be refused; the row then says why.

A connection may also be a plain HTTP API (`kind: 'api'`, migration 0147): a base address, how it
signs in (`api.auth`: none, bearer, a header of its own, basic – the secret sealed in `auth`, put
on by the server only, cut out of every answer as „[Schlüssel]“) and optionally an OpenAPI JSON
read once into `tools` (`operationsOf`; YAML only where `Bun.YAML` exists – not under vitest).
Agents call it with `call_api` (method, path, query, body): `apiTarget` keeps the path below the
base (no `..`, `//`, encoded dots/slashes, `?`/`#`), GET/HEAD read, anything else needs the switch,
redirects are reported and never followed (the key would go along), 1 MB / 30 s, 60 calls a minute
(`aiLimits.apiCalls`); adding and checking 20 a minute. An agent may `propose_connection`: a row
in `state: 'proposed'` that reaches nothing until the person connects it on the page (the same
address and kind, its key typed there). A new address that does not answer is not kept: 422
`connection_failed` – the page then offers the API fields (`looksLikeApi`) or opens an agent under
the field (`?agent=`, `AgentChat` from `components/AgentChat.tsx`) with the person's words as order.

„Zuletzt“'s „Ungelesen“ (user 2026-11-20: unread mails and chats belong on Cloud's start): the
same server list and rows as Sender's „Aktuell“ – `useUnreadNow` (`/sender/unread`, asked anew by
the side bar's counts + mail threads' stamp, so a read one goes) and `UnreadRow`, links through
Cloud's `SenderProvider` paths. At most 5 (all when its widget has a fixed height), newest first,
no „all“ link (the side bar has the rest); „Alles gelesen.“ when nothing is unread. Slider's
own start is „Präsentationen“, not
„Zuletzt“ – nothing there. A colleagues-only mail shows the group mark as in the side bar.

Gone since 2026-12-15 (the user: the starts empty): `/cloud/focus`, `/cloud/summary`, `cloud-focus.ts`,
`cloud-news.ts` – history below. „Zuletzt“'s „Für dich“ (user 2026-11-24: an AI overview „was steht für mich an“ over all apps,
only what wants something of one): page-wide under the field, Sender's headline look
(`ForYou.tsx`, `services/cloud-focus.ts`, `GET /cloud/focus?ai=0|1`). The server finds the
entries, the AI only words them (a line each, a headline, the order; `act: false` drops one) and
never adds one. Sources, all with a state that ends: Sender's triage groups mentions / direct /
requests (`triageEntries`, mails only `forAi` into the prompt), open `cloud_agent_asks` for one,
unseen shares (`newSharesWithMe` – never `listNodes({scope:'shared'})` or `listDocuments`: they
mark shares seen), to-dos due by tomorrow, today's events, open Slider/Writer threads where the
last word is not one's own and that name one (`mentionsIn` on the decrypted bodies), answer one,
or lie on one's own deck/document – one entry per deck/document. Calendars read no attendees,
so there are no invitations to answer yet. The web shows `plain` at once (every 60 s) and joins
the AI's lines by key; the server keeps its answer while only some entries went, but once one of
the two it names first is gone the headline is the count again. A share row opens the shared
folder or file itself (opening it marks the share seen, `seeShare`); a mailbox calendar slower than 3 s leaves the day out; the
list is asked anew each time „Zuletzt“ opens.

Cloud's and Sender's „Aktuell“ are empty for now, the widgets and their board gone with the
overview (`Triage`, `SenderStart`, user 2026-12-15) – what follows is history. „Zuletzt“ was widgets (`features/cloud/home/`, user 2026-11-25: „so frei wie möglich“, as Apple /
Samsung home screens). `layout.ts` is the model: a list `{id, type, w, h, look, title, text?, x?,
y?}` – `w` in twelfths (3 4 6 8 9 12), `h` `'auto'` or 1–12 rows of 72 px (gap 24 included),
`look` Ohne / Glas / Fläche / Linie, `x`/`y` its cell (column of twelve, row). One of each kind,
notes as many as one likes. Kept per browser in localStorage (`slider.cloud.home.v1:<user>:
<workspace>`, `createStoredStore`, crossTab) – on purpose, not on the account (user 2026-11-25:
phone and desktop each have their own). Placed freely (user 2026-11-26: „frei platzieren auf dem
feld also auch reihen boxen frei lassen“ – replaces the ordered grid of 11-25): `arrange` gives
each its spot – placed ones top down at their row, or the first free place _below_ it when
something is in the way (never above, so empty rows and cells stay), the one being moved/stretched
first (`first`: what is in its way yields – unless it reaches less than a row into one above,
then it goes snug below that: a pinned stack of auto heights has each row start inside the one
above, so without this a mere Überschrift toggle shoved the widget above away); never placed ones (the default, layouts from before)
first-fit from the top in order = the old CSS dense packing, so such a page looks as it did. The
first change pins every widget where it is seen (`pinWidgets`), a drop keeps what it pushed down
(`settleWidgets`, on the full 12 columns only – on 6/1 the rows are a stack, kept pushes would
pull apart what stands side by side wide); growth of an auto-height widget only pushes at render,
never saved. `parseLayout`
drops unknown kinds and doubles and clamps fields (x to 12 − w), nothing stored = `DEFAULT_LAYOUT`.
`HomeBoard.tsx` puts each box at its spot in a CSS grid of 4 px rows (`gridRow`/`gridColumn`
explicit): 12 columns from 960 px, 6 from 560 (x scales), else 1 (a stack in row order) – frozen
while arranging (the panel takes 400 px), with four free rows below the last to drop into.
While arranging, `RecentPage` hands `CloudPage` no nodes – no file is picked, so its ⌫ / ↵ / ↑↓ /
⌘A cannot act under the widgets; keys wait while a corner is held.
„Anpassen“ (page head) opens `HomeCustomize.tsx`, a `SidePanel` with `data-cloud-panel` (the page
gives way) and `data-own-drag` (no marquee): the picked widget's Breite / Höhe / Hintergrund /
Überschrift / Entfernen, below every widget – a click adds it at the end, a drag drops it where
it goes; one already placed is scrolled to. On the page in that mode: drag to move, the corner
to resize (snaps to the widths and rows), the round „–“ on its corner takes one off, ⌫ the picked,
arrows move it, Esc deselects then ends – a capture listener so CloudPage's ⌫ / arrows (files)
do not run. Dragging (move and from the panel) is `@dnd-kit/core`: mouse after 4 px, a finger
after resting 250 ms (before that the page and the panel scroll), Esc cancels, the drop's click
is swallowed, `DragOverlay` lifts a card. Where it lands is ours (`cellAt`): its top left corner
(pointer minus where it was grabbed) snapped to the nearest column and row; each preview is tried
on the layout as the drag began (`startRef`), so what it pushed comes back when it goes on; arrows
step a cell. Auto-scroll is ours too
(`autoScroll={false}`): dnd-kit scrolls only what holds the dragged node, the panel for a new one.
The corner is own pointer code with `setPointerCapture` + `touch-none` (no library resizes a
content-height grid; wider only up to the field's right edge); „–“ and the grip have 40 px hit areas. Where less than 640 px of
the page would stay beside the panel (phone, iPad, a window under ~1300 px) it is a sheet below
(`SidePanel side="bottom"`, 50dvh, at most 720 px wide, no `data-cloud-panel`): the page keeps its
width and columns, the grid gets 50dvh bottom padding, a drop over the sheet adds nothing, the
page scrolls in the 64 px band above the sheet (not over it – a new one is picked up there).
Cards in a widget („Weiterarbeiten“, „Präsentationen“, `useColumns`) count with the width it has
on the page (`Frame.widen`: the grid's frozen width minus now, × span / columns) – counted on
the narrower page beside the panel, cards went and came back and their pictures flickered.
„Breite“ hides at one column. Touch checked in Chromium emulation (CDP
`Input.dispatchTouchEvent`), not on a real iPad/iPhone. Content is `inert` while arranging. „Standard wiederherstellen“ toasts with
„Rückgängig“. Each widget owns its queries (`widgets.tsx`), so a removed AI widget asks nothing;
„Auftrag“ only with `canCreateDecks`. Empty widgets say so in a line instead of vanishing.
The order field stands on top of every overview (user 2026-11-25: „die leiste soll über der
übersicht sein und basically die auftrag leiste sein“): „Für dich“ carries it over its sentence
(an agent of one's own told what the overview shows, its chat right there); „Auftrag“ alone is
the field without the overview – rivals (`BoardSpec.rival`): adding one swaps the other in place,
a layout kept with both keeps „Für dich“. Every overview is a board (user 2026-11-25: „alle
übersichts seiten sollen so widgety customizable sein“): `HomeBoard` takes a `BoardKit` (`kit.ts`:
spec with store key, kinds, defaults – plus names and views); „Heute“ and „Notiz“ are on every
board (`frame.tsx`, with the contexts and `WidgetHead`). Sender's „Aktuell“
(`slider.sender.aktuell.v1`) is `Triage`'s kit (Post's „Übersicht“ with `slider.sender.post.v1`
was taken out again 2026-11-29 – the user: „mach aus post die übersicht seite wieder raus“):
„Für dich“ (field + sentence) or „Auftrag“ (the field alone, its rival), „Heute und diese Woche“, „Ungelesen“ (the groups, one widget – they
come and go); one `useTriageState` per page in a context. Kits are made on first draw, not at
module load: Sender reaches Cloud's board through `@/features/cloud`, which imports Sender – a
top-level `SHARED_DEFAULTS` spread was a TDZ crash of the whole app. Before the look comes only the
board's first of its widgets (`lead`) shows the skeleton or „Erneut versuchen“, whichever it is.
The panel, the corner's cover and the lifted card go to `document.body` (`createPortal`): in
„Post“ the board stands in the mail list, whose fade (`roll-away-list`, a mask) cut anything fixed
in it away – the panel was invisible. Arranging, Sender's scrollers get 20 px room at the side (the
„–“ stands 16 px out); a folder or search ends the arranging, pull-to-refresh is off meanwhile.

## Writer – text documents (`packages/odt`, `services/documents.ts`, `features/writer/`)

- A document is a Cloud file (`.odt`): its id is the node's, rights are Cloud's (`canEdit` from
  the node's access, `canComment` from the workspace role). The text has no rows of its own: the
  file is the truth. Other text files (`.txt`; Word went 2026-11-30, RTF
  with P7a) are turned into `.odt` on import (`textOdt`), never edited in place.
- `packages/odt` reads the file into blocks (paragraphs with runs, tables, lone pictures) and
  writes single operations back into the XML (`OdtDocument.apply`); what it does not know stays
  in the file untouched and comes to the editor as a `locked` paragraph. New paragraphs and cells
  are written in the file's text format (`Text_20_body`), as the editor draws them – with
  `Standard` the page looked different after a reload.
- Editing: `editor/engine.ts` (no React) owns the model, one `contentEditable` root and the
  selection. Typing goes through `beforeinput` on the model, never through the DOM (composition
  is read back from the DOM once it ends). Sent 600 ms after the last change as the steps between
  the state sent and the state now (`stepsBetween`, at most `MAX_WRITER_OPERATIONS` a request,
  `clientEditId` + `baseSeq`); others' steps come over SSE (`document` event) and are applied
  around what is being typed. A refusal or a gap in `seq` reloads the document (`resync`).
- Pages are drawn, not real: one flow of text laid over white sheets; `lib/paginate.ts` pushes a
  block that would cross a sheet's end to the next sheet (`--push`). The thumbnails on the left
  are copies of the flow's children. Printing uses the same flow with the gap between sheets 0
  (`@page` takes the document's size).
- Comments hang on a paragraph id and a range of its text (`WriterAnchor`); typing moves them
  (`movedRange`). They show left or right of the sheet, on the side their words are on; below
  980 px of stage there is no room, the one in use lies over the page.
- `--selection` is not a global token: `selectionStyle(me.color)` sets it on the editor's root.
  Without it marks, the picked thumbnail and picture outlines draw nothing.
- Looking at it: the dev servers need a real login; a scratch API + Vite on own ports with
  `AUTH_DEV_LOGIN=true` and an own `DATA_DIR` signs in by itself. In Playwright the text is
  `.writer-stack .writer-flow [data-p]` (the thumbnails hold `.writer-flow` too).
- Desktop: `desktop/writer` is Writer's own app (scheme `slider-writer`), tabs from
  `desktop/tabs.mjs` with its own bar (`app.bar`); menu and bar speak to the page through the
  `writer:desktop` event (`hooks/useWriterDesktop.ts`).
- Desktop apps' sign-in (Cloud, Writer, Sender, Reader): the session/server code is one shared
  `desktop/session.mjs` (`readSession`, `keepSession`, `keepServer`, `lastServer`, `serverOf`,
  cookie helpers), listed in each app's `builder.json` `files` like `hosted.mjs`/`tabs.mjs` – a new
  shared module must be added there or the packaged app misses it. Paths are read on call, after
  the app has set `userData`.
- Bibliothek (`/w/:id/dokumente/bibliothek`): Slider's library pages (`useLibrary().app ===
'writer'`). „Vorlagen“ there shows only what a text document starts from (`DocumentTemplates`,
  the four of `lib/templates.ts` = „Neues Dokument“; a click makes a document) – no presentation
  designs, no upload of one (the user's call 2026-11-18). Open: own templates from a file.
- Tables: a row holds only its real cells (`colSpan`/`rowSpan`, covered cells are not in the
  model); `writerTableGrid` (shared) says which column a cell stands in – never count a row's
  cells. Merging, splitting and rows through a merged cell go up as one `setCells` (the whole
  layout: which paragraphs stand in which cell), a dragged column border as `setColumns`; plain
  tables keep `insertRow`/`removeRow`. `lib/model.ts` `shapeCells` is what both the sender and
  `applySteps` run, so they cannot drift apart. A column come or gone (`insertColumn`,
  `removeColumn`) is the same `setCells` with `columns` – the only step that may change how many
  columns a table has; without `columns` a layout of another width is refused. The new column is
  as wide as the one the caret stood in, then all are scaled: the table keeps its width.
- A format's own look for the whole document is the step `setFormatLook` (`engine.restyle`,
  `restyleToSelection`): the server writes it into the file's NAMED style (font declared in
  styles.xml – `Styles.fontName(family, 'styles')`; content.xml's names do not count there), the
  client does the same through `setFormatLook` in `model.ts`. `formats` is state like the page:
  in the undo snapshot, `sentFormats` beside `sentBlocks`, `formatSteps` go out BEFORE the
  paragraphs' steps, `applySteps` hands back `formats`. A paragraph follows only where its `look`
  said what the format said (a size of its own in the file's automatic style stays).
- Line spacing of a paragraph's own is `lineHeight` on the paragraph (not in `look`, which stays
  the format's): `fo:line-height` in percent in its automatic style, `engine.lineHeight(n | null)`,
  read with `engine.lineHeightNow()`. Spacing in points or „at least“ in a file is not read as
  the paragraph's own; it stays in `look`.
- Font and size by hand are run marks like colour (`setFont`/`setSize`, `engine.font`/`size`,
  read with `fontAt`/`sizeAt`: the one value, `null` when several). A mark is only what differs
  from the paragraph's look – the reader sets it so, the model drops it when it equals the look,
  the writer compares `run.font ?? the paragraph's` with what the stretch's style says and
  writes `style:font-name` (+ `-asian`, `-complex`) / `fo:font-size` only then. A family the
  file has not named gets a `style:font-face` in content.xml (`Styles.fontName`).
- Pictures: one standing alone is a locked paragraph of its own (`isPicture`, step
  `insertPicture`; „Bild einfügen“ with the caret in an empty paragraph). One in a line of text is
  a run of the one character `WRITER_PICTURE_CHAR` (U+FFFC) with `picture` – every offset
  (comment anchors, find, `stepsBetween`) counts it as one, and it goes up in its paragraph's
  `setParagraph`. `normalize` never joins such a run with a neighbour; `marksAt` reads the words
  around it. The file: a `draw:frame text:anchor-type="as-char"` – read as that run only when the
  picture can be shown (else the paragraph stays locked); a paragraph of nothing but such frames
  reads as one standing alone. Written, a frame the file brought is kept as a node (name, style,
  title) and only its size set (`frameFor`; `spareFrames` hands it on when the paragraph was
  parted or joined in the same batch). The view draws it as `img[data-inline]`; `pointAt`,
  `textOf`, `domOf`, `read` count it as one character – a new walker over the text must too.
  Clicking picks it (selected as its character; `pickedOffset`), the corners (`.writer-handles`,
  both kinds) size it in its shape; one standing alone is sized as remove + `insertPicture` (a
  new id). Pasting takes a picture only from this document (`fromHtml` compares its `src`).
- AI (`services/document-ai.ts`, `writer-ai.ts` in shared): a comment handed to it (✨ in the
  field, ⌘↵, „An die KI geben“ in a comment's menu; only who may write). It gets the whole text as
  `<p id>` lines with `**bold**`, `*italic*`, `<u>`, `[link](…)` and answers with one
  `edit_document` call (replace, insert, delete by paragraph id) – written as one step with
  `editDocument(…, { apart: true })`, a version of its own, never merged into someone's typing.
  The steps that take it back are kept with it (`undo`/`redo` on `document_ai_proposals`): the
  card under the comment takes it back and applies it again. Words without a call are its answer
  (`answered`). The run is not a queue job: it lives in the server's process (`running`), a row
  left `running` past the limit reads as failed. Told live with the `comments` event. Open: it does not make tables or pictures.
- The document's pill, top right, is a presentation's with „Drucken“ where that has
  „Präsentieren“: Drucken (⌘P), Exportieren (⇧⌘E, the file's download), ✕ – in the desktop app
  the tab bar has them (`documentItems` in `desktop/tabbar/tabbar.js`). No tracked changes:
  decided against (2026-11-19), like presenting it is not Writer's.
  Then the page counter „1 / 6“ (`PageCounter`, a presentation's `SlideCounter`; alone in the
  pill in the desktop app); the word count stands quiet beside the saved state.
- The pages lie left as a presentation's minimap (`PageStrip`): no name, no numbers, a bracket
  over what is in the window (written straight to the DOM on scroll), dragged it scrolls the
  document, a click leads to the page. Strip heights map per page, the gaps between pages count
  as nothing (`toStrip`/`toDocument`). The name is renamed in the list, not in the document.
- The tools stand at the right edge in two parts, top and bottom (`WriterToolbar`, buttons
  `sm` as a presentation's tool bar). No search button: ⌘F.
- The format bar (`FormatBar`): `FormatPicker` writes each format as the document does (font,
  weight, size scaled to 14–26 px) with its keys (⌥⌘0 text, ⌥⌘1–6 headings, by `event.code`);
  font and size are a presentation's `FontField`/`SizeField` (through `@/features/viewer`),
  hovering a list tries the value on the text (`engine.font/size(…, false)` is one undo step),
  mixed values are not put back after a try. Alignment, lists and indent stand behind „Absatz“.
  The bar speaks of the paragraph the selection STARTS in – a word picked by double click at a
  line's end reaches to offset 0 of the next paragraph.
- Comments copy a slide's from `@/features/viewer` through pure parts, not hooks: reactions
  (`document_comment_reactions`, migration 0131, `PUT /document-comments/:id/reaction`) render
  with `reactionState` + `ReactionChipsOf`/`ReactionPickerOf`; @mentions read
  `MentionPeopleContext`; reply drafts `useReplyDraftBody`. Several picked with ⌘/⇧-click:
  `CommentSelection.tsx` (the slides' `useBulkCommentActions`, on `DocumentComments`).
- A picture standing alone is aligned like a resize: a new paragraph in its place
  (`alignPicture`), `insertPicture` carries `align` → the paragraph style's `fo:text-align`;
  the view sets the block image's margins (`text-align` does not move a block).
- Others' carets: `POST /documents/:id/presence` `{sel}` publishes `{type:'cursor'}` on the
  document's live stream (no storage); `presence.ts` sends at most every 200 ms and again when
  someone joins, `RemoteCursors.tsx` draws via `engine.caretOf`/`rectsOf`. The hook's timer ref
  must be reset in its cleanup – StrictMode's fake unmount otherwise blocks every later send. In
  the rendered Markdown view the ids/offsets are the view's, so carets across views are approximate.
- Lock (⇧⌘L, „Ebenen“ rows): `protect` on a top-level paragraph/table, op `protectBlock`; the file
  gets a `text:section text:protected="true"` of its own („Gesperrt N“), a file's protected section
  reads as locked too. Refused centrally: `applyOne` (server) and `commit` via
  `touchesProtected` (client, toast) – not via `locked`, which stays „not the editor's text“.
- Desktop „Darstellung“ zoom items tell an open document's page (`zoomIn`/`zoomOut`/`zoomReset`
  over `writer:desktop`), other pages zoom the window – the roles zoomed the whole window.
- Open: a picture is never moved between „alone“ and „in a line“ by hand, and a paragraph
  parted down to one picture reads as one standing alone after a reload; the website
  still calls Writer „coming soon“ (`apps/site/src/lib/apps.ts` `LIVE`).
- Markdown (`.md`/`.markdown`, `WRITER_OPENS`): the server's `MarkdownDocument`
  (`packages/odt/src/markdown.ts`) is a line a paragraph, one plain run; bytes kept (EOL, BOM,
  trailing EOL). Line ids lie beside the version as `${storageKey}.ids.json` (written after the
  bytes, deleted with the last version of that key in `removeVersions`); without it ids are
  positional `L1…` – a file edited outside Writer can move comments by a line. Pictures refused,
  the AI sees and writes raw lines (`MARKDOWN_NOTE`). Two views, remembered
  (`writer.markdown.view`), switched in „Ansicht“ (flush → wait saved → refetch → remount with
  key `id:view`): „Markdown“ = `normalize: plainEdit`, CSS `.writer-code`; „Formatiert“ =
  `MarkdownCodec` (`lib/markdown.ts`) between engine and server – the engine works on view blocks
  read by `readMarkdown`, `send` writes them back with `writeMarkdown` (unchanged units verbatim,
  changed ones get the block id as first line id) and sends `stepsBetween` of the lines; remote
  steps are re-read and passed as view steps; empty paragraphs exist only in the view.
  Comments stay raw: `anchorToView` for display, `anchorToRaw` on add, `onText` diffs lines.
  Check: web `lib/markdown.test.ts`, api `documents.test.ts`.
- „Seitenfarbe“ (Ansicht: Hell / Wie Darstellung / Dunkel, `writer.pages`, `data-pages` on
  `.writer-editor`, all CSS in `writer.css`): a dark .odt sheet is `--writer-paper` with
  `.writer-flow` under `invert(1) hue-rotate(180deg)` and pictures turned back – the file's own
  colours are never rewritten, marks/cursors/guides lie outside the filter. Markdown surfaces use
  the theme's tokens (the formats' inline inks `#37352f`/`#787774` are overruled with
  `!important`), the forced choice resets those tokens on `.writer-stack`. Print undoes both.

- Pages (W1, 2026-12-01): an .odt's PDF comes from the server Chrome –
  `services/document-pages.ts` `documentPdf` prints `features/writer/print/standalone.ts` (same
  `FlowView` + `paginate`, head/foot/number as `Editor.tsx`) at the page size from `page()`; its
  page, bundle and the file's pictures are answered in-process under `RENDER_ORIGIN/__writer/…`
  (`serveDocumentRender`, chained before `serveRender`, which answers `/fonts/office`). Used by
  `cloud/pictures.ts` `toPdf` (preview, page view, thumbnail, „Als PDF ablegen“) and Writer's
  `GET /documents/:id/pdf` („Als PDF herunterladen“); no server Chrome → no preview. Search and `read_file` read `OdtDocument.text()` + head/foot in
  parts (`documentTexts`), never a PDF. Gotchas: Chrome breaks the printed flow every **whole**
  CSS px (A4 prints 1122.56 px, pages fall every 1123) – the pitch is `Math.ceil(size.height)`,
  else 46 pages drift 15 pt. Only a verdict on the file is remembered as `preview: 'failed'`
  (cannot be read, a picture refused/broken – the same next time); a time limit, a crash, a
  bundle not built is `DocumentPagesLater`: the version is asked again after 30 s, 60 s, 120 s (`later` in `cloud/pictures.ts`, in memory),
  failed only after the 4th try; neither the thumbnail nor an attachment's `{pages: 0}` is
  remembered meanwhile. `RenderBusy` and `RenderUnavailable` (Chrome did not start, Writer's
  print page not built – the server's state) never count: a broken Chrome must not fail every
  document for good. Versions
  `ready` before W1 keep the PDF LibreOffice made. The image needs `packages/render/dist/writer-print.{js,css}`
  (Dockerfile). `OdtDocument.page()` reads the `Standard` master page only: Writer's HTML
  import puts the text on `HTML` (other margins, no head) – such a file is shown with Standard's.
  Fixture: `e2e/fixtures/projektbericht.odt`. Check: api `documents.test.ts`, e2e `13-writer`.

## Pages – Markdown files as Notion pages (`features/pages/`, `features/cloud/{PagePage,AreaHomePage,PagesPage}.tsx`, `components/PlaceHome.tsx`)

- A `.md` opens in Cloud at `/dateien/seite/:id` (`appFor` → `'page'`); `/t/:id` of a `.md`
  redirects there. The file's model stays Writer's (one paragraph block per line, with ids); only
  changed lines are written – `16-pages.spec.ts` checks every line before the edit stays
  byte-equal.
- **Editor: Tiptap (ProseMirror) on one Yjs document per page, shared live** (since 2026-11-30;
  Lexical before – Sender's `RichField` still is Lexical). While a page is open its truth is the
  server's `Y.Doc` (`apps/api/src/services/page-live.ts`, `PageLive`): browsers send Yjs updates
  (`/documents/:id/page/{sync,update,awareness,adopt}`), the server passes them on over the
  document's live stream (`page-update`, `page-awareness`) and writes the file 700 ms after the
  last change (at the latest 3 s after the first) as `lineSteps` between the lines it last wrote
  and `writePage` of the document, through Writer's `editDocument` (versions, ids, comments, the
  AI see a file like any other). Opening writes nothing; the first open seeds the document from
  the file (`seedY(readPage(...))`). One lineage per page: only the server makes a page's
  document; its id goes with every update, a browser of another one takes the server's whole
  (`reset`). Kept beside the file (`blobKeys.pageState`, with the version it was written into),
  so a restart goes on in the same lineage and unsent typing merges. The file changed elsewhere
  (AI, agent, version brought back, upload – an event, or the 10 s look) is merged in by
  `mergeFile` (shared, three-way by block: the file's changed blocks win, blocks typed and not
  written yet stay after the block they followed). Shared code: `@slider/shared/page` (schema,
  `readPage`/`writePage`, `lineSteps`, `mergeFile`, `seedY`/`setPageY`/`pageOfY`).
- Client: `lib/collab.ts` (`PageCollab`, one per opened page, `PageEditor`'s `PageBody`): the
  live stream (`?tab=` – this tab's carets), the first `sync` fills the empty document before the
  editor binds (until then the empty `.page-frame`), updates merged and sent ~30 ms after the
  key (`keepalive` when small), others' updates held while the pen is down (`penHeld`, applied
  once it is up), a document of another lineage remounts the editor (`onDoc` → `generation`).
  `pagehide` sends what is typed and takes one's caret away; `pageshow` from the bfcache shows it
  again. Carets: `CollaborationCaret` (`.page-caret`, the person's tone); the server keeps an
  `Awareness` per page, hands it to who opens (`PageSyncAnswer.awareness`) and drops a tab's
  carets when its live stream ends (`PageLive.left`). Under Bun the API runs on
  `@hono/node-server`, which does not see a browser go away – the stream's `onAbort`/`finally`
  never run (seen 2026-11-30, all live streams), so only `pagehide`/unmount and Yjs' own 30 s
  timeout take a caret away.
- **Every Tiptap editor builds its own `Schema`** – a node made with the shared `pageSchema`
  inside the editor is foreign to it (a neighbouring embed vanished on a diagram turned into a
  file). Make nodes with `editor.schema`, `state.schema` or `tr.doc.type.schema`; compare types
  by `node.type.name`. Tiptap puts the editor on `view.dom.editor` (`.page-body`), handy in e2e.
- Undo is Yjs' (`yUndoPlugin`): only one's own changes, others' stay. Yjs merges everything
  within 500 ms into one step – typed without a pause a page would be one; `lib/steps.ts`
  (`PageSteps`) ends a step where the next change is elsewhere or changes the number of lines, as
  ProseMirror's own history does. Others' changes and steps back carry `ySyncPluginKey`'s
  `isChangeOrigin` – `typedHere(tr)` is false for them.
- No DB pointer: every area lands on its Startseite, the file `Startseite.md` at its top where its
  pages lie (`PlaceHome.tsx`, `AreaHome`, `/bereich/:id`, its files at `/bereich/:id/dateien`),
  the workspace's in its own area. One's own pages are notes (the user, 2026-12-15: an area's page
  is a homepage that gives it structure, one's own is quickly written down): „Notizen“ in the side
  bar (`/dateien/notizen`, `NotesPage`; the row's id still `pages`). Its field is the to-dos'
  (`QuickAdd`): Enter makes the note as typed (first line the title), ⌘↵/the spark or a recording
  sent alone has the quick model write title and text (`POST …/cloud/notes`, `services/notes.ts`,
  sharing `readJotted`/`writeUp` with `todo-write.ts`; a note keeps all that was said, tidied –
  its own prompt and 8000 tokens); files put on it go into one's own „Notiz-Dateien“, linked at
  the note's end (a page holds no files). The notes as tiles (the top of their words: `excerpt`,
  given on every `app=pages` list from `searchText`, kept per version) or rows, the last changed
  first; a page opens at a plain click (`fileClicks`), its details by a right click. Open
  (`/dateien/notizen/:pageId?`, one route – no remount; `OpensHere` opens a note there directly,
  `PagePage` sends one opened elsewhere), the notes stand at its left (from lg): the overview
  narrowed – field and the same tiles or rows at the same place (e2e compares the boxes), one
  tile wide (rows 320 px), path and title over it (`--head-shift`); the switch is a view transition
  (`.note-morph`: field and rows narrow from the right, not scaled). Beside a note the field takes
  no typing (`typeInto`). A `Composer` under three times as wide as its tools puts them in „Mehr“.
  A new note gets its first Hintergrundbild from its title: the photo service's first landscape hit
  (`titlePhoto` in `services/notes.ts`, ≤ 2.5 s, else none), written into its front matter as one
  set in the ⋯ (`photoCover`, `page-cover.ts`) – changed or taken off there like any page's.
  No Startseite of its own (a `Startseite.md` there from before is one note; `PageScreen` keeps „Löschen“ off only an area's top one). Tried and
  dropped the same day: „Seiten“ (every place's Startseite as tabs – a second way to the areas)
  and a place „Privat“ shaped as an area. `/dateien/seiten` leads to „Notizen“, `?von=` a place
  to its Startseite. A file's details panel is not kept onto that file's own page (`keptPanel`).
  An area's Startseite not written yet shows
  an empty page, „Schreiben“ in hand (`PageScreen` with `pageId` null, `PageEditor` `opened`
  null); the first change makes the file with what stands (`onlyNew`, a 409 reads the list
  anew), then the same editor goes on with it – no remount (`PageEditor` keeps the key it began
  with, `PlaceHome` its `PageScreen` key): the browser's document becomes the page's
  (`PageCollab.adopt` → `/page/adopt`; someone opened it meanwhile: `page_reset`, the browser
  takes theirs). `useDocument(null)` is disabled for it.
- `MarkdownText` keeps a text's one line: a `remove` of the last is dropped, and the page read
  anew brought the line back (the first keystroke left over above what was typed; a one-line
  page's line turned into a heading by „/“ came back as „/“). `lineSteps` puts removes last.
  Subpages are flat: „/Seite“ makes a page beside the one
  being written and links it – the tree is links, not folders. The `{{unterseiten}}` block never
  lists a `Startseite`. The folder kept its name – renaming people's folders would be a migration.
- The slash menu puts the block named exactly as typed first, then those whose name begins so –
  „/Seite“ + Enter took the live list „Seiten“ before.
- Pages belong to the pages, not to the files (the user, 2026-11-29): `cloud_nodes.app = 'pages'`
  on what pages make – pages (`createPage` sends `app=pages`, and „Notizen“ made on the way
  gets it too via `ensurePath`) and diagrams made on a page (`createDiagram` with `app: 'pages'`).
  Marked by origin only: Cloud's „Neu“, uploads, MCP `write_file`/`create_diagram` stay files.
  Every file listing filters `asFile`/`isFileRow` (`tree.ts`): folder lists, Zuletzt, search,
  counts, peek, archive, the desktop's changes (`accessOn` → removed), the activity feed, share
  views, the agents' trees. Not filtered: trash, by-id access, storage bytes, `siblingsIn` (so a
  name check still sees the page – an upload of the same name becomes its next version). Page
  lists ask `cloud/nodes?…&app=pages` (`CloudPlace.app`). Fetched where they stand: the page's ⋯
  (`PageScreen`: Herunterladen, Löschen) and the diagram's ⋯/right click (`DiagramEmbed`).
  Pages from before: `backfillPageNodes` (`pages-backfill.ts`, at start) marks every Startseite
  and the `.md` beside it, `.md` under own „Notizen“ (the folder too when only pages lie in it)
  and, transitively, `.md`/`.diagram` they link in the same realm – once per workspace (skipped
  as soon as one node there has an app).
- New pages: `POST /workspaces/:id/cloud/files?name=…&keepBoth=1[&path=Notizen]` with the
  Markdown as raw body – `apiRequest` JSON-stringifies non-FormData bodies, hence a plain `fetch`
  in `cloud/lib/pages.ts`. Invalidate `cloudKeys.all` after (`useCreatePage`): without it the
  own Startseite stayed unfound (the cached top list had no `Notizen` folder yet).
- Esc/⌘↵ in the text: `PageKeys` (`PageNodes.tsx`) lets go of the caret and takes „Ansehen“; an
  open slash menu takes Esc first. The format bar's „Link“ field takes only `http(s)://`
  addresses.
- e2e: the first run after adding editor modules failed with 504 „Outdated Optimize Dep“ (Vite
  found them late) – the rerun passed. In headless Chrome on macOS `End` does not move the caret
  in a contenteditable; `Meta+ArrowRight` does.
- Diagrams: a ` ```mermaid ` block whose first line (after `%%` and front matter) is
  `flowchart`/`graph` is drawn by our own code (`lib/diagram/{parse,layout,edit}.ts` +
  `DiagramView.tsx`, dagre for the layout, SVG in our tokens) – no Mermaid library: it injects
  `<style>` and inline styles, which the CSP `style-src 'self'` refuses. Every other Mermaid
  (sequence, gantt …) stays a code block. The block is a `rawBlock` node (`raw: 'diagram'`) with the
  whole fence as text, written back byte for byte – only drawn now: picked by a click, „In
  Diagramm umwandeln“ makes a diagram file of it (`lib/diagram/convert.ts`) and puts its line in
  its place. `DIAGRAM_NOTE` (`services/diagram-prompt.ts`) is said only to the document AI (no
  file tools); the chat, agents and MCP get `DIAGRAM_FILE_NOTE` (draw a diagram file, show it by
  its line). Check new Mermaid syntax with `parseDiagram` before naming it in `DIAGRAM_NOTE`.
- A diagram on a page: a paragraph that is only `[[file:<uuid>|<Name>.diagram]]` becomes a
  `diagramEmbed` node and is written as the same line, so the file stays byte-equal and
  elsewhere it is a plain link – right under a text line or as the file's last line too (shared
  `page.test.ts`). Drawn with
  `DiagramPreview` from `@/features/diagrams` (features import each other only via `index.ts` –
  eslint error otherwise). „/Diagramm“ creates the file beside the page (`host.createDiagram`),
  inserts the line under the menu's line and opens the editor; closing it goes back
  (`navigate(-1)`).
- Picked blocks (table, diagram, live block) are ProseMirror `NodeSelection`s (`useBlockPick`):
  a click picks, ⌫/Entf deletes, a click into the text after puts the caret there at once.
- Pages have no agent bar: hidden since 2026-11-30, deleted 2026-12-02 (the user) with its live
  voice and `lib/look.ts`. Every field an AI is written to is Sender's `Composer`: one types,
  speaks (a voice memo) and films, nothing more – no „Mit … sprechen“ live voice in a field.
- Drawing by hand in a box of its own (older pages; no new one since 2026-12-15 – „/Zeichnung“ left the slash menu, one draws anywhere on the page as ink over the text; `lib/ink.ts`, `components/InkBlock.tsx`): a fenced block
  ` ```ink <height> ` kept byte-exact as a `rawBlock` (`raw: 'ink'`) like a table – a
  stroke drawn is one line more before the fence, a stroke wiped one line less, so the file gets
  only those. Lines (1000-wide frame): `draw <pen|marker> <text|accent> <width> x y force …` (force
  1–100, 0 = mouse, no pressure), `more x y force …` goes on past the 18 000-char line cap,
  `shape <tool> <color> <width> x y …` corners joined straight (still read and drawn; no longer
  made – hold-still-to-shape was removed, a stroke stays as drawn), `text <mark> <words>`
  what the handwriting says (last line before the fence). 1.6.18's `pen|marker color width x y …`
  still reads. Strokes are perfect-freehand outlines (`simulatePressure` when no force), live
  path set imperatively per frame from coalesced + 2 predicted points, outlines cached per line.
  One pen for every drawing (`lib/pen.ts`, a store): Ansehen (`view`, read only), Schreiben
  (`select`, the mouse's text tool), Stift, Marker, Lasso (moves, ⌫/„Löschen“ deletes; ≥ 60 % of
  a stroke's points inside), Radierer
  „Ganze Striche“/„Genau“ (splits). Its palette (`InkPalette`, toolbar „Werkzeuge (Tab
  wechselt)“ as the viewer's) stands for who may change the page, top left in the row under the
  title (`PageRow`'s slot, a portal from `PageEditor` – it needs the editor), before the
  outline (pens keep colour and size). No „Bearbeiten“: the tool in hand is the mode – the editor
  is editable while any tool but „Ansehen“ is in hand (`PageEditor` follows `penState().tool` with
  `editor.setEditable`, flushes as it turns read only; `onWriting` tells `PageScreen`, whose title
  is a field only then). A page opens with „Ansehen“ (`useEditor({ editable: false })`), `?neu` and
  an unwritten Startseite with „Schreiben“ (`writesAtOnce`); unmounting puts „Ansehen“ back.
  „Schreiben“ taken from „Ansehen“ focuses the editor (the caret where it was, else at the end –
  as the old Bearbeiten), not after a drawing tool nor for the Pencil (`penState().start`). Read
  only, the blocks behave as in the old Lesen by themselves (`usePageEditing`: a click on a
  diagram opens it, links follow, an empty block has no height, no check box toggles); the Pencil
  from „Ansehen“ takes „Schreiben“ and draws (`PenCatcher` `onEdit`, re-scrolled by the drift).
  Esc/⌘↵ in the text let go of the caret, send and take „Ansehen“; with the caret outside the text
  `PageEditor`'s window keys take Esc (any tool, nothing held: back to „Ansehen“, as Figma), V/T
  („Ansehen“/„Schreiben“, as Reader's „Auswählen (V)“/„Text (T)“), ⌘Z/⇧⌘Z (typable only; the
  buttons disabled in „Ansehen“) and Tab (`tabStep`, `PEN_TOOLS` order); the lasso's own Esc/⌫
  (`PenCatcher`, capture) come first. The pen's eraser button (buttons & 32) wipes. A
  room-of-its-own box (` ```ink <h> `, `InkBlock`) keeps its room: near its foot it grows by
  240, the grip sets its height; read, it is as tall as its ink and gone when empty.
- **Blocks are moved by a grip, and set side by side** (`components/BlockHandle.tsx`, only in
  „Schreiben“): hovering a block shows ⋮⋮ left of its first line; a click picks it (NodeSelection),
  dragging moves it – between blocks (a line across, in a column too), or a line upright at a
  block's edge (its first 40 px, its right quarter) puts both side by side. One transaction:
  insert first, then delete the old place; a column left empty goes, a row of one column unwraps.
  Inked blocks (ink over text before them) move with their ink but only between top-level blocks,
  never into columns. At most 4 columns, all as wide. `writePage` keeps a moved block's lines
  (ids, comments) – `lineSteps` gives `moveBlock`, not delete + insert.
- **Columns** (`PAGE_SCHEMA_VERSION` 2): nodes `columns` > `column+` > `block+`. File syntax:
  `<!-- columns -->`, `<!-- column -->` between, `<!-- /columns -->`, blank lines around each
  column's blocks (other Markdown readers show them stacked). `splitUnits` makes the row one unit
  (`columnParts`), `writeColumns` writes each column by `writePage` on its own lines, so typing in
  one column changes only its lines. Code walking blocks uses `blockDepth`/`isBlockHolder`
  (`lib/blocks.ts`) – doc and column both hold blocks; `look.ts`/`ink-edit.ts` stay top level (file
  units, ink).
- Ink over the text (` ```ink 0 `, `components/InkOver.tsx`) – what the pen/mouse draws
  anywhere else: the fence stands right before the block under the stroke's start, its y 0 is
  that block's top (measured from the DOM, `originOf`), it may reach above/below/into the
  margins. The fence's element is `div.page-block.page-ink-over` (height 0, margin 0 – margins
  collapse past it, the text does not move); a caret that lands on it as a node selection is put
  past it in the direction it went (`passOver`, `lib/ink-keep.ts`).
  The sheet's height counts ink below the text (`usePageScale` `tallOf`). Its keeper
  (`lib/ink-keep.ts`, `InkKeeper`): Enter at the start of the block it lies on puts the new
  paragraph above the fences (`caretBlock` – ProseMirror positions: the block's text starts at
  its position + 1); ⌫ there (Entf at the end of the one before) removes an empty block above or
  joins the two past the fences, the ink moved along with the words to where their first letter
  lands (`joinPastInk`: measured right after the join is dispatched, the move a second
  transaction with `INK_FOLLOWS` that `PageSteps` keeps in the join's step, so one ⌘Z takes both;
  strokes on the first line move in x and y, those below in y only; `moveInk` moves no stroke
  past the sheet's edge, margins included, and leaves one already out there). Any other local
  transaction that destroys a fence (range delete, typed over) puts it back (`putBack`) before
  the block it lay on if still there, else the caret's block. Cut is left alone as Figma does:
  the ink goes with its words onto the clipboard, ⌘V brings it once. Steps back, others' changes
  and `INK_EDIT` (the ink tools' own transactions) are left alone. A list item's or heading's ⌫
  at a fence is not joined: the ink stops it. A stroke, eraser or lasso under way (`penBusy()`:
  PenCatcher's `start`, or `holdPen` from InkBlock's own pen in a room-of-its-own box) holds others'
  updates back (`PageCollab.penHeld`), applied once the pen is up – after the stroke went in, so
  both stay. The lasso lets go when another tool is picked and when the page is left. Esc outside the text waits a tick: a panel's window listener (side bar,
  preview, event) that `preventDefault`s takes it first. The caret is restored by its index
  among the blocks without ink 0. The AI writes such pages raw: `MARKDOWN_NOTE` tells it ink 0
  belongs to the paragraph after it, and `keepInkWithItsText` (`document-ai.ts`, raw only) keeps
  its plan so – fence lines not replaced (sent back unchanged: dropped; `text …` lines are no
  fence), the drawing deleted whole with its paragraph or a fence line, inserts in between moved
  above it – or, the drawing going, kept where asked / after the nearest line that stays; a page
  that would be emptied keeps its line, empty. ```ink 0 inside another code block is text (as
  `inkStrokeLines`). MCP `edit_document` (`planChanges` without raw) does not get it.
- One router for pen, mouse and eraser (`components/PenCatcher.tsx`, on `.page-sheet`): the
  Pencil ALWAYS draws (Auswählen counts as Stift for it), the mouse only with a drawing tool, a
  finger never (it scrolls, selects, pinches) – so a phone without a pen does not draw. Ink is in
  `ink 0` units (1000 = the 864-px column) from the anchor block's top – a top-level block, so ink
  on a list's 3rd item or a long paragraph's 4th line does not follow edits inside that block; the live stroke, the lasso
  loop and the held box draw in one page layer (`svg.page-ink-layer`); wipe/move preview through
  `setInkPreview` (one tagged update at the end). Radierer and Lasso never make a stroke. The lasso
  holds per fence (not across a room-of-its-own box and ink over text); moved, the strokes go to the
  block under the box's new top (moved less than a unit: nothing). Begun on a room-of-its-own box, a
  stroke is handed to that box (`PenStart.key`, client px; `InkBlock` claims it). A tap (< 4 px) places
  the caret (`caretRangeFromPoint`) or follows a link. Stylus `touchstart` is prevented (no
  scroll, no Scribble). In e2e, after a mouse stroke, a click placed the caret only with the
  browser's `selectionchange` a moment later – wait ~100 ms before typing. Checked with a CDP pen and the mouse in
  Chromium only; on an iPad (Scribble, Safari's scroll cancel, palm) not yet.
- The sheet (`components/usePageScale.ts`): 960 px wide inside, margins 48 (column 864), drawn
  scaled to the room's width (`transform`, not `zoom` – iOS rewraps zoomed text); scale = room /
  (960 − 48), capped at 1 (`MAX_FIT`: never above its own size, the user 2026-11-29), its text on
  the title's left edge. A wider room is left free at the right, or the sheet stands in its middle
  (`.page-fit` margin) – `/einstellungen` → Darstellung, `lib/preferences/page-align.ts`, default
  links. Two fingers zoom the sheet alone from fit to
  2.5× (16-px text on a phone), panned sideways in `.page-pan[data-zoomed]`; a double tap fits it
  again (not in the text of a page one may change: two taps pick a word there); no pinch while a pen is down or on
  the tools. A room-of-its-own surface has the same `touch-action: pan-x pan-y`. Pinch checked with
  CDP touch only. Its left margin (48 × scale) lies out in Cloud's scroll box's `pl-10`: above
  scale ≈ 0.83 (48 × scale > 40) the outer strip is cut – ink drawn far out in the margin loses
  that strip (about 11 px at 1280, 44 px at 1920). Fitting the sheet into the room instead moved
  the text off the title's edge (tried, dropped). The side bar folds for a page only on a touch
  tablet held across (`FoldForPage`, as a page opens and when turned across); unfolded by hand
  it stays open for the session (`foldedByPage`).
- Handwriting read on the device only (`components/InkReader.tsx`, `lib/ink-read.ts`) – never
  sent to a server or an AI for it (the user's call): an installed app's own recognition first –
  it puts `window.sliderInk = { recognize(lines, languages) → Promise<string[]> }` on the page
  (lines top down, each its strokes, each `{x, y}` points in the 1000-wide frame; the iPad app
  `mobile/ios` reads them with Apple's Vision, see „Tablet app“; the Android app `mobile/android`
  with Google's ML Kit Digital Ink, see „Android app“) – else Chrome's Handwriting Recognition API (`createHandwritingRecognizer`,
  a drawing per line, the page's `lang`; documented for ChromeOS and English only – Chrome 145 on
  Android has none at all, tried on the emulator; its WebView not tried). Neither: the drawing
  stays unread, its palette has no „Als Text kopieren“/„In Text umwandeln“. Lines: pen strokes
  drawn freehand (no marker, no `shape`), a line those whose middles lie in its height
  (`inkLines`). Read 1 s after the pen rests; every drawing whose `text` mark is stale (drawn
  where nothing read it) on the page's first change – never on opening, which writes nothing; the words go into the `text` line with its strokes'
  mark (`strokesMark`), `addToHistory` false + `INK_READ_TAG` (no undo step; sent for who may
  only read too). A sketch keeps `text <mark>` with no words; a stale line stays until a reading
  device sees it. „Als Text kopieren“ (ClipboardItem with a promise – Safari's gesture) and „In
  Text umwandeln“ (paragraphs under the drawing; the lasso's strokes, else all but `shape` lines –
  the drawing goes only when nothing is left). The page's AI and the search never see the strokes
  (`inkStrokeLines` in shared, `documentForPrompt`, `searchText`) but do see the `text` line.

## Diagrams – drawn files (`features/diagrams/`, `services/diagrams.ts`, `packages/shared/src/diagram.ts`)

- A diagram is a Cloud file `<Name>.diagram` (JSON, `format: 'slider-diagram'`, `readDiagram`/
  `writeDiagram`), opened at `/diagramm/:id`. Saves `PUT /diagrams/:id` with `baseVersionId`;
  what someone saved since is merged (`mergeDiagrams`); one person drawing on for a while is one
  version, an AI's change always one of its own. `POST /diagrams` takes an optional `diagram` as
  its first version (a converted Mermaid block, `create_diagram`).
- React Flow 13 (`@xyflow/react`): change callbacks get a `Changeset` – `.toArray()` before
  iterating; `zIndexMode="manual"` keeps frames under their boxes. `DiagramPreview` (pages,
  anywhere still) reuses the editor's `.dg-box`/`ShapeOutline` markup and React Flow's path
  functions (`getSmoothStepPath` …) without a `ReactFlow` instance – the same look, nothing live.
- `useDiagram`: `staleTime 0`, `refetchOnMount 'always'`; the editor writes each save into the
  query and starts only on data fetched after it opened – opened again in the app (no reload) it
  showed the old drawing before; a page's preview shows what was just drawn.
- AI: the editor's „Mit KI ändern“ (`POST /diagrams/:id/ask`) returns changes the editor applies
  as one undo step. `create_diagram`, `read_diagram`, `edit_diagram` live in `mcp-cloud.ts`
  (MCP), listed in `MORE_FROM_APPS` (Cloud and Home chat) and `FROM_APPS` (agents: on the desk
  via `documentOnDesk`, which finds a new one by „(diagram id …)“ in the reply), cards in
  `TOOL_CARDS`. `changeDiagram` saves no version when nothing changed; what could not be done is
  said back („Not done: …“) so the model can fix it. `DIAGRAM_GUIDE`/`DIAGRAM_CHANGES_JSON`
  (`diagram-ai.ts`) are the one description of the changes for every AI.
- e2e: leaving the editor logs `ERR_NETWORK_IO_SUSPENDED` (the last save as the page goes) –
  allowed in `16-pages.spec.ts`. The AI panel's note goes with the panel; assert the new box.

## Reader – PDFs (`services/pdfs.ts`, `pdf-bake.ts`, `pdf-ai.ts`, `features/reader/`)

- A PDF is a Cloud file (`.pdf`); Reader never writes it. Fields, text, ticks and signatures are
  marks over it (`pdf_marks`, rects as fractions 0..1 of the page as shown, pages 0-based);
  export and print bake them in with `@cantoo/pdf-lib` (`pdf-bake.ts`, saved with
  `updateFieldAppearances: false`: a field written there draws its own appearance).
- Layout follows the pages (`flowOf` in `viewer/Viewer.tsx`): mostly landscape → Slider's way
  (side by side, scrolled across, film strip above the bottom bar, comments in a row under the
  pages, ←/→ page to page, fit to the height); otherwise Writer's (one under the other, strip on
  the left, comments beside). Positions come from `layoutOf(...).origins`, offsets from the
  pages' block (`block` ref) – never assume a vertical stack.
- Pages are drawn in the browser with `pdfjs-dist` (worker via `?url`). The form is not pdf.js's:
  our own inputs stand over the widgets (`formWidgets`, `PdfPageView` `Field`). In pdf.js 6
  `PageViewport` has no `convertToViewportRectangle`, `PDFDocumentProxy` no `destroy` – use
  `doc.loadingTask.destroy()` (`closePdf`). `TextLayer` needs `--total-scale-factor` on the page.
- Print renders the baked export to images in a part only the printer sees (`lib/print.ts`):
  the page's policy allows no frame.
- AI: a comment handed to the AI reads the text and page pictures; it fills fields only for
  someone who may edit (`fill_fields`), each fill taken back from its comment.
- Looking at it: scratch API + Vite on own ports (see Writer). While another agent's router
  points at files not there yet, a scratch Vite config with a plugin that stubs them keeps the
  page loading (never commit it). `sips -s format png file.pdf` shows an exported page.
- `drawPage`: `forms: false` (the pages in the viewer) leaves the fields out of the canvas
  (`ENABLE_FORMS`) – our own stand there with what the file holds; `forms: true` (thumbnails,
  print) draws them (`ENABLE`). The other way round a re-opened export showed each value twice.
- Figma: file „Reader“ (`oAuoXtg6ty7WQSSABWvBS5`), pages as every product file has them: cover
  7:12, „Komponenten“ (the mark, 7:9), „Prototyp“ (was „Reader v1“: screens of the app as
  pictures, one note each).
- Brand guide: file „Brand“ (`jQ3zukYpHoXENoX5tneZ99`), page „Brand Guide“, table „02 Produkte“
  (24:96) – one row per product. Sender's and Reader's rows (67:96, 67:169) hold the app icon as
  layers one can change (the shapes of `scripts/app-icons.ts`), the mark as a component on white
  and black, and the word marks; their grey versions and Dock tiles are not drawn. The guide is
  where the icons are changed first – `app-icons.ts` follows by hand.
- Website (`apps/site`): Reader's page `/reader/` (de, fr), live; its screens are taken from a
  scratch instance (a form made with pdf-lib, filled through the page, signature and comments via
  the API), 1440 × 900 at 2×, dark.

## Sender – messages (`services/sender.ts`, `routes/sender.ts`, `features/sender/`)

- Conversations are `sender_channels` (migration 0127): `area` (one per Cloud area, made lazily
  by `senderHome` → `ensureAreaChannels`), `channel` (more inside an area), `group`, `direct`
  (`directKey` = the two user ids sorted). Who sees an area's channels comes from Cloud's area
  roles (`cloudContext`), groups and direct ones from `sender_members`. Agents are not channels:
  the side bar lists the user's Cloud agents and `AgentChatPage` talks to them over the Cloud
  agent API (`useCloudAgent`), reading marks them read (`readAgent`).
- A chat with an agent is shown and written as one with people – one code path, no copy: every
  field is Sender's `Composer` (`AgentComposer` only hands it the agent's attachments, draft key,
  `variant`), so files, a recorded video, drafts and keys are the same everywhere; every agent
  chat is Cloud's `AgentChat` (Cloud's page, Sender's `AgentChatPage` with its header/desk around
  it, beside a mail). `AgentChat` takes what differs from the app it stands in (`useChatPlace`:
  Cloud opens named files beside, Sender in their app; call links). New chat features go there.
- Moderation/limits: `manages()` (creator, area manager) deletes anyone's message and takes people
  out of a group (`DELETE /sender/channels/:id/members/:userId`); `routes/sender.ts` caps writes
  (120/min), new conversations (60/h), typing (dropped past 60/min). „Stummschalten“ is
  `sender_members.muted` (0175): an area channel's first row gets the `readSeq` of what came before
  one joined, else muting would make the whole channel unread.
- Web Push (`services/web-push.ts`, `push_subscriptions` 0176): own RFC 8291/8292 code, no
  library; VAPID keys come from `OFFICE_SECRET` (HKDF), nothing to configure. `pushNew` in
  `sender.ts` pushes only to who has no `senderLive` stream in the workspace (an open tab tells by
  itself), same rule as `worthTelling`. The worker registers only in builds, so pushes never show
  under Vite; `createApp` copies deps, so tests stub global `fetch` to catch them.
- „Später senden“ (`sender_scheduled` 0183, `services/sender-scheduled.ts`, user's call
  2026-11-24): right click / menu key on the `Composer`'s „Senden“ (only where `onSchedule` is
  given – conversations; not agent chats, not a mail's reply, which has the outbox). Rows wait
  apart from the conversation, seen by their writer alone (`ScheduledLines` above the field, live
  event `scheduled` to that user only); `sendDueScheduled` (5 s tick in `server.ts`) posts due ones
  through `postMessage` / `postAsAgent`, so every check runs again then; refused they stay
  `failed` with the error. Files are `claimAttachments`-taken while waiting (else the 7-day sweep
  eats them), freed before posting. Agents and apps plan with `post_message`'s `send_at`
  (cloud-agents.ts / mcp-cloud.ts); an agent's planned row has `agentId` and goes in its name.
- Rich text (2026-11-25, user: „alle Richtext-Features“ = the board sticker's set plus code and a
  quote): the message stays its Markdown `text` – no `rich` column, agents/search/drafts/quotes
  unchanged. Grammar `features/sender/lib/markup.ts` (lines: `- `/`1. ` lists, `# `/`## `
  headings, `> ` quote, ``` blocks; inline `Code`, [Text](https://…), **fett**, ~~durch~~,
  `<u>unter</u>` (Markdown has no underline), _kursiv_/_kursiv_) is read by `MessageText` and by
  `rich-markup.ts` (`$setMarkup`/`$getMarkup`, a paragraph per line, code-block lines kept raw).
  No escaping: typed `**x**` stays Markdown (and turns bold at once by `MarkdownShortcutPlugin`).
  `Composer` `rich` (default; off in `MailThreadView`): keys it takes go in `onKeyDownCapture`
  (stopped before Lexical), the page-key `stopPropagation` in bubble; Enter in a list is Lexical's
  (new point), ⇧↵ a new paragraph. The bar over a selection is `lib/rich-format.tsx`. Previews (`markupPlain`): quote, search hits, planned, drafts, „Aktuell“, browser
  notifications – server pushes still show the marks. Italic is written `*…*` inside a word or on
  an @-name (`_` there is read as snake_case / hides the mention – `MENTION_NOT_AFTER` has `_`),
  else `_…_` – also `*…*` on a word with `_` in it; beside a piece carrying marks of its own `_`
  (`**a**_b_`); adjacent italic pieces with different other marks inside a word cannot be
  expressed. A web address standing in the words is taken whole before any mark (`INLINE`'s last
  alternative), so `_`/`*` in it stay; a link's address may hold one pair of brackets; lines split
  on `\r?\n`. Sending trims an empty last list point/quote, also one standing alone (`markupTrim`). Composer/MessageList
  import `LazyRichField` – a static import put Lexical (~300 KB) into the first chunk through the
  AI's side panel (`AsidePart` → `AgentChat`); its handle queues a `focus()` asked before the chunk
  is there (`focusOnOpen` on first load). „Formatieren“ (Aa, `textFormat`) in the Composer's row:
  `RichField` `barOpen` puts `RichFormatToolbar bare` (no glass pill, wraps) in the field. e2e: the field is `getByRole('combobox', { name:
'Nachricht' })` – `textbox` where there is no @ list (agents, „Nachricht ändern“) –, no
  `placeholder` attribute (`aria-placeholder`), `toHaveText` not `toHaveValue`; ⌘B/⌘I right
  after Shift+arrows can hit the old caret (Lexical takes the selection on `selectionchange`) –
  wait ~100 ms.
- Message features (2026-11-24): reactions `sender_reactions` (0177, one per person and message,
  not on one's own, deleted messages or call entries; area viewers can't) via `PUT
/sender/messages/:id/reaction`; answers `sender_messages.reply_to` (0178, set null when the
  original goes, same channel only) – `fullDtos` adds `reactions` + `replyTo` quote to every DTO.
  Search: texts are encrypted, so `searchMessages` decrypts the newest 5000 the caller sees
  (`visibleChannels`, shared with `senderHome`) in batches and filters in JS (≤ 30 hits);
  `GET /workspaces/:id/sender/search?q=`, shown between chats and mails in Sender's side bar only.
  `@alle` (`EVERYONE_TAG`, `mentionsAll`) counts as a mention of everyone but the writer
  (`mentionsHere`, also on edit; writers never mention themselves). „Als ungelesen markieren“
  (`PUT /sender/channels/:id/unread`) sets `readSeq` to just before the last message by someone
  else; an open conversation closes (it would be read at once). A failed send stays in the list
  (`failedSends` in `lib/api/sender.ts`, per tab) with „Erneut senden | Löschen“. Online dot:
  `PersonFace` reads the header's `useOnlineMembers` (same query, no extra heartbeat). Topic:
  `channel.topic` under the name, „Thema festlegen/ändern“ for who manages it. Formatting is only
  rendered (`MessageText`: `**`, `_`/`*`, `~~`, `` ` ``, ``` fences, „- “/„1. “ lists) – the
  text stays as typed, so previews, pushes and agents see the marks.
- Live: one SSE stream per workspace (`senderLive`, events in `packages/shared/src/sender.ts`).
  The web side patches the TanStack caches (`lib/api/sender.ts`); sending is optimistic with
  `pending:` ids, the stream's copy and the POST's answer are merged by id. Agents in both side
  bars come from `SenderHome.agents`: creating puts the new one into that cache at once, deleting
  takes it out (`useOrderCloudAgent`, `useDeleteCloudAgent`); the server says `{type: 'agent'}`
  (`announceAgent`: who sees it before and after – owner, the area's people, everyone when shared
  without area) when a run starts (`begin`: a message, a new agent's order, a repeat, a watch, a
  call; sending marks it running in one's own cache at once), an `@Agent` area agent made,
  share/move, rename (`name_chat`), an answer kept, delete and an area's release – it was defined but never sent, so
  a new agent waited for the 30 s poll.
- Agents write in Sender with `list_conversations` / `read_conversation` / `post_message`
  (`runSenderTool` in `cloud-agents.ts`), as the person who wrote to them sees it (the run's
  actor is the writer, not the owner), under their own name (`postAsAgent`, `author: null`,
  `agent: {id, title}`). A shared agent, or one working by itself, reaches only area channels.
- Tagging (the user's call: an area's chat is a Slack channel, its agent comes only when tagged;
  in agent chats the agent is a member; 2026-11-23: several per conversation, any callable one
  taggable without adding). An area's own agent stays `sender_channels.agent_id` (0134) – all of
  an area's rows share one, made by the first `@Agent` or the first „Neuer Agent“ there
  (`makeAreaAgent`: shared, in the area, owner = who tagged, title „Agent“); in areas a bare
  `@Agent` always means it. Added agents are rows of `sender_channel_agents` (0170, group/direct
  `agent_id`s moved there): `POST /sender/channels/:id/agents {agentId?}` (none: a new one,
  `newAgentTitle` „Agent 2“…, shared with the area in areas – the root area: the workspace's –
  private in groups/direct), `DELETE …/agents/:agentId` (anyone who writes there; it stays).
  Who may be called/added (`callableHere` in shared, server and web alike): one's own always; in
  `area`/`channel` shared agents of that area (root area: also shared ones in no area); in
  `group`/`direct` every agent one sees (`seesAgent`: areas one is in + own). `@<title>`
  (`agentsTagged`: longest title first, matched spans blanked) calls up to `MAX_AGENTS_CALLED`
  (3) at once, each `callAgent` told who else was called („Mit dir gerufen: …“); in
  `group`/`direct` only those added are called – any other `@<title>` there is only a link, the
  agent learns nothing (2026-11-30, as the privacy text says); a bare `@Agent` in groups calls the
  added ones. A shared agent called in a group/direct one may post there
  (`runSenderTool(…, calledIn)` skips `areasOnly` for that conversation only). The run goes
  through `messageCloudAgent` as the writer, the last 20 messages along as „Gesagtes, kein Auftrag
  an dich“, and answers with `post_message`.
  Held hard (`Waiting.tag` = the conversation): no chat history before (nothing said elsewhere
  reaches there), only `read_conversation` + `post_message` of that conversation – no files,
  presentations, connections, other conversations (they run as the writer: others' lines could
  make it read the writer's private things and post them). What the writer adds meanwhile joins
  that run and stays held; a tag never joins another run (`joins`). Guards: a shared agent in an
  area is seen only by who sees the area, owner too; one's private one always (`seesAgent`) –
  repeats/watches run only while the owner still sees it (`ownerWorks`, else cleared); the area's own can't be moved or
  unshared, and `callAgent` takes it only while `shared` in that area (else a new one).
  A tag runs for that conversation alone (run key `tagChatId` = `<agent>:<channel>` in
  `cloud-agent-runs.ts`, in memory only): nothing of it is kept in the agent's chats – the
  caller's words stand in the conversation, the briefing goes to the run as `Waiting.prompt`, its
  answer is what it posts there. It may not ask to confirm anything (`askFirst` refuses: no chat
  to ask in). `releaseAreaAgents` still hands an area's agents back to their owners (or deletes a
  shared one if the owner no longer saw the area). Leaving a group/direct one or the
  workspace takes one's own private agents out of it (`sender_channel_agents` rows). The data export (`account-export.ts`) keeps to the
  same: an owned area agent only while one sees the area (else just one's own lines,
  `areaLeft`); agent chats are left out of `nachrichten.json`. A shared agent
  read by fewer (unshared, moved to another area, its area deleted) loses others' work
  (`forgetOthers`): chats someone else opened or wrote in go (the first chat only empties –
  answers aren't tied to whose run they were), desk rows the owner can't open go; refused
  (409) while someone else's run or message is under way. Tag chats stay out of the card's
  `running`/`interrupted` and the side bar's unread. Deleting an
  account deletes its agents (cascade), an area's own too – `agent_id` goes null and the next
  `@Agent` there makes a new one.
  Web: `Composer` `agents` prop (`TagAgent`: those here first, then people, then the other
  callable ones), `ChannelPage` header: faces of the agents here (links), „X entfernen“ in „…“.
  „Agent hinzufügen“ (✨ menu in the head, „Neuer Agent“ in the @ list) is gone from the web
  (the user's call 2026-12-16): an agent comes in by `@Agent`. The API route stays.
- (Before 2026-12-16 – Sender is Cloud now, see „Sender is Cloud“.) UI: route `/w/:id/nachrichten` (`SenderLayout` = side bar + outlet). The side bar knows two
  sorts (the user's call 2026-11-19): channels under their area – from Cloud's side like a folder
  in it – and „Direkt“, one list of people, groups and agents, the latest first. „Neu“ has one
  form for it (`NewDirect`: one person opens the direct conversation, more make a group;
  `?neu=gruppe` still opens it). Forms open in the page (`NewConversation`), not in a dialog. On narrow screens
  the side bar toggles from the page header (`SenderMenuContext` → `MenuButton`). Tokens: unread
  pill and „Neu“ line `bg-logo`/`text-logo`, day lines `bg-hairline-strong`. React compiler lint:
  no refs read in render – reset per conversation with the `shown !== id` state pattern
  (`Composer`, `ChannelPage`), caret moves after `setBody` in a `useLayoutEffect`.
- In Cloud (the user's call 2026-11-19, Sender to live in Cloud): `CloudLayout` wraps
  `SenderProvider` with `pathOf` (area/channel → `cloudAreaChat`, group/direct → `cloudChat`),
  `agentPath`, `homePath` and `newBase` – every link, notification click and „Neu“ form stays in
  Cloud (`?neu=` renders `NewConversation` in the page). An area's views are its name · „Chat“
  · „Agenten“ (`AreaChatPage`: own channel as „Allgemein“, others as pills, „+“ for a new one; the
  workspace's own area has files · Chat). The chats outside the areas (people, groups, agents)
  stand under the areas behind a line (`ChatRow`, folded: avatars). `CloudPage`'s selection box
  would block picking text: the chat stops `mousedown`. Sender's own bar: no headings, lines
  between areas and „Direkt“ as Cloud.
- „Neu“ (the user's call 2026-11-19): Sender's bar button opens no menu – it goes to the page
  (`?neu=`, `NewConversation`) where what is new is picked: ✨ Agent | # Kanal | 👥 Gruppe
  (`newKinds`: agents for `canCreateDecks`, channels where an area allows, groups always; agent
  first), the pick's form under it (`replace` on switching). Agent (`NewAgent`) = Cloud's „Agenten“:
  the order's field, one's own agents as `AgentList` tiles (`hrefOf`: `agentPath`), no whose filter,
  no tiles/rows toggle; in Sender wrapped in a `CloudProvider` for the cards' menu (`inCloud` where
  Cloud's own is around). No agent row of its own above the chats in either bar. Cloud's „Neu“ menu
  keeps its Kanal/Gruppe entries, opening the same page.
- Sender's side bar is Cloud's with Sender's places only (the user's call 2026-11-30): both build on
  `shell/SideBar.tsx` (rows, 24px marks, fold button, line, handle sizes, areas' room) – change
  the look there, not in one bar. Folding is one setting for both (`SIDEBAR_KEY`), as are folded
  sub-areas (`useClosedAreas`); handle sizes are per bar (`slider.cloud.barSizes`,
  `slider.sender.barSizes`). Sender keeps its places „Post“, „Entwürfe“, its areas' channels under
  them and the „Alle | Personen | Agenten“ filter over the chats. Its page column has Cloud's
  `pt-8` (the fold button's row).
- Sender's page heads (`lib/title.ts`): the title as Cloud's (`text-display leading-tight`, a 36px
  row – the button's) on the line of the bar's „Neu“; no line under the title (the user's call 2026-11-19 – the
  channel's topic shows only while being changed).
- Sender's header has Cloud's ✨ too: `WorkspaceChat` (`CloudChat.tsx`) is the same chat
  (`cloud:<workspace>`) about the whole workspace, with starters of its own.
- Search, not a form, starts a direct message (the user's call 2026-11-19). The search stands in
  the middle of the app's header (the user's call 2026-11-30; it was under „Neu“ in each side
  bar): `HeaderSearch` (`ConversationSearch.tsx`), portalled there by `CloudLayout` /
  `SenderLayout` through `HeaderCenter` (`shell/`; the header sits above their providers in
  `WorkspaceLayout`), so Settings and onboarding have none. Its hits in a `PopoverPanel` right
  under the field (Tab goes round field and hits, a click elsewhere closes them, Esc empties and
  then leaves the field); the header raises over the page while they are open
  (`[data-header-search]`). Below 200px of the header's middle (≲ 1150px wide, the right side is
  long) a magnifier lays the field over the whole row, the sides hidden. Sender: chats and
  people (`ConversationHits`). Cloud: one field for everything, its query in the address
  (`useBarSearch`: `?suche=…&ort=…&von=…`, first letter pushes, „Zurück“ ends it, going anywhere
  ends it). Small searches names only – the header's panel (`BarHits`: files/folders, areas,
  `ConversationHitRows`) –; the page (`SearchResults`, in the page's place) always names
  and what files say (`in=all`: names first, then text hits, their place a line under the name –
  `FileBrowser` `notes`), „Suche nach: „…““ where the path stands, „Ort“ (all, Meine Dateien, Mit mir geteilt, an area: API `area=own|shared|<id>`)
  and „Von“ (API `owner=<user id>`) as `Select`s – narrowed, areas and chats step aside (the user's
  call 2026-11-19). An area found as such hides its own
  chat from the chat hits. Keys (the user's call 2026-11-24, ⌘K is kept free for a command panel;
  `isSearchKey` / `searchKeyLabel` in `lib/keyboard.ts`, `lib/platform.ts`): ⌘F is the page's own
  search – its field, or what a presentation, PDF or document says (their find bars) –; a page
  without either leaves ⌘F to the browser. ⇧⌘F is always the header's search, the whole app's
  (`HeaderSearch`: the field, or the magnifier's field over the row where it is narrow). A page's
  own field is one component, `ViewSearch`, on ⌘F (its `Kbd` says so), always on the right in the
  page's own row (the user's call). It is folded to its magnifier until wanted (the user's call
  2026-12-14): click, Tab or ⌘F open it to 352px (`--view-search-width`, set only by the toolbars
  when they narrow it – callers give no width), a query or the focus keeps it open, Esc clears,
  then folds; below sm always open. The input lies over the folded field (opacity 0), so e2e
  `fill()` still works. `ViewToolbar`/`ListToolbar` fit their row to it open or folded
  (`search[data-open]`), not to its measured width: folded, the filter may show labels; opened,
  they fold away. Pages: Präsentationen, Bibliothek, PDFs, Dokumente (`ViewToolbar`),
  Meine Dateien/areas/folders, Geteilt, Gelöscht (`ListToolbar search`, narrows 352 → 200px
  before wrapping), Post, Agenten and Aufgaben (beside the view toggle). Not on Zuletzt (the
  header's is its search), Bereiche (tree/net), short lists (Verbindungen, Postfächer, Entwürfe). Mails are in every search: the header's and `SearchResults` – the header's
  by subject, names, addresses; the page and Post's field (`?in=all`) by what the
  mails say too (sealed, so read per search: the newest 20 000 within 3 s, ~1 s for 20 000 of 3 KB;
  the hit's preview is where it says so). Chat order (`lib/search.ts`): named conversations, people
  without a chat (click = `useOpenSenderDirect`, straight in), groups found only by a member.
  ↑↓ step across all `[data-bar-hit]`. „Neu“: „Neuer Kanal“ · „Neue Gruppe“, no „Direktnachricht“.
- Looking at it: scratch API + Vite on own ports (see Writer), seed people/areas through the
  normal routes as dev-login users. Other people need no login: with the scratch API stopped, a
  bun script in `apps/api` (so `@electric-sql/pglite` resolves) inserts `users` +
  `workspace_members` rows into `<DATA_DIR>/db`; then direct/groups through the routes. In
  Playwright, wait for the new conversation's header before typing – a fill right after a click
  lands as a draft in the previous one.
- Figma: file `tlERLeHU3vecdI3gsNNalR`, pages as every product file has them (Cover · Konzept ·
  Foundations · Komponenten · Prototyp): cover 14:133 (1920 × 1080, built like Cloud's 36:2 – logo,
  family pill, title, text, chips left; a glimpse of the product right; the pages in the foot),
  components 3:2, screen „S01 Kanal“ 4:12. The MCP cannot set a file's thumbnail
  (`setFileThumbnailNodeAsync` is refused) – the first page's frame shows, or set it by hand.
- Website (`apps/site`): Sender's page `/sender/` (de, fr), live, „Conversations that matter.“
  (translated like Slider's tagline); its mark on the site is `features/cloud/assets/sender-mark.svg`
  (the front bubble is its comment box, `--m-face` colours the reactions on a white mark). Screens
  from a scratch instance (dev login renamed to a persona, agents and „Aktuell“ by the real AI, mail
  by `page.route` fixtures), 1440 × 900 at 2×, dark. No download link: Sender's desktop app is not
  built by ci.yml yet.
- Telling (`features/sender/lib/notify.ts`, wired in `useSender`): a message from the stream is
  a notification when it is to oneself, in a group, or names one (`mentionsIn`, shared) – not
  when that conversation is open and the window focused. One per conversation (`tag`), a click
  opens it. Permission is asked only at a click (a card „Nichts verpassen“ in the account menu
  under the passkey's, `AccountMenu` – the user's call 2026-12-15, before a pill in the header;
  its ✕ in localStorage `sender:notify-later`). The icon's count (`badgeCount`: direct +
  groups + mentioned channels + agents) goes to `window.senderDesktop.setBadge` and
  `navigator.setAppBadge` (installed web app). Nothing arrives while no Sender page is open –
  no Web Push yet (would need VAPID keys, a subscription table and `sw.js` handlers).
- Desktop app `desktop/sender` (scheme `slider-sender`, `bun run --cwd desktop sender` /
  `sender:app` / `sender:dmg`; `SENDER_SERVER`, `SENDER_USER_DATA`, `SENDER_NO_BROWSER=1`): the
  family's tab window with home only (`tabOf: () => null`). Closing hides – the page and its
  stream stay, notifications keep coming (`prependListener('close')` + `preventDefault`;
  `tabs.mjs` skips its `closing` when the close was called off); the Dock / second start / tray
  (outside macOS) bring it back, only quitting closes. Preload gives the page `senderDesktop`
  (`sender:badge` → `app.setBadgeCount`, `sender:show`), answered only for the signed-in
  server's pages. The menu's „Neuer Kanal …“ (⌘N) / „Neue Gruppe …“ / „Direktnachricht …“
  arrive as the page's `sender:desktop` event (`useDesktopMenu` in `SenderLayout`). macOS shows
  the Dock count only once the app may send notifications – the unsigned dev clone may show
  none although `app.getBadgeCount()` is right. Icon from `scripts/app-icons.ts Sender`.
  Checked: sign-in by `SENDER_NO_BROWSER` + Playwright on the link + the `slider-sender://` URL
  as a second start; CDP via `--remote-debugging-port` (passed through `dev-name.mjs`); menu
  clicks by System Events on the process (named „Electron“), windows counted with
  `CGWindowListCopyWindowInfo` (System Events' count is wrong for these windows).
- Drafts (`lib/drafts.ts`, the user's calls 2026-11-20: „alles gebündelt in einem“, „über
  Geräte verteilt“): one store for every field one writes to, kept for the account on the server
  (`sender_drafts`, migration 0148, `services/drafts.ts`, `routes/drafts.ts`: text and target
  sealed, unique per user+workspace+key, only one's own – a member's GET is `[]`, a stranger's
  404; 100k chars, 300 per workspace, 1200 writes/10 min; in the export as `entwuerfe.json`,
  cascades with the account). This browser's copy (`slider.sender.drafts:<user>`, dropped by
  `forgetOffline`) is what fields show and the outbox: an entry without `synced` waits to go up
  (PUT ~0.8 s after the last key, DELETE `?at=` for one thrown away – kept empty until then), so
  old local drafts migrate by themselves. `useDraftSync` (mounted in `SenderProvider`, both apps)
  lists on start/focus/30 s and merges: the newer `at` wins (server too: `setWhere` on
  `updated_at`, a future `at` clamps to now), a synced one the server lost is gone (sent or
  deleted elsewhere). Fields follow a change from elsewhere when not typed on (`useDraftText`).
  Keys: a conversation's id (`target.kind` 'conversation'; legacy untargeted ones get it when
  they are one of the workspace's channels), `mail:<thread>`, `agent:<agent>:<chat>`,
  `agent-new:<workspace>` (Neu › Agent, „Agenten“, Cloud's start), `agent-new:<ws>:<area>` (an
  area's „Agenten“ field, listed „Neuer Agent · <area>“), `mail-new:<workspace>` (to/subject in
  the target, kept even with no words; `dropDraft` clears them). „Entwürfe“
  (`useWorkspaceDrafts` → `DraftList`, both apps, the side bars' count) lists them all; an
  agent's other chat opens by `?chat=` (`AgentChatPage`, Cloud's `AgentPage`).
- New mail (`MailCompose`): the `:threadId` `neu` (`NEW_MAIL`) of the mail route – the form
  stands in the reader pane (split/expand/close like a thread), the page on a phone. „Neue Mail“
  in the folders' row left of Posteingang (`MailToolbar`, both apps; on a phone that row is icons
  only) and Cloud's Neu menu. Von (picker only with several mailboxes, default
  the list's tab), An (comma/space separated, checked client-side; server: `mailSendSchema`
  refuses CR/LF and non-addresses), Betreff, text; ⌘↵ / „Senden“ closes at once with „Mail
  gesendet“, a refusal puts the draft back, toasts and reopens the form if still on the list.
- Signature (`mail_accounts.signature`, 0165, plain text): set in a mailbox's „Bearbeiten“ (both
  forms, not when adding – the provider's sign-in would lose it) or by an agent's
  `update_mailbox`. Added on sending in `queueMail` (`withSignature`, shared – a blank line, then
  it), so drafts never hold it and agents' mails carry it; taken back from the outbox it comes off
  again (`withoutSignature`). Shown grey under the words: „Neue Mail“ always, a reply once it has
  words (`Composer`'s `signature`). The AI's reply draft is told not to repeat it.
- Mail (`services/mail*.ts`, `features/sender/components/mail/`, `lib/api/mail.ts`): one's
  IMAP/SMTP mailboxes per workspace. A colleague's mail with no one from outside on it is a chat
  message (`message.mail`, subject shown above its text); a conversation with colleagues only
  (`people[].userId` on all – e.g. one's own mail to colleagues) is `mailThreadKind` 'group': it
  stands among the chats in both side bars (`withMailChats`) and shows as a read-only
  `MessageList`; anyone from outside on it, colleagues with them or not: „Post“ (the place is „Post“ in both side bars, page titles and settings; one message stays „Mail“ – „Neue Mail“, „Mail gelöscht“, „KI zur Mail“; the addresses stay `/mail`) (`?postfach=<id>&ordner=<key>`, see below; „Ungelesen“ in the page head beside „Postfächer“ is one switch for every mailbox and folder, `slider.mail.unread`, not in the address – it keeps a mail read while it is on in the list until filter, folder or mailbox change), each mail a card. The AI's
  column (`MailAside`, „KI zur Mail“) is switched, see below. Same
  components in Sender and Cloud (paths from `SenderProvider`: `mailPath`, `mailThreadPath`,
  `mailAccountsPath`). Looking at it: mail rows are encrypted, so seed nothing – a scratch API +
  Vite (dev login) and Playwright `page.route(/\/api\/(workspaces\/[^/]+\/)?mail\//)` with
  fixtures shows every page.
- Mail folders (`mail/servers.ts` `foldersToRead`, migration 0141): every selectable folder is
  read, Posteingang first, one round's budget (`PER_ROUND`, `BYTES_PER_ROUND`) shared by its
  folders – a cut-off one goes on from its own state next round. Skipped: `\Noselect`,
  `\NonExistent`, `\All`, `\Flagged`, `\Important` (copies) and `\Drafts` (an autosave would be
  a sent mail; a read-only sync never sees it deleted); where anything is subscribed, only
  subscribed own folders. Keys: a special folder by its role (`inbox`, `sent`, `archive`, `spam`,
  `trash` – so old rows, old sync state and Gmail's localized paths stay valid), an own folder by
  its path; names German, own ones „Eltern / Kind“ (`mailFolderList`, shared). A mail keeps every
  folder it lies in (`mail_messages.folders`; `folder` = where it came first) – a Sent copy of a
  mail sent from here is the same Message-ID (unique per mailbox), so it only adds `sent`.
  SMTP alone keeps no copy at most servers (a university's, one's own domain's): after sending,
  `keepSentCopy` (`mail/servers.ts`) APPENDs it read, with its Bcc, to the `\Sent` folder unless
  one of its Message-ID lies there; skipped for Gmail/Microsoft hosts, which keep one themselves
  (`KEEPS_SENT`). Not awaited, its failing never fails the send. Only
  what arrives in inbox/spam is unread, AI-read and posted to a colleague's chat (`ARRIVES`); what
  is first seen elsewhere comes in quietly. Thread list `?account=&folder=`: inbox = not spam and a
  mail arrived in inbox/spam or was written here; spam = `thread.spam`; others = not spam and a mail
  lies there; none = the side bar's list. Nothing is moved on the server – only the read state
  is written there.
- Who put a mail where it is: `mail_threads.spam_by` (migration 0166, `MailSpamBy`): `server` (the
  provider's spam folder), `filter` (Rspamd, only with `RSPAMD_URL`), `ai`, `person` (the menu's
  „Als Spam markieren“/„Kein Spam“), `null` = where it arrived. The AI also looks at what the
  provider put into spam (own hourly share, 15 vs 30, so a flood there starves no inbox look) and,
  told the provider said spam, judges itself: `spamAfterLook` – not ok and never answered → spam
  `ai`; ok on `server` spam with the latest mail's `auth` pass → back to the inbox, `ai`; never over
  `person`. `SpamMark` shows `ai`/`filter` spam („Von KI/Vom Filter aussortiert“) and `ai` not spam
  („Aus Spam geholt“) in the row and the head until its person decides. On the server only its
  person's say moves (`pushMoves`, IMAP MOVE, each round and right after the click/rule): a thread
  `spam_by` `person`/`rule` whose incoming mails lie in the other of inbox/spam is moved there
  (`folder`/`folders` changed, the new UID from UIDPLUS or null until the next read finds it by
  Message-ID); `server`/`filter`/`ai` stay in Slider only – the provider's spam folder deletes by
  itself after days, other mail programs show no mark. Other folders (archive, own) never move.
  A UID gone on the server does not stall the queue: UID MOVE ignores it (RFC 3501 6.4.8, OK
  without COPYUID, imapflow returns the map) → the row counts as moved, `uid` null. Only a server
  answering NO (then imapflow returns false) or a missing target folder repeats a batch each
  round; nulling `uid` on any failure would drop mails that only met a passing error from all
  later moves and read marks (checked 2026-11-25, left as is).
- Older mails (`readOlderMail`, `searchMailOnServer`): a mailbox is read forward from its first
  read (`next`); each folder keeps `sync[folder].oldest`, the lowest UID read (1: none left;
  missing: the lowest UID of its rows here). `POST …/mail/older?account=&folder=` fetches the
  newest 50 below it (read-only UID SEARCH, 50 MB, `servers.older`), `POST …/mail/search?q=&in=all`
  what each word finds below it (subject, from, to, cc, body with `in=all`) in every folder but the
  trash, `mailSearches` rate limit. Both in the mailbox's turn (`working`, `turnFor` waits 20 s),
  through `ingestMail` only – never `afterMail`: no AI, no push, nothing told as arrived. A first
  read again (`htmlRead`) keeps the lower mark (`keepOldest`). Deleted rows have no tombstone, so
  only what lies below `oldest` is ever fetched – a mail deleted here stays deleted; a server
  search's hit lies below `oldest` (search does not move it), so `deleteMailThread` keeps the
  deleted UIDs per folder in `sync[folder].gone` (newest 2000, in the mailbox's turn, carried by
  `keepOldest`, dropped with a new UIDVALIDITY) and `fetchOlder` skips them. Deleting is here only
  (the dialog says so): on the server the mail stays where it was. Older
  mails go through `ingestMail(…, older = true)`: a colleague's stays mail, never a chat message. A
  refused UID SEARCH (imapflow `false`) throws – `failed`, never `oldest: 1`. Web: the list
  asks `?limit=` 200 more as its end comes near (key under the folder's, the rows stay meanwhile),
  up to 5000; once the folder has no more here, `/mail/older` („Ältere laden …“); not under
  „Ungelesen“. A search settled 700 ms asks `/mail/search` once per mailbox and words for 10 min.
  „Abrufen“ is gone: the list pulled down fetches (`usePullToRefresh`: touchmove not passive from
  the start for Safari, wheel only for a stroke begun at rest at the top); „Jetzt abrufen“ per
  mailbox stays. Real IMAP SEARCH and Safari touch: not yet tried (2026-11-25).
- Own rules for senders (`mail_rules`, migration 0167, `services/mail-rules.ts`): per person and
  workspace, `block`/`trust` × `address`/`domain`, value sealed + `emailHash` for lookup. Address
  before domain; a domain only a firm's (`ruleDomain`, never gmail.com & co., never one's own);
  `trust` counts only with the mail's `auth` pass. Ingest asks `senderRule` before the provider's
  folder and Rspamd (`spam_by` `rule`), also for a new mail into an existing thread (not over
  `person`); the AI (`spamAfterLook`) never overrides `rule`. A new rule places at once the
  person's threads whose latest incoming mail matches (`moved` in the answer); deleting one leaves
  them where they lie and clears `rule` unless another rule still counts. Set from the mail menu
  (`ruleActions`, 1:1 rows and the open mail – a group row has no single sender), listed under
  „Postfächer“ (`MailRules.tsx`), exported as `mail-regeln.json`. `orgDomain` lives in
  `@slider/shared` now (web names the domain as the server keeps it).
- Own spam filter (Rspamd, compose profile `spam`: `rspamd` + `rspamd-redis` + `rspamd-dns`,
  config in `deploy/rspamd/local.d`; `services/mail-filter.ts`): `filterCheck` posts the raw mail to
  `/checkv2` with `From` (Return-Path), `Rcpt` and `IP`/`Helo` from `senderHop` – only the
  provider's own `Received` run from the top down to the first outside server, and a
  `Received-SPF client-ip` / `Authentication-Results` „sender IP is“ above it (fields below are
  forgeable; Gmail's top `by 2002:…` hop has no name). Inbox mails only; a reply in a never
  answered, unplaced, not-spam thread is checked too. `spam_symbols` (migration 0168) keeps up to 6
  positive symbols, web words them (`filterReasons`). Learning (`filterLearn`, controller 11334,
  `RSPAMD_PASSWORD`, background, 208 = learned before) only from `markMailSpam` and a new rule's
  placed threads – never the AI or the filter. Rspamd must use `rspamd-dns`: Spamhaus answers no
  public resolver (checked: stopping it drops `DBL_SPAM`). The raw mail is not kept, learning sends
  it rebuilt by MailComposer. Locally: colima + standalone `docker-compose` (the `docker compose`
  plugin is missing).
- Mail as it looks (HTML, migration 0151, `services/mail-html.ts`, `MailHtml.tsx`): a mail's
  HTML part is sanitized with `sanitize-html` (pinned 2.18.1; allowlist – no script, handlers,
  form/input, iframe/object/embed, svg, base, meta, link; links only http(s)/mailto/tel, made
  `target=_blank rel="noopener noreferrer"`; `<style>` kept but `@import`, `@font-face`,
  `expression`, `javascript:` stripped and every `url()` mapped; ≤2×2/hidden images dropped as
  pixels) before it is kept (`mail_messages.html`, sealed like `text`, ≤ 1 MB, else text only) and
  again when served. `text` stays what AI, search, export and replies read. Its `cid:` pictures
  are kept like attachments (`inline_images`, blob store, not in `attachments`, counted in
  `attachment_bytes`) and served by the attachments route. The page is
  `GET /mail/threads/:t/messages/:m/html[?bilder=1]` with its own CSP (`MAIL_HTML_CSP`: no
  script, img only self/data, inline style) and shown by `src` (not `srcdoc` – it would inherit
  the app's `style-src 'self'`) in `<iframe sandbox="allow-same-origin allow-popups
allow-popups-to-escape-sandbox">`: no scripts ever run; same origin only so the parent can fit
  its height, zoom a too-wide mail to fit (phone) and forward keydown (dispatched on the iframe,
  so app shortcuts see it). White sheet in both themes; the mail's body colour reaches its
  edges; no `roll-away-list` fade over it. Pictures from outside: left out (count in
  `<meta name="slider-remote-images">`) until „Bilder laden“ (per mail, remembered per tab) –
  then each goes through `…/messages/:m/image?src=` which fetches only a URL the mail itself
  names (404 otherwise, so no open proxy), upgrades http to https, `safeFetch` (public IPs, DNS
  pinned, no cookies/referrer), ≤ 5 MB, type sniffed from the bytes (png/jpeg/gif/webp/avif),
  1500/h per person; nothing is stored server side. Backfill: one round per mailbox
  (`mail_accounts.html_read`, only right after a good round within the hour) re-reads the inbox's
  latest 30 without its state; known mails get their HTML filled in, nothing else changes.
  Older mails stay text. Playwright logs „Blocked script execution … sandboxed“ for its own probes
  into such a frame (seen with no app code) – allow it in `allowConsoleErrors`.
- Mail read state (`mail_messages.seen` / `seen_pending`, migration 0149; the user's call
  2026-11-20: „eine vernünftige Widerspiegelung“): unread = not `seen`, not outgoing, first seen in
  inbox/spam – thread list `unread` and Sender's start („Aktuell“) count that;
  `mail_threads.read_at` only says when it was last read here. Imported as on the server (`\Seen`
  with the mail; what is first seen in another folder or written here is read). Each round asks
  the inbox's and spam's mails read before again (`readFolder`, `FLAGS_WINDOW`): with CONDSTORE
  (Gmail) only what changed since `sync[folder].modseq` (skipped when HIGHESTMODSEQ is the same),
  without it (Outlook, most others) the latest 300 by place – older ones changed elsewhere stay as
  they were. Read here (opening it, answering): `seen` at once, `seen_pending` where it has a UID;
  `pushSeen` sets `\Seen` in the background (`MailServers.mark`, SELECT + `UID STORE +FLAGS.SILENT`
  in its first folder by UID), never a spinner; what fails waits for the next round, and the
  server's word never overwrites a pending one. A copy seen read in another folder makes it read,
  never unread. UIDVALIDITY changed in inbox/spam: their old UIDs are dropped (`uid` null, which
  there changes no list), re-linked when a mail is read again. A mail moved out of the inbox
  elsewhere keeps its last state here (its old UID). The AI reading by itself marks nothing read;
  there is no „als ungelesen markieren“ yet (`mark` and `seen_pending` carry `seen: false` too).
- Mail page (`components/mail/MailView.tsx`, `hooks/useMailView.ts`): the mailboxes are the title
  (`mailboxLabels`: its own name `mail_accounts.label` (migration 0146, encrypted, ≤ 60, trimmed,
  empty = default) else Google / Microsoft by sign-in, else the preset's name, else the domain; the
  same default twice → addresses). Renamed in place (`MailboxNameInput`, like Cloud's
  `NodeNameInput`): double-click the open tab or right-click a tab „Umbenennen“, or „Umbenennen“ in
  a row's menu under „Postfächer“; PATCH `{label}` optimistic (`useRenameMailAccount`), owner only
  (others 404). `mailAccountPatchSchema` has no defaults – zod 4 fills a `.default()` in even under
  `.partial()`, so a rename once set the name empty and the ports to 993/465. SMTP whose port is
  silent (timeout/refused, `silent` in `mail/servers.ts`) is tried once the other usual way – 465
  TLS ↔ 587 STARTTLS, same host – and the way that worked is saved (`checkSmtp`): Hetzner Cloud
  (also AWS, GCP) blocks 25/465 going out, so CCT's kasserver with 465 failed from prod while it
  worked from a Mac (probed 2026-11-23). „Neues Postfach“ is
  a page of its own (`…/nachrichten|dateien/mail/postfaecher/neu`, `routes.*NewMailbox`,
  `ui.newMailboxPath`; `NewMailbox` in `MailAccounts.tsx`, Sender's page wraps it in a
  `CloudProvider` for the chat): only the add form; old `#hinzufuegen` links redirect there, OAuth
  returns (`?anmeldung=`) land there or on the new mailbox. Beside it `MailboxHelper` (as
  `ConnectHelper`): a line orders a private agent, `?agent=` keeps its chat in the page. No filter
  on what is typed into a chat (a password in the chat or in a picture is the person's mistake –
  a text filter had too many holes, so it went). Agents' mailbox tools (`services/mail-agent.ts` definitions + prompt,
  `mail-agent-run.ts` runs them – apart because `mail.ts` → `sender` → `call-records` →
  `cloud-agents` would cycle: `MAIL_TOOLS` was undefined when spread into `TOOLS`):
  `list_mailboxes`, `check_mailbox` (`checkMailAccount`, not under the route's 20/h limiter – it
  only reaches the kept servers), `update_mailbox` (label/name/aiReads) and `prepare_mailbox`
  (everything but the password → `MailPrepared`, in memory 30 min per person+workspace, lost on
  restart; `GET /workspaces/:id/mail/prepared`, cleared on add; the form takes each one once by
  `at`, focuses the password; a known provider's hosts always its own, the model's ignored; other
  hosts not of the address's domain (`mailServersToCheck`, shared; none for a known provider or
  OAuth) turn the form's agent notice into
  „Server prüfen“ above the password). No tool has a password field (asserted in `sender.test.ts`); only
  in the person's own private agent, like connections; no delete tool (no confirm pattern for
  agents). Switching
  mailbox: the tabs morph like `ViewTitles` (`startViewSwitch` / `useViewSwitchTop` in
  `workspaces/components/viewSwitch.ts`, names `mailbox-title-N`) and the first 12 rows flip like
  a split-flap board (`[data-mail-list] > li`, `mail-row-N` + `--flap` stagger in `index.css`, only
  while `data-transition='workspace-view'`; reduced motion: crossfade only); the other mailboxes'
  inbox is prefetched and the list scrolled to its top before the snapshot. Folders: the special
  ones a `SegmentedControl` md in a `GlassPanel` (Cloud's filter look), own ones behind „Weitere“
  (an md chip); Tab with nothing focused steps folders (`tabStep`). `mail` is a layout route with
  `:threadId` as its child: from 1280px the opened mail stands beside the same list, narrower, a
  `BarHandle` (`before`) between them (`slider.mail.listWidth`, 280 … container − 480, double-click 396) (`MailInbox` has one row; the open one `surface-2`, `aria-current`); `Outlet` context
  `MailOutlet` (`useMailSplit`, `useMailPane`): „Vergrößern“ hides the list (remembered in
  `slider.mail.expanded`), ✕ and Esc close (`MailThreadView`, also where it is the page). ↑/↓ and
  j/k step and open; below 1280px the thread takes the page. In the pane the composer does not take
  the focus (`focusOnOpen`), or ↑/↓ would stop. Mail text is plain text: `[overflow-wrap:anywhere]`
  (`break-words` leaves a long link as wide as it is – the card scrolled sideways).
- „KI zur Mail“ (`services/mail-insights.ts`, `MailAside`, GET `/mail/threads/:id/insights`,
  POST `…/insights/summary`): switched with the sparkle at the end of the folders' row (thread as
  the page: in its head), open state `slider.mail.aside`; beside the mail with `useAgentAside`
  (own key `slider.mail.asideWidth`) when the mail's body is ≥ 700px, else over the mail (Esc
  closes it first). Worked out per request, never stored: „Beteiligte“ (`mailParties` – firms by
  `orgDomain` of the address, not `isCompanyMailDomain`-false ones nor the workspace's own:
  mailbox, members' firms, `join_domain`; links only from the last 15 lines of a sender's own
  words, own-domain pages and LinkedIn/XING, none for spam/phishing; the server never fetches
  them; each row a `MailAvatar` – glyph by domain, logo only where `MailParty.logo`: a mail from
  the firm with `auth` pass or the person wrote to it; a firm with any `auth` fail mail here gets
  no logo, no site, no signature links), firms the mails only write about („In der Mail
  erwähnt“: the summary call's `organisations[].website`, from the mail or the model's knowledge,
  kept as a domain only if `firmSite` passes – https, no login/port/IP/`xn--`, no shortener,
  `isCompanyMailDomain`, not own, and the label is the name, a run of its words or their
  initials (`nttdata` – NTT DATA, `telekom` – Deutsche Telekom, `bcg`); link = `https://<org>`
  start page, never fetched; logo via the logos route; none of it for spam/phishing; ≤ 6 parties
  in all), „Passende Dokumente“ (`searchNodes` per `searchWords` word, most hits first, the AI
  context's picks before), „Anhänge ablegen“ (where earlier attachments of the same sender/firm
  went – `nodeId` noted on `mail_messages.attachments` by `fileMailAttachment` –, a folder hit,
  the AI context's pick, else Meine Dateien; optimistic, toast „… abgelegt“). Only the bullets
  come from the model: one quick-model tool call (`mail_summary`, names + firm domain, no
  addresses, ≤ 8,000 chars, ~1–3k tokens in, ≤ 700 out), only for ≥ 2 mails or one ≥ 1,500
  chars, never spam; auto when the mailbox's `ai_reads` is on, else „Zusammenfassen“. Kept in
  `mail_insights` (migration 0150, one row per thread, encrypted, cascades with thread/user) for
  `version` = message count + latest id; `sweepMailInsights` in the retention job drops rows
  older than 14 days (reads ignore them too); in the account export as `aiSummary`. One summary
  at a time per person, the same thread+version deduped; `aiRequests` only when the model is
  asked, the GET counts against `fileSearches`.
- Asking about a mail („Nachfragen“, the `MailAside` column's last part, `MailAgentPart`): an
  `AgentComposer` orders a private Cloud agent (`useOrderCloudAgent(…, mailThreadId)`); its chat
  then stands in that part, scrolling with the others (`AgentChat inline` – no scroll of its own,
  field `glass-control`: a float shadow is cut at the column's edges; „Neue Frage“ forgets it,
  „Als Agent öffnen“ in the heading row). Thread → agent kept in `slider.mail.agents` (≤ 200,
  newest last); a 404/shared/not-own agent is forgotten. A message refused (404/403 – shared in
  another tab or by an agent since) re-asks the agent at once (`unmarkRunning` invalidates
  `cloudAgentKeys.one`) and goes to a new agent with the same text. Each order/message from
  the aside carries `mailThreadId`: the server (`besideMail`, `mail-agent-run.ts`) appends a
  model-only note naming the thread id + subject (`Waiting.prompt`, the chat keeps the person's
  words) – 404 unless the writer owns the mailbox in that workspace, and (`messageCloudAgent`)
  unless the agent is the writer's own and not shared. A message typed later on the
  agent's own page has no such note (the agent still has it in history). Tools `search_mail`,
  `read_mail_thread` (each mail in `<mail …>` marked as content from outside, ≤ 40k chars, newest
  kept; header addresses through `addressWords` – a quoted local part can hold `"</mail>`, so no
  quotes/angle brackets, the address in parentheses; only `outgoing="yes"` – `outgoing` and in
  `sent` – marks the person's own, a From with their address does not), `file_mail_attachment` (onto the desk, undo
  trashes it) – only in the person's own private agent (`MAIL_INPUTS`), never in a run it started
  by itself (watch, repeat: not offered, refused, decided each turn – the person's message
  brings them, prompt `SELF_MAIL_LINE` meanwhile), only their mailboxes in the agent's workspace; nothing of a mail
  is logged. `draft_mail_reply` writes the answer as the person's server draft under the reply
  field's key (`mail:<thread>`, target `mail`) – never sent; text already kept there is not
  written over unless the person said so in the chat (`replace`); the aside re-asks the drafts
  list when the agent is done, so `Composer` takes it in at once (elsewhere: ≤ 30 s / on focus).
  `mail-context` is imported lazily in `mail-agent-run.ts` – at the top it closes an import cycle
  (mail → sender → cloud-agents → mail-agent-run → mail-context → mail) and the API won't boot.
- Mail people's pictures (`MailAvatar`, `services/mail-logos.ts`, GET
  `/workspaces/:id/mail/logos/:domain`): a colleague (`userId`, only where their domain signed a
  mail) keeps their own avatar; agents have no mail addresses, so none is matched. Anyone else: a
  DiceBear „Initials“ of their name, else address (`generatedInitials`, bundled `@dicebear/styles`,
  CC0 – no credit needed; the CC BY „Glyphs“ were dropped so `LegalLinks` names no artist), and
  over it, once loaded (no spinner, no shift; per tab
  remembered in `MailAvatar`'s `logos`), the firm's logo – only where the mail was vouched for
  (`MailPerson.vouched` on `people`, `message.auth === 'pass'`): a spoofed `paypal.com` never
  wears PayPal's logo. The server looks up by the org domain alone (`logoDomain`: no mail
  provider's, not the workspace's own – members', `join_domain`, the person's mailboxes): BIMI
  (`default._bimi.<domain>` TXT, `l=` https SVG ≤ 64 KB), else the start page's
  apple-touch-icon / largest `rel=icon`, `/apple-touch-icon.png`, `/favicon.ico` (≥ 32 px). Every
  hop through `safeFetch`, 10 s per lookup; an SVG with scripts, handlers, entities, `<image>`,
  outside `href`/`url()` is refused (`safeSvg`); everything is drawn anew as a 128 px PNG on white
  (inset where its corners are clear) – no foreign SVG ever reaches the page. Kept in the blob store
  `mail-logos/<domain>.png` (8-byte look-up time + PNG, empty = none): 7 days found, 1 day none;
  one lookup per domain at a time; 400 new lookups per person an hour. Answers 204 for none,
  `Cache-Control: private`. Tests: `ctx.deps.senderLogos` (offline by default in `helpers.ts`;
  swap fakes in with `Object.assign` – the app holds the same object).
- Mail sign-in (`mail/servers.ts` `mailFailure`, presets `MAIL_PROVIDERS` in shared `mail.ts`):
  Microsoft takes no password at all – `outlook.office365.com:993` advertises only
  `AUTH=XOAUTH2 LOGINDISABLED` (imapflow then throws „Login is disabled“ before sending
  anything); its SMTP still offers `AUTH LOGIN` but answers `535 5.7.3` (probed 2026-11-20 with a
  made-up account; Microsoft's own settings page lists OAuth2 only). Outlook.com, Hotmail, Live
  therefore need OAuth – „Mit Microsoft anmelden“ (below); an Outlook address in the form leads
  to that button instead of a password field. A refused check answers 400 with
  `error.mailCheck` (`step`, `serverSays` – the server's reply without tag, password, username,
  IPs, Microsoft's trace); only sign-in replies are passed on, never banners. Probe with a made-up
  account (`openssl s_client -connect host:993` + `a1 CAPABILITY`), never a real one.
- Mail through Microsoft/Google (`mail/oauth.ts` provider table + token store,
  `services/mail-oauth.ts` flow): the login's app and registered redirect URIs
  (`/api/auth/{microsoft,google}/callback`); a state starting `mail.` sends the callback to
  `finishMailOAuth`. The flow lives in memory 10 min, bound to user + workspace + a signed cookie
  `slider_mail_oauth`, used once (a replay gets an error outcome, the token endpoint is not asked
  again); the page reads the end at `GET /mail/oauth/:id` after `?anmeldung=<id>`. PKCE + client
  secret; Microsoft authority = the configured tenant (`common`: work and personal accounts),
  scopes `openid email offline_access https://outlook.office.com/IMAP.AccessAsUser.All
https://outlook.office.com/SMTP.Send`, IMAP `outlook.office365.com:993`, SMTP
  `smtp-mail.outlook.com:587` STARTTLS for the personal tenant (`tid` 9188040d-…), else
  `smtp.office365.com:587`. Google: `openid email https://mail.google.com/`, `access_type=offline`,
  `prompt=consent select_account` (else no refresh token on a second sign-in), `imap.gmail.com:993`,
  `smtp.gmail.com:465`. Address = the ID token's `email` (Google: only `email_verified`). Refresh
  token sealed in `mail_accounts.refresh_token` (`auth` = provider, `password` empty); access token
  in memory only, renewed 5 min before expiry, one refresh per mailbox at a time, a rotated refresh
  token kept. `invalid_grant`/`interaction_required`/`consent_required`/`login_required` → state
  `signin`, token dropped, sync skips it until „Neu anmelden“ (same address only, `login_hint`).
  imapflow `auth: {user, accessToken}` (XOAUTH2/OAUTHBEARER), nodemailer `type: 'OAuth2'`.
  Export: `signIn` only; deletion cascades. Live check 2026-11-20: Microsoft's authorize page
  with the mail scopes shows the sign-in (only `sErrorCode 16000` = pick an account), Google's
  goes to its identifier page – no AADSTS/redirect error before signing in.
- Google's `https://mail.google.com/` is a **restricted** scope: production needs the OAuth
  consent screen verified by Google plus a yearly CASA security assessment. While the app is in
  „Testing“ only listed test users get in and their refresh tokens end after 7 days (then the
  mailbox asks for „Neu anmelden“). Console: APIs & Services → OAuth consent screen → Data
  access: add `https://mail.google.com/`; Audience: add test users (or publish + verify); the
  Gmail API need not be enabled for IMAP/SMTP. Gmail's app password stays the other way.
  „Mit Google anmelden“ for mailboxes (and their calendars, Calendar API enabled) shows only with
  `GOOGLE_MAILBOXES=true` (`mailOAuthConfigured`, `AuthProviders.mailOAuth`): Google's client alone
  is the login. Google asks not to put unverified scopes before production traffic – off on the
  hosted instance until verified; on locally to record the verification's demo video.
  Off with Google's login set up, the button shows greyed with a tooltip (`GoogleMailPending`):
  Gmail's scope is restricted – its verification needs a yearly CASA audit; app password till then.
- Calls: see „Calls“ below (also calling an agent and the agent that writes along).

- Gone since 2026-12-15 (the user: the starts empty): `/sender/triage(/read)`, `/sender/summary`,
  `sender-triage.ts` – history below. Sender's start („Aktuell“; the user 2026-11-24: „kompakt sehen was es zu tun gibt … komplett
  AI-native“) is a to-do list, `components/Triage.tsx` over
  `GET /sender/triage?ai=0|1&mailbox=` (`services/sender-triage.ts`): everything unread – chats,
  agents, mail incl. spam – in `TRIAGE_GROUPS` (mentions, direct, requests, conversations, agents,
  mail, notices, newsletters, spam). `ai=0` sorts at once by rules (mention, direct, a mail's
  `context.kind`, list headers, no-reply regex); `ai=1` lets the quick model move mail between
  groups (never out of spam), write a line per item, a sentence per group and a headline – only
  for mailboxes with `aiReads`, never spam. The client shows `ai=0` first, then the AI's answer
  (`shownTriage` keeps its last answer for what is still unread while it is asked anew). The
  server keeps the answer per user/workspace/mailbox until something new comes in: only reading
  (the unread marks a subset of the kept ones) reuses it, no second AI call. No spinner (the user
  2026-11-24: „man sieht da immer kurz die lade animation für ki … soll nicht so sein“): once an
  answer is kept, `ai=1` returns it at once (new items without their line) and remakes it in the
  background; `senderLive.watch` remakes it ~8 s after any live event for whoever looked in the
  last 3 days and publishes `{ type: 'triage' }`, so the page refetches. Kept in memory only: the
  first look after a server start waits for the AI (the page shows the count meanwhile). Watch
  sees only events that are published, and publishers skip when nobody has Sender open
  (`senderLive.open`). `agenda` („Heute und diese Woche“): events of the next 7 days, one's open
  to-dos due in them or overdue, and read mails of the last 30 days the AI finds a date in; no
  AI = events + to-dos as they stand. The words speak to the person („du“, never their name, no
  „;“ – `SPEAK_TO_THEM`/`withoutSemicolons` in `ai-prompt-parts.ts`, also news and the calendar
  overview).
  „Alle gelesen“ = `POST /sender/triage/read` (chats only where they are the caller's unread);
  „Abbestellen“ = `POST /mail/unsubscribe` (`services/mail-unsubscribe.ts`): RFC 8058 one-click
  POST through `safeFetch`, else a mail to the `mailto:`, else `link` – the page handed back and
  the thread left unread, so it stays on the list with „Seite öffnen“. `List-Unsubscribe` is kept
  per mail since 0179 (`mail_messages.unsubscribe`); older mails get it once from the server
  (`MailServers.headers`). „An Agent geben“ orders a Cloud agent with the items by id (one mail:
  `mailThreadId`) and reads them; „Besprechen“ opens the direct chat with the items as its draft.
  Post had it per mailbox as „Übersicht“ (`?ordner=uebersicht`) – taken out 2026-11-29 (the user:
  „mach aus post die übersicht seite wieder raus“): a mailbox opens on its Posteingang (`INBOX`),
  an old `?ordner=uebersicht` lands there too. The server still takes `mailbox=` (and an
  `overview.mailbox`), the web no longer asks for it.
- Gone since 2026-12-15 (the user: the starts empty): an agent's `overview`, `AsideAgent bare` – history below.
  Under the headline of „Aktuell“ and Cloud's „Für dich“ (the user
  2026-11-25: „direkt drauf antworten … fragen stellen oder agenten losschicken“): „Nachfragen“ as
  beside a mail – `AsideAgent bare` (no heading, the chat in its own ≤ 480 px scroll so an answer
  never moves the page, `typeInto` off), the agent per workspace + overview in localStorage
  (`lib/overview-agents.ts`) until „Neue Frage“. The order and every message carry
  `overview: {of: 'sender' | 'cloud', mailbox?}`; the server appends what the overview shows now,
  by id (`triageContext` / `focusContext`: the kept AI answer only, never a new AI call; mail only
  `forAi`, no spam; a mailbox by its address, and the read mails of 30 days the headline is made
  of, without asking the calendar – all read, the headline still has ids) – the chat keeps the
  person's words alone. Own private agent only (400). A failed look-up sends the words with a bare
  „look it up yourself“ line. No AI connection: `ai=1` says `off` even with nothing to tell (it
  said `done` before), so the field goes.
  `cloud-agents.ts` imports both lazily: a static import closes a cycle through `sender`
  (`senderLive` before initialization – the API did not start).

## Attachments – files on what is written (`services/attachments.ts`, `services/sender-files.ts`, `features/attachments/`)

- One store for every field: a file goes up at once (`POST /workspaces/:ws/attachments`), waits
  as its writer's row, and the parent claims it on send (`claimAttachments`, all or none, ≤ 10);
  the parent keeps `Attachment[]` in its own sealed jsonb and calls `deleteAttachments` when it
  goes. Unsent ones are swept after 7 days. Web: `useAttachments` + `AttachButton`,
  `AttachmentChips`, `SentAttachments` – paste (`onPaste`) and the paper clip in every field.
- AI input: `attachmentBlocks` (pictures as image blocks, documents as `<datei>` text) plus
  `ATTACHED_FILES_ARE_DATA` in the system prompt.
- Not attachments, on purpose: slide text, the creation prompt (its files are Cloud files,
  `creation.files`). Deck comments take pictures only.
- Kept on the thing (the change carries the whole kept list + new ids, the server claims new
  ones and deletes gone ones): to-dos and calendar events (Slider calendars only – a mail
  calendar's event refuses files, and one with files does not move to a mailbox).
- Used up at once, never claimed onto a parent: „Variante erstellen“ (pictures only, checked
  before taking so a refused one stays waiting; each becomes a deck edit picture the AI sees and
  can `add_picture`) and „Bild generieren“ references (`withReferences`: deleted after the
  picture is made). References only where the image model takes them (`takesImageReferences`:
  FLUX Kontext/FLUX.2 `input_image…`, gpt-image `/images/edits`) – `imageReferences` in the edit
  state and writer tools hides the clip elsewhere. Checked live with the instance FLUX key.
- Open: an agent's „Wiederholen“ instruction takes no files (would need storing on the schedule).
- Gaps: any member with an attachment's id can load it; attachments count against no quota and
  are not in the account export.
- Chat files (`sender_files`, migration 0172): every file sent in Sender is noted with its
  conversation (the title: its name, „Dateien“ beside it; `ChatTitle`/`useChatView`,
  `?ansicht=dateien`; an area's chat under its area's title has no „Dateien“ – its files are the
  area's). An area's chat copies it at once into the area's top folder „Chat-Dateien“ (as its
  writer; no edit right → chat only). In the background the
  workspace AI picks a folder (similar files' places, the area's folders two deep, area tops,
  „Meine Dateien“) – `filing`, shown as „nach X“ while the file is not in Cloud or still in
  „Chat-Dateien“. „Verschieben“ moves the Cloud file, „Ablegen“ (chats outside areas) files a copy
  into the place; Cloud's „Chat-Dateien“ rows show the same line (`GET /cloud/folders/:id/filing`).
  Bun loads the repo's `.env`, so a scratch API calls the real AI here.
- Agent and Cloud-AI files (`services/chat-files.ts`): what is newly put on a message to an agent
  (`keep` in `cloud-agents.ts`) or to Cloud's AI (`startCloudChat`) is copied into „Chat-Dateien“
  – an area's agent: the area's, else (and where the area refuses) one's own. Files that came with
  a Sender message are not copied again. Fails quietly: the
  file stays on the message. The agent's „Dateien“ tab lists its messages' files client-side
  (`agentFiles`, no time, no „Ablegen“). Slider, Writer and Reader chats/comments keep theirs on
  the message only.
- Final delete of a presentation, a Writer document or a Reader PDF (`purgeRow`, `deleteDeck`)
  takes the files on its comments and AI chats along (`services/purge-attachments.ts`): the rows
  cascade, the `attachments` rows and blobs would stay orphaned. In „Gelöscht“ they stay.
- Videos (`isVideoAttachment`: mp4/webm) go up to 200 MB (`attachmentLimit`), the rest 25 MB;
  the route serves them inline with byte ranges (206/416), `?download=1` still downloads.
  `SentAttachments` plays them in the message (own `<video>`: attachments may not import viewer –
  viewer imports attachments). Mail skips attachments over 25 MB anyway.
- Recorded video (Sender's composer: `RecorderPanel` with `editor`, Slider's video comments) is
  cut in the browser (`viewer/media/lib/cut-video.ts`, Mediabunny over WebCodecs: decode the
  kept parts, encode one MP4 again – no ffmpeg on the server, cut parts never leave the device).
  Needs `VideoEncoder`/`AudioEncoder` (`canCutVideo`; Safari 16.4+, Firefox 130+). „KI-Schnitt“
  (Beta, `POST /workspaces/:ws/video-cuts`, `services/video-cuts.ts`): the browser sends a 16 kHz
  mono WAV (`speechOf`), the speech service answers `verbose_json` with times – pauses ≥ 1.2 s
  become cuts, the workspace AI marks slips by segment. Without times (gpt-4o-transcribe gives
  none) it refuses; faster-whisper gives segments only, OpenAI Whisper words too, Mistral gets
  only `segment` asked. Checked with Chrome's fake camera; the AI part only with the test stub.
  `speechOf` lives in `features/attachments/lib/video-digest.ts` (viewer imports it from there).
- The AI reads a video on a message (agents, Sender's and Cloud's AI – all via `attachmentBlocks`)
  by a digest the browser makes while it uploads (`videoDigestForm`: 3–8 JPEG stills 768 px wide,
  about one per 10 s, plus the first 12 min of sound as 16 kHz WAV) and posts after the upload
  (`POST /attachments/:id/digest`, uploader only, 204) – the chip is ready only after that, so an
  agent answering at once has it. `services/video-digest.ts` keeps `<key>.digest` (JSON: stills
  base64, said-with-times, note) and hears the sound in the background; `videoBlocks` waits up to
  2 min for that, then gives `<datei art="Video" dauer>` + „Gesprochen: [m:ss] …“ + each still
  with „[Bild bei m:ss]“. The sound is not kept. Deleting the file deletes the digest
  (`attachmentBlobs`). No digest (old video, browser without `VideoDecoder`, failed): the old
  „Inhalt nicht lesbar“. Checked end to end with a real agent on Chrome's fake camera.
- Documents on a Sender message (PDF, office files by `cloudFileType`) show their pages over
  their chip – Cloud's preview, one component (`ui/PageStrip.tsx`; Cloud's `PagePreview` and
  `DocumentPages` in `AttachmentParts.tsx` only say where the pages come from). Only where
  `SentAttachments` gets `pages` (Sender's `MessageList`); comments, to-dos and events keep chips.
  An upload: `GET /attachments/:id/pages` (`{ pages, ratio }`, 404 = none → chip alone),
  `/thumbnail`, `/pages/:n` (`services/attachment-pages.ts`): PDF as is, office via Cloud's
  `toPdf` (the server Chrome, deck fonts), one drawing per file at a time; everything under
  `<key>.pages/` (info, small first page, drawn PDF, page JPEGs), deleted as a prefix by
  `attachmentBlobs`; failed is remembered (`pages: 0`). A Cloud file pointed to uses Cloud's own
  `/cloud/nodes/:id/pages`. Sized by the pages: ≤ 400 px tall, ≤ 512 px wide. `MessageList`
  keeps a list that stood at its end there while previews and cards load (`ResizeObserver`).
  Checked in a scratch e2e (PDF, DOCX, PPTX; dark, light, phone; 2026-11, with LibreOffice).
- Link cards (`services/link-previews.ts`): not this instance's own host. `GET
/workspaces/:ws/link-preview?url=` (204 = none), `/link-preview/image` and `/link-preview/icon`:
  the server reads the page's head through `safeFetch` (≤ 512 KB, HTML only, 200 lookups/h per
  person), `og:`/`twitter:` tags, else `<title>`; the picture redrawn as JPEG ≤ 640 px (no SVG);
  the icon the largest of two its head names, else `/favicon.ico`, drawn as a 64 px PNG
  (`icon: true`). Clocks apart: page 6 s (none then), picture and icon 4 s each (left out, the
  words kept), both stored only after both – one 10 s for all lost the title to a hanging favicon.
  What is drawn goes by its first bytes (`isRaster`: PNG/JPEG/GIF/WebP/ICO/BMP/AVIF), not its
  content-type: no raster → an icon only through `safeSvg`, a picture never (an SVG with a leading
  comment or called `.png` got past the old test). Kept globally under `link-previews/<sha256>` (7 days
  found, 1 none, swept after 30 by the retention job). Tests fake the web via `deps.linkPreviews`.
  In the privacy template (Sender).
- One rule for web addresses in written text, everywhere (`lib/links`, 2026-11-27): a written
  `https?://` address in a sentence is its chip (`LinkChip`: icon + page title, else short address
  - link icon), alone on its line its card (`LinkCard`, the chip when there is no card),
    `<https://…>` always the chip, `[Wörter](url)` its words, bare `example.de`/mail/phone a plain
    link. Derived from how it is written – nothing stored per link. Used in Sender messages
    (`LinkedText chips`), comments (`CommentBody`), the AI chat (`rich-text.tsx`), PDF comments, pages, a to-do's description and an event's notes (`WebTextarea`: the
    shown text while not typing, a click beside a link makes it the field again). Asked only once
    on screen (`useSeen`), under the workspace of `LinkScope` (app root – `lib/` can't read
    features). Not for mail – received (a fetch could open one-time/unsubscribe links) or written
    (the user's call 2026-11-27) – nor in an event of a mail calendar (`calendar.mailAccountId`: its
    notes are an organizer's invitation – RSVP, one-time links; `EventPanel` `previews`), nor in
    Writer (own engine). Sender showed a card under every
    message with an address before; now the rule above.
- Pages: `WebChipNode`/`WebCardNode` (`pages/lib/nodes.tsx`), Markdown in/out via
  `WEB_CHIP_TRANSFORMER`/`WEB_CARD_TRANSFORMER`. `WEB_URL` lives in `nodes.tsx` (transformers import
  nodes, not back): GFM's reading – no sentence punctuation at the end, a `)` only closing a `(` in
  it (`…/wiki/Foo_(Bar)`); `loneUrl` in `lib/links` cards the same lines. A chip writes `<url>`
  unless bare reads back as exactly it: not alone in its paragraph (would be a card), followed by
  nothing or plain unformatted words with `url + words` matching just `url` (`x.de-Seite`, two
  chips in a row, `**.**` → `<…>`); a card whose url is not `isBareWebUrl` writes `<url>` too.
  ⌘V of an address over words is `$toggleLink`; in code it is letters (`$inCode`). `units.ts`'s raw-HTML line test needs a tag name ending in space,
  `/` or `>` (CommonMark), so `<https://…>` is no HTML block. Typing an address + space makes a
  chip, never a card (that would break writing); pasting one on an empty line makes the card
  (`web-links.ts`). `WebLinkBar` switches a picked one: „Link | Erwähnung | Karte“.

## To-dos – „Aufgaben“ in the UI (`services/todos.ts`, `routes/todos.ts`, `features/cloud/components/todos/`)

- Called „Aufgaben“ everywhere a person reads it (side bar, tab, mail button, agents' words,
  `/dateien/aufgaben`); `todo` in code and tool names.
- Linear's issues at their simplest: title, description, status (backlog · todo · in_progress ·
  done · canceled), priority (0 none, 1 urgent … 4 low – 0 sorts last), one person, one agent,
  due date. Numbered per workspace (`#12`, unique index, max+1 with a retry).
- Own (`area_id` null, `owner_id` the person: only they see it, only they can be its person) or
  an area's (`owner_id` null: whoever sees the area; viewers read). Moving drops a person or agent
  who would not see it there. Title, description, source sealed (`encryptedText/Json`).
- Sending an agent (`assigneeAgentId`) starts it at once with the to-do as order (`todoOrder`).
  Own to-do → only one's own private agent; area's → also one shared in that very area (shared
  chats are read by others). Cannot start (no AI, busy) → the assignment is taken back (409).
  Agents never send agents (`NO_SENDING`).
- Tools: cloud agents `list_todos/read_todo/create_todo/update_todo` (`runTodoTool`, shared or
  unattended agents only areas'); MCP apps the same in `mcp-cloud.ts` (person by name/mail/id).
  One line per to-do: `todoLine`; by id or number: `todoByRef`.
- Live: `senderLive` event `{type:'todos'}` to the owner or the area audience → web invalidates
  `todoKeys.all`. Web: overview in Cloud's side bar (`/dateien/aufgaben`, by place, finished folded),
  a tab per area (`/dateien/bereich/:id/aufgaben`, by status in Linear's order). Mail aside „Zu tun“ →
  „Als Aufgabe anlegen“ (own, with the mail as `source`).
- Mail aside „Zu tun“ also offers „Termin anlegen“ when the AI (`mail-context.ts`, `event` in the
  tool) found a meeting the mails fix: Berlin times parsed by `mailEvent` (its own, via `zonedToUtc`), none
  past, on spam or with an `.ics` attached; mails are shown to it with weekday + Berlin time so
  „Freitag“ resolves. `POST /mail/threads/:id/event {calendarId}` makes it in `plainEventCalendar`
  (last picked, else private – shared with `EventPanel`) and notes `context.event.eventId` (kept
  across re-looks while the start stays) → „Im Kalender“. „Anhänge ablegen“ may carry
  `newFolder` (AI: nothing fits, a matter of its own): „neuer Ordner „X“ in …“, made on „Ablegen“
  or found by name (`folderNamed`); in `insightsOf` the AI's pick (not plain „Meine Dateien“)
  goes before a folder merely named like a mail word, after where the firm's files went before.
  The `context` writers (`fileMailAttachment`, `addMailEvent`, the end of `lookAt`) run one at a
  time per thread (`oneAtATime`, in-process) – else one's write lost the other's.
- A to-do opens in the side panel beside the page (`TodoPanel` in `CloudLayout`, `?aufgabe=<id>`,
  `CLOUD_TODO_PARAM`), as a file's details (`?datei=`): one panel at a time, each opening clears
  the other's param. Rows (list, area tab, „Deine Aufgaben“ on „Zuletzt“) toggle it; Esc or ✕
  closes, Esc in a field keeps what was typed. It reads the to-do from the overview list.
- Dates: `components/calendar/` – `days.ts` (local `YYYY-MM-DD`, noon dates, Monday weeks),
  `MonthGrid` (the small month: due picker, the header's `DateButton`, the calendar's side).
  The header shows today in Cloud and Sender; the calendar has no side-bar row – a click on the
  date opens it, the pointer resting there shows the small month (a mouse only, no button in it).
- Calendars (`services/calendars.ts`, `/dateien/kalender`): an area's own calendar and one's
  private one are made lazily on the first list (partial unique indexes keep it to one each);
  sub-calendars carry their parent's area/owner, depth ≤ 3. All-day events are stored as UTC
  midnights (end exclusive), sent as `YYYY-MM-DD`. The page (`?ansicht=tag|woche|monat|jahr|
agenda`, `?tag=` anchor, keys D W M J A, T, ← →): `entries.ts` turns events + due to-dos into
  entries, `CalendarViews.tsx` draws them, `CalendarList` hides calendars/„Aufgaben“ per browser
  (`slider.calendar.hidden:<ws>`); under the head, on the right, „KI zum Kalender“ as „KI zur
  Mail“ (`CalendarAside`, the shared `AsidePart`/`AsideAgent` in `cloud/components/AsidePart.tsx`):
  small month, the AI's „Überblick“ of 7 days and „Vorschläge“ (a click orders an agent with it;
  `POST /workspaces/:id/calendar-overview`, `services/calendar/overview.ts` – kept in memory by a
  hash of what it read, never stored), the calendars, „Nachfragen“ pinned at the foot
  (`slider.calendar.agents`). Folded from the head's last button (`slider.calendar.aside`); below
  lg it lies over the days, not remembered. An event opens in the side panel (`?termin=<id>`, `neu` with
  `neu-tag`/`neu-um`, `tag` with `am`: a day's entries) – one panel with `?aufgabe=`/`?datei=`.
  Month and time grid as Apple's: a click shows the day beside, a double click makes a new event
  where the _first_ click was (`useDayClicks`) – the panel coming in shifts the days (`mr-14`)
  under the second click. Mail accounts' calendars:
  `services/calendar/remote.ts` (CalDAV through `fetchHop`, Google, Graph). Their list
  is kept as calendars of kind `mail` (`calendar/mail-calendars.ts`, `remote_id` sealed: a CalDAV
  URL holds the address), compared every 15 min (a first look waits ≤ 5 s); events are never
  stored, only held in memory 5 min per range. Sign-in asks for calendars beside mail
  (`calendarScopes`: Google `calendar.events` + `calendar.calendars` + `calendar.calendarlist`,
  Graph `Calendars.ReadWrite` – another resource, so `calendarAccessToken` refreshes for it apart,
  falls back to `Calendars.Read` on `AADSTS70000` and never marks the mailbox `signin`). Mailboxes
  signed in before have no consent (`AADSTS70000`, Google 403): no calendars, retried after 12 h,
  until signed in anew („Kalender › Konten“ shows „Neu anmelden“ – the refusal is remembered in
  memory with a hash of the sign-in, so a new token retries at once). Tests:
  `createTestContext({ mailCalendars })`.
- Writing to mail calendars (events and calendars, as one's own – same panel, menu, confirms):
  event ids are `mail:<calendar row>:<provider's id>` (encode them in paths – CalDAV/Graph ids
  hold `/`, `=`); `services/calendars.ts` checks the calendar is the caller's before
  `mail-calendars.ts` asks the provider, and a write drops the held range (5 min) of that
  calendar. What may be done is `calendars.remote_rights` (migration 0163), set at each compare:
  the provider's word (Google `accessRole` + `primary`, Graph `canEdit`/`canShare`/
  `isDefaultCalendar`, CalDAV `current-user-privilege-set`) AND the sign-in's grant – the scopes
  of the last token, held in memory only (`calendarGrant` in `mail/oauth.ts`; Google: one token
  for all scopes, `calendar.readonly`/old `calendarlist.readonly` = read only). Unknown (no token
  yet, password accounts): everything may be tried, the provider refuses. `regrant` shows „Zum
  Ändern neu anmelden“. Someone else's calendar is only taken off one's list (Google
  `calendarList.delete`, Graph DELETE does that for a shared one): „Entfernen“; Google's primary
  and Graph's default can't go. Conflicts: the etag seen (held, `If-Match`; CalDAV `getetag`,
  Google `etag`, Graph `@odata.etag`) → 412 → „Der Termin wurde inzwischen woanders geändert.“,
  the range read anew. Occurrences of a series: Google/Graph instance ids change that one alone;
  CalDAV refuses (RRULE/RECURRENCE-ID or an id `uid/<start>`) – overrides are not written.
  Moving between a mail calendar and another is make-there + delete-here (new id; the panel
  follows it). Graph reads whole days as UTC – rounded to the nearest midnight; written at
  midnight `Europe/Berlin`. Graph colours are names: recolouring refused at the provider.
- Calendar colours and names (user's call 2026-11-25, migration 0191): `toCalendar` derives them –
  an area's own calendar the area's colour, one's private one `users.color` („Deine Farbe“),
  sub-calendars without a colour of their own their area's / one's own (`useUpdateMe` and
  `useUpdateCloudArea` drop the calendar queries). A mail calendar may be renamed and coloured
  in Slider alone: `calendars.local_name` (sealed) / `local_color` over the provider's
  `name`/`color` (the 15-min compare rewrites those, never the local ones); a rename goes to the
  provider where `remote_rights.rename` lets (user's call: at the source where it can, only else here) (and clears `local_name`), else – or refused there
  after all – stays here; colours
  (palette accents or `#rrggbb`) are always here alone. So every own mail calendar has
  `canManage`. The side list (`CalendarList`) offers its „…“ on right click too: „Umbenennen“ in
  place, „Farbe …“ (`AreaColorPicker` in a dialog, as a folder's) for private sub-calendars and
  mail calendars only – an area's sub-calendars stay renamable but uncoloured in the UI (the API
  and the AI's `update_calendar` still colour them). The list and the panel's `CalendarPicker`
  stand all calendars side by side, none indented (2026-11-26, the user: „unter calender ergibt
  keinen sinn“): `parent_id` stays as the data's (where it belongs, who sees it), a new one comes
  from the area's own row („Neuer Kalender in …“) or „Meine Kalender“'s „+“ (under one's own),
  and each box hides only its own calendar (`toEntries`), no longer those made in it. Scratch
  look at a mail calendar: stop the
  scratch API, insert a `mail_accounts` row (`calendar_only`, an unreachable CalDAV host) and
  `calendars` rows with plain text through PGlite (`apps/api/node_modules/@electric-sql/pglite`
  – unsealed text opens as it is); the failing compare leaves them.
- Calendar paging and zoom (user's call 2026-11-25, as Apple's): the page is a strip of three
  panes (`CalendarStrip.tsx`, `data-strip`, middle `data-pane="0"`; `relative`, as `zoom.ts`
  `laidOut()` reads the pane's `offsetLeft` as the strip's), each loading its own range
  (`useCalendarPage`: what other ranges hold shows while it loads). A finger swipes natively
  (snap); a wheel/trackpad does not – snapping takes its steps one by one and springs back – so
  the strip's `wheel` handler follows it, turns once past 12 % of the width and ignores the
  momentum until 160 ms quiet. The turn (and `slide()`: arrows, keys) is the strip's own rAF glide
  (≤ 240 ms, ease-out, snap off meanwhile, a touch cancels it) – the browser's smooth scroll took
  ~480 ms + ~60 ms to `scrollend` (user: „soll schneller gehen“); it settles the frame it arrives.
  Settled (`scrollend`, else a 140 ms pause) → `onStep` → the URL
  moves and the strip recentres unseen. Programmatic `scrollLeft` writes fire `scrollend` every
  frame and router navigations render as transitions: after a turn the strip ignores settles until
  the new middle page key is in (`turned`, at most 1.5 s – `unturn`, for a turn overtaken with no
  new middle; the strip is not scrolled back then), and a new middle stops any glide still running
  (`arrived`). `navigate()` in `CalendarPage` slides to the page beside
  (carrying the asked day in `sliding`, else the month's 1st would win), jumps further away, and
  zooms between views. Zoom (`zoom.ts`, `ZOOM_CHAIN` tag→woche→monat→jahr, agenda not in it):
  Ctrl+wheel (Chrome/Firefox/Electron trackpad pinch), Safari's `gesture*`, two fingers (all
  held, below; a mouse's Ctrl+notch plays a step); one step per gesture. It is a clone overlay + WAAPI, no View Transitions: before the switch the pane is
  cloned (scroll of `[data-scroller]` copied) and `[data-morph]` boxes measured
  (`n:<iso>` day numbers, `e:<entry key>@<iso>` entries); after the new view's layout effect,
  `[data-seg]` parts (with `data-day`/`data-week`/`data-month`) move apart or together around the
  spot pointed at and matched morphs fly. Never a crossfade of two whole pages: in, a hole
  (`clip-path: polygon(evenodd …)`) grows in the clone from the spot while the new pane grows out
  of it scaled – from a page without a frame (the year) fading in under a copy of the spot that
  grows with it and fades out by 35 % (the glass appearing at once over a small month was a jump);
  from a month's row or a week's day the glass stays and only what is in the new frame fades in
  (10–60 % of the way; a week's lines were there in the row at once – user: „Linien … instant
  da“), the old parts fading out 30–90 % (no blur: 49 month cells as filter layers; the strip's
  `scroll-snap` is off meanwhile – `pinStrip` – it snaps to the scaled pane's box, a month growing
  from the year's right column scrolled it ~330 px, the months beside in sight); out, the new
  frame's content fades in by 50 % while the clone shrinks into the spot (evenly, as far as it still covers it) and is
  cut to it (`inset(… round)`), fading late. The title (`h2`, a `data-word` span per word) goes the
  same way: a word in both titles moves to its new place („2026“ into „Oktober 2026“, „Nov.“ week →
  day), new ones fade in 15–60 %, old ones fade out by 40 % as copies over the page (fixed layer),
  both blurred 4 px (two or three spans, not 49 cells); let go short, it is set back to its start.
  Flyers: the new over the old (in 10–40 %, old out
  25–40 %), text styles copied (a clone in the overlay loses inherited font size), scaled where
  the box keeps its shape, else width/height. Motion is a spring (`linear()` curve, `EASE`
  fallback). `finishZoom` runs in `CalendarPage`'s layout effect, after child layout effects but
  before their `setState` re-render: a view must be right on its first draw (MonthView's `lastFit`
  by number of weeks). `flushSync` of the view ahead of the URL was tried: it stalls the first
  frame (51 ms at 1×) – reverted. 60 fps at 1×; 4× CPU throttle: one or two 80–130 ms hitches
  (React's render, the strip's `settle`). A week's/
  day's hours keep their scroll across panes and zooms (`hours` in `CalendarViews.tsx`, synced
  by `data-hours`). Untested on a real trackpad and Safari's gesture events (scripted: wheel
  steps, `synthesizeScrollGesture`, CDP touch); slowed screenshots via
  `Animation.setPlaybackRate`. Frames (`data-frame`, the month's and week's `glass`): the clone's
  `clip-path` makes it a backdrop root, so its glass loses its blur and (dark: 30 % opaque) the new
  page showed through it, frame and head flying (user: „Rahmen springt … flackerhaft“) – the
  clone's frames get canvas + the glass tint, no `backdrop-filter` (pixel-equal at rest). The
  frame's own moves (pane grow, clone shrink/cut, hole) use `SETTLE` (critically damped), parts and
  flyers keep the spring; the pane grows by its frame, not its padded box. Following a pinch with
  nowhere further scales the frame's children, never the frame. Held (2026-11-25, „präzise
  steuern“, touch, trackpad and Safari alike – one `hold` in `useZoomGestures`): past 3 % the zoom
  starts paused (`ZoomDrive`), every animation `linear` so one `currentTime` is one place on the
  way (seeking spring time left the frame at 95 % and the fades at 60 % with the fingers at 100 %,
  the rest played unheld – „sprunghaft“). The way is geometric: the spot opens by R (row→week ~6,
  small month→month ~2), the fingers' log stretch for all of it is ln R clamped 0.45–0.9 (`whole`,
  1:1 where a hand can) and `way = (R^q−1)/(R−1)`, so the size ratio follows the fingers' ratio.
  Let go (≥ 40 % or a flick) a critically damped rAF spring takes `way` on from the fingers' speed
  to 1 (`finish`) or 0 (`back`, `drive.back` restores the URL's view and day under the whole
  clone; closed form from elapsed time – Euler at 28.75/s diverged on frames over ~29 ms); paused
  animations never resolve `finished`, so a held zoom ends only there. The wheel has no end: a
  trackpad still 200 ms has let go; 100 wheel units = stretch 1, so the old 40-unit step still
  commits; |delta| ≥ 50 or line mode is a mouse notch (played step).
  Zoomed, the touched page leaves the DOM and its `touchmove`/`touchend` no longer
  bubble to the frame: listeners go on each touch's target. A two-finger move that is not
  cancelable (one finger already scrolled the strip) is a swipe, never a pinch; iOS's `gesture*`
  are ignored while fingers are down. Reduced motion: the view flips at 25 %, as the wheel's step.
- An account's uses come and go apart (Anmeldung, Post, Kalender): one `mail_accounts` row per
  address per workspace, `calendar_only` = no mailbox, `with_calendars` (migration 0164) = its
  calendars stand in the calendar; the login is `user_identities`, matched only by provider +
  address. „Microsoft/Google Kalender verbinden“ on „Konten“ (`calendarOnly`, offered where the
  provider's login client is set up – `calendarOAuth`, no `GOOGLE_MAILBOXES`): only `openid email`
  (+ Microsoft `offline_access`) + the calendar scopes, so Microsoft's code is traded for Graph's
  token straight away (held under `<id>#calendar`, `holdCalendarToken`); refused at finish
  without calendar rights. Google always asks `include_granted_scopes`, so adding one use keeps
  the other. Removing calendars (`DELETE /mail/accounts/:id/calendars`): `with_calendars` off,
  calendar rows dropped, never read or written (`mailEvents`, `writing()` → 404); calendars
  alone → the row goes. Removing the mailbox (`DELETE /mail/accounts/:id`) with calendar rows:
  the row turns `calendar_only`, mails/threads/uploads and folders dropped, hosts and password
  kept (CalDAV); without calendars the row goes. On again: `POST …/calendars` turns them on if
  the sign-in reads them (Google `calendarGrant().events`, Microsoft a Graph token) else
  `{signIn:true}` → the client starts `calendarOnly` + `accountId`; `POST …/mailbox` for password
  calendars alone (servers checked again), OAuth ones start the mail sign-in with `accountId`
  (mail + calendar scopes). Signing in for one use with an address that has the other joins that
  row; a password mailbox added for the address of password calendars alone joins it too. Every
  mail path still skips `calendar_only` (`listMailAccounts`, `ownAccount` – only delete takes it –,
  sync, `sendQueued`, address book, logos); `GET /workspaces/:id/calendar-connections` lists it
  (`signIn` google/microsoft/password); renamed by `PATCH /mail/accounts/:id` with `label` alone.
  `GET /me/mail-accounts` lists every workspace's rows with their uses for „Verknüpfte Konten“.
- „Konten“ (`/dateien/kalender/konten`, „Konten“ at the calendar's top right as „Postfächer“ in Post;
  `CalendarAccounts.tsx`): every account with calendars – mailboxes with calendars or a refusal,
  calendars alone – state, „Auch Postfach“/„Auch Anmeldung“ in its line, „Neu anmelden“,
  „Umbenennen“ (the mailbox's `label`, shared with Post), „Postfach hinzufügen“ (calendars alone),
  „In Post verwalten“, „Entfernen“ (its calendars; the mailbox stays). Below, dimmed, mailboxes
  whose calendars are off with „Verbinden“. Post › Postfächer mirrors it: „Auch Kalender“/„Auch
  Anmeldung“, „Kalender verwalten“, „Entfernen“ (the mailbox; calendars stay), calendars alone
  dimmed with „Verbinden“. „Entfernen“ everywhere here: the link goes, the account at the
  provider stays. `/konto` „Verknüpfte Konten“ (`LinkedAccountsSection.tsx`, only once a mail
  account exists): one row per provider + address with its uses, the menu leads to Post/Kalender
  of each workspace and „Anmeldung entfernen“ (not the last login). Sign-ins return to the page
  they started on (`useCalendarOAuthOutcome` toasts). The side list only groups: an account's
  calendars under its `label` or address (`useCalendarAccounts` – no group until mail accounts and
  connections loaded, never a made-up name), a quiet key to „Konten“ when signed out or read-only.
- AI tools `list_calendars/list_events/create_event/update_event/delete_event`: definitions in
  `calendar/agent-tool-defs.ts` (kept free of service imports – `APP_TOOLS` is built at load and
  `calendars.ts` → `sender` → agents is a cycle), run by `calendar/agent-tools.ts` for apps/the
  chat (`mcp-cloud`) and agents (`areasOnly`: shared/unattended agents see areas' calendars only).
  Times in and out are Europe/Berlin; a whole-day `end` is the last day, inclusive.
- Meetings (migration 0190): an event's `meeting` is a call in one of Sender's conversations
  (`calendar_events.call_channel_id`, FK `sender_channels` set null) or a link
  (`meeting_url`, sealed, http(s) only, ≤ 2000). Set by who may edit the event: the call needs a
  conversation they see (`seenChannel`), of this workspace, no agent chat, an area's not view-only;
  read back only for viewers who see that conversation (`seenChannels`), else `null`. Mail
  calendars keep no meeting of ours: a link is written where the provider shows one (the place
  if empty, else the head of the notes), a call is refused (400); read back from Google
  `conferenceData` video entry / `hangoutLink`, Graph `onlineMeeting.joinUrl`, else the first
  known meeting host's https link in place or notes (`meetingLinkIn`, CalDAV and invitations).
  No attendees: a call with a person (their direct conversation) on one's private calendar is
  seen and announced to its maker alone; the other person learns of it only in the conversation.
  UI: `CalendarPicker` (the panel's calendar, as the to-do's place `Picker`, area marks, mailbox
  provider marks), `MeetingField` (none | a call in Sender with a filter over areas' channels,
  groups, direct ones, people – a person gets their direct conversation opened; only the
  workspace's own: since 2026-11-26 – the user: „wenn ich so ein Meeting anlege, dann will ich halt
  nur Inner Workspace-Sachen“ – no „Externer Link“ in it: a Zoom/Meet/Teams… link typed or pasted
  as the place („Ort oder Link“) is taken out of it on leaving the field (`meetingLinkIn`, a host
  list) and becomes the meeting, shown by its host, its link changed in place; not over a call;
  a mailbox's calendar shows no meeting line until it has a link), „Neues Meeting“ beside „Neuer Termin“ and in „Neu“ (`neu-meeting`): an
  area's calendar (the last one if an area's, else the workspace's), its area's call preset and
  following the calendar while untouched. No notice of a meeting coming up anywhere (removed
  2026-12-16, the user: „die anstehenden meeting hinweise können ganz weg“); „Beitreten“ is on
  the event – a call joins with video through `CallProvider`, a link opens outside
  (`window.open`, desktop: system browser).
  A new link on a mail calendar's event replaces the old one where it stands (place, else notes);
  one over 500 characters goes to the notes (also when replacing in the place: the old link leaves
  it with its separator, not twice into notes that hold it; such notes are written, cut at 20 000
  as read); a provider's own `meetingUrl` (Meet/Teams) still wins when read back; only the place or notes the link changed are written
  to the provider (what is read is cut to Slider's lengths). Taking the meeting off leaves the
  provider's own. „Neues Meeting“: once the meeting is picked by hand (also „Kein Meeting“), the
  area's call no longer follows the calendar. `useCallPlaces` leaves out channels of areas one only
  views (Sender lets reviewers write, the calendar refuses a call there).

## Calls – audio, video, screen (`services/calls.ts`, `routes/calls.ts`, `features/calls/`)

- Written down: with a `live` key each tab streams its mic to Mistral realtime; without one (or the
  service away) `CallListener` cuts turns at pauses and posts each as WAV to
  `POST /calls/:id/heard?peer=` (multipart `audio`), transcribed by the workspace's voice/speech key
  (Whisper works) – so agents and notes hear without Mistral. No key: one toast per call.
- Every conversation can call: the header of `ChannelPage` (Sender and Cloud's chats alike)
  has „Anrufen“ / „Videoanruf“ (`CallButtons`), „Beitreten“ with the faces while one runs there,
  „Im Anruf“ while one is in it. Direct and group conversations ring their people (45 s,
  `CALL_RING_MS`); an area's or `#channel`'s call is a meeting – it rings nobody, whoever sees the
  conversation may join. One person is in one call at a time (joining elsewhere leaves the
  other, also another tab's). A direct call ends when one hangs up; every call ends empty,
  declined or unanswered („Anruf beendet“ / „Anruf abgelehnt“ / „Niemand hat abgenommen“).
- From everywhere: `CallProvider` sits in `App.tsx` around the router (not in a route), so it
  rings and the call goes on on every page of every app (d/, t/, r/ too) while one navigates in
  the page. It reads `/me` only from the cache (`skipToken`) – it never asks itself and never
  sends a signed-out page to the login; popups (`window.opener`) skip it. Outside the router, so no
  router hook in its tree (`useAgentAvatars` → `useSearchParams` blanked the app on every call in
  1.6.8–1.6.9; agent pictures there by `useWorkspaceAgentAvatars`). The incoming card and
  the dock stand bottom right, 72 px up (Sender's composer stays free); „Vergrößern“ fills the
  window, a shared screen shows large first. Ring and ringback are made by WebAudio
  (`lib/sounds.ts`), a system notification when the window has no focus and may.
- Into another app's window (the user's call 2026-11-25: Cloud → a presentation in the installed
  web app left the call behind; since 2026-11-29 only desktop apps are one app each): in a desktop app of one app, `windowForApp` opens the other app in a
  window of its own – it sets `opener = null` (an opener makes `CallProvider` skip the
  window, meant for presenting popups) and names it `slider-call:<id>` (`lib/call-handover.ts`)
  while this window is in a call. The new window's `CallProvider` reads the name once and, as soon
  as its stream knows the call, `takeOver` joins it the way one got in (conversation, own agent
  call, guest). The server hands over: `leaveOthers` keeps one's tabs in the call being joined and
  `enter` takes them out once the new tab is in – without `leave`, so a call with one person (an
  own agent call is `direct`) goes on with its history and orders instead of ending empty. The old
  window says „Der Anruf läuft jetzt in einem anderen Fenster.“ No click there started the sound:
  the first pointer/key wakes `wakeVoice` and paused `audio[data-call-audio]` (sound in the new
  window not checked by ear yet). Checked with a scratch e2e (`navigator.standalone` faked, fake
  media; app switcher → Slider, and a `.pptx` double-clicked in Cloud → `/d/:id`): dock in
  Slider's window, Cloud's stepped out. The desktop app (`desktop/tabs.mjs`): the call follows into
  a tab a page opens (`openDeck` / `openFree` / `openFromHome` with `follow`, not „+“ or a link
  from outside) and out of a tab that closes. The page mirrors its call as `<html data-call>`
  (`setCallToHandOver`); `select(…, {follow})` reads it from the tab now hidden, sets
  `window.name = slider-call:<id>` in the tab now in front (once loaded, own pages on one origin,
  only while still in front) and fires `slider:call-handover`; `CallProvider` re-reads the name,
  each naming one takeover. `data-call-stays` keeps it in its tab: `muted` always (a takeover joins
  with the mic on), `sharing` (screen/camera) except when its tab closes. `closeTab` hands it on
  first (`followCall` resolves whether it was handed: the tab in front loaded within 10 s, still
  in front, same side) and closes the page once it is out of the call (≤ 10 s, at once if not handed) – closed at once it would leave and
  end a call one is alone in. A plain tab switch leaves the call where it is (a takeover re-joins:
  the others hear it). Not covered: pages handed to another desktop app, a close while the
  takeover is still joining, turning the split off. Not yet checked in the desktop app.
- The agent knows where one is (the user's call 2026-11-25: „in welchem Ordner, welche Dateien
      ausgewählt, welche Folie offen, welchen Kommentar geschrieben“ – no screenshot): pages set lines
      in `lib/call-here.ts` (`useCallHere(key, lines)`, parts sorted by key – `cloud`, `slider`,
  `slider:composer`), and `call-client` sends `callHere()` with each turn – `here` in the
  `/transcript` body and in the `/heard` WAV form. Slider (`voice/SliderHere.tsx`): presentation,
      slide n of m with its text, the picked element, what is marked – a comment draft's mark, else
  `lastDrawing` (pen/arrow/marker still picked), else one's latest bare drawing since the page
      opened (named with its slide when that is not the one in front): an arrow's tip via
  `hitTestShapes` or the shape within 8 % of it (never what its length crosses), else shapes a
      box/circle/drawing covers ≥ 50 %, else the one under its centre – and the open thread (whose, what it marks, never its words);
  `Composer` adds the text being written. Cloud (`CloudPage`): path, items,
      picked ones. Writer (`voice/WriterHere.tsx`): the document, the heading above the caret, the
      words picked. Reader (`viewer/Viewer.tsx`): the PDF, page n of m, the words picked, what a
      comment draft marks. Sender (`ChannelPage`, `Conversation`): the conversation with its id and
      one's own draft (`useDraftText`). What goes is where one is and one's own – never others'
      messages or a document's body: the lines reach orders, and an agent sent off may be shared;
      it reads the thing itself by its id with one's rights. Ids go as Cloud agent links (`hereLink` → `[[presentation:ID|Name]]`). Server
      (`calls.ts`, `hereLines`): only into the asked turn – the voice's system prompt („Was X gerade
      vor sich hat …“), the message of a Cloud agent answering without the quick voice, and
  `orderHere` → the text of an order sent off, only when who asked sends it. Never into
  `call.lines`/`record` (the notes everyone reads), never into an overheard turn, and not when
      someone asks the notes agent through its maker (`through`: that is the maker's chat). Two
      windows (installed: the call went on in Slider's, one works in Cloud's): the window last focused
      posts its lines on the `BroadcastChannel` `slider-call-here`, an unfocused one sends those;
  `pagehide` takes them back. Playwright emulates focus in every page – the scratch check
      dispatched `focus`/`blur`. Not checked in the desktop app's views. The pointer in Slider: the shape it is on
      (`usePointedShape` – `locateCursor` + `hitTestShapes`, state only when the shape changes, kept
      when the pointer leaves the slides to speak, let go over a slide's empty room and when another
      slide comes in front) → „Mit dem Zeiger gezeigt“; the voice's prompt ranks it after what is marked
      or picked. Slide numbers: the viewer leaves hidden slides out (`withoutHiddenSlides`), the server
      and the agents' tools count them – the line then adds „(in der Datei Folie k)“ (`fileIndex`) and
  `slideInFront` takes that one. Pictures: the quick voice (`mistral-small-latest` reads images) gets the slide in
      front as it looks – `slidePicture` (`call-voice.ts`) finds it by the Slider line („[[presentation:
      ID|…]], Folie n von“), reads it with the asker's rights through the agents' `view_slide`
      (`runMcpTool`), makes it 768 px JPEG and puts it beside the turn's words; only the asker's own
      page, waited for at most 700 ms (meanwhile `voiceAbout`; not timed against a real deck), else
      without. A model that refuses it (an error before any word): the turn is asked once more without
      it – the voice never goes mute over a picture. It is the saved render: pen marks and unsaved
      edits are not in it. Never into the voice's history. Agents sent off look themselves (`view_slide` by the link). No client screenshot.
- The AI's side panel stands beside the page in Cloud and in Sender (`mr-[400px]` while
  `[data-cloud-panel]` is there and no `[data-page-aside]`, in `CloudLayout` and `SenderLayout`) –
  over the page, `useAsideRoom` measured a page that never got narrow and the agent's chat kept its
  call card under the panel.
- The AI's side panel (`ChatPanel` – Cloud, Sender, Slider's start, a presentation's) shows the
  call one is in at its top (`CurrentCallBoxes` → `CallBoxes place="panel"`); hosts are a list in
  `CallProvider` (`host(callId, place)`), the corner's dock stands back while any shows the call,
  and a panel over a page that shows it (`onPage`: the agent's page, the conversation) shows
  nothing – one card, never two. Its head has „Anrufen“ (`OwnAgentCallButton`, not while in a
  call): one's own agent of the workspace (`ownCloudAgent`, `POST /workspaces/:id/cloud/agents/own`)
  – named as the workspace names its AI (`aiName`, else „KI“), `named`, its id from workspace and
  person (`ownAgentId`, UUID-shaped sha256 – no column, no migration), made at the first call
  (insert on conflict nothing), deleted the next is new; then called as any agent. The panel's
  chat itself stays the client-held tool chat – not that agent's chat yet; agents have no tool to
  read or ask one's other agents. Cards beside a chat (conversation, agent in Cloud and Sender)
  need the page's room (`useAsideRoom`, measured on the page – the panel takes 400 px): without
  it they stand back and the panel shows the call, never a card squeezed and cut off.
- The call stays in the AI's side panel, also while it is closed (the user's call, 2026-11-25: no
  call floating over the slides while working full screen): where a page has such a panel
  (`usePanelForCalls` – `CloudChat`, `WorkspaceChat`, `HomeChat`, a presentation's
  `DeckAiChat` where the AI's avatar shows) the corner's dock does not show;
  ✨ turns into a green phone (`AiButton calling`, `useCallInBackground`) and its audio plays from
  `CallProvider` meanwhile (the dock or card played it before – nothing shown was silence). The
  panel's card has „Schweben lassen“ (`pictureInPicture`), the dock „In die Seitenleiste“
  (`sidePanel`, only where a panel is): `floating`, kept per browser (`slider:call-floating`);
  floating, the panel shows no card and the dock stands left of an open panel (`data-ai-panel`).
  A page without a panel (a presentation without the AI, a page of its own) lets it float as
  before – never a call unseen with nothing to bring it back. A page's own card (agent, conversation)
  is unchanged.
- On the called agent's own page in Cloud (one's own call with it) the call is no dock but the
  first card beside its chat, its orders the next one (`CallBoxes`, the same `CallDock` /
  `CallOrders` with `place="box"`); the page `host`s the call so the corner's dock stands back,
  and the cards column scrolls as a whole (the desk then as long as it is). On a phone those two
  cards go above the chat. „Vergrößern“ still opens the window-wide dock (the card then plays no
  audio – the dock does).
- Media, two transports behind one `Transport` (`lib/mesh.ts`; `CallClient` picks by
  `CallJoined.sfu`, the UI is the same): **LiveKit** (`lib/sfu.ts`, the user's decision
  2026-11-22) when the server has one (`CALL_DOMAIN` or `LIVEKIT_URL`, `config.calls.sfu`), up to
  50 (`MAX_SFU_CALL_PEERS`); else the **mesh** (`lib/mesh.ts`), unchanged, at most 8
  (`MAX_CALL_PEERS`). Mesh: one `RTCPeerConnection` per other tab, three fixed transceivers –
  audio, camera, screen – so turning one on or off is only `replaceTrack`, never a new offer;
  only the newcomer offers (to the server's `connectTo`); the offerer restarts ICE on `failed`.
  LiveKit: `livekit-client` loads only when a call starts; room per call (name = call id),
  identity = the tab's `peerId`; simulcast (camera h180/h360/900 kbps, screen h360fps15/2.5 Mbps),
  `adaptiveStream` + `dynacast` – so a remote video must go through `track.attach(el)`
  (`RemoteMedia.attach` → `StreamVideo`), a bare `srcObject` would get no layer. Who is in the
  call stays with the hub's stream; LiveKit's own disconnect only counts when it is not hung up /
  sent out / room deleted / duplicate identity (then toast „Die Verbindung zum Anruf ist
  abgerissen.“); those four count too when the stream has not closed the call 4 s later
  (`SAID_WAIT_MS` – a stray send-out after a quick rejoin left a tab hearing nobody). A failed
  first connect is `start`'s rejection („…ließ sich nicht aufbauen.“), not a lost call. Who speaks: an `AnalyserNode` per voice (`lib/levels.ts`) on both, the tile rings
  green. The agent's voice (`lib/speaker.ts`) plays only in the tab that called it – not a
  LiveKit participant.
- LiveKit on the server (`services/call-sfu.ts`): `CallHub` hands a ticket with `CallJoined`
  (AccessToken, 10 min – LiveKit refreshes it while connected – room-only grant, publish
  mic/camera/screen, no data, no metadata) only where `join` let the tab in: same checks, same
  cap; a ticket that fails takes the tab out again. Per call (`Call.viaSfu`): a call that starts
  asks `sfu.ready()` (ListRooms, 2 s, an answer believed 30 s) – LiveKit away (profile off,
  container down) and the whole call goes mesh with its cap of 8; agent calls never use it. `leave` → `removeParticipant`, the end → `deleteRoom` (404s ignored, 5 s timeout). Webhook
  `POST /api/calls/livekit` (public, signed with the key pair, `WebhookReceiver`): a
  `participant_joined` the hub does not know is sent out (leaked ticket), `participant_left` →
  after 5 s, if LiveKit says it is still not there, the hub lets it leave (backup to the 12 s
  ping). Key pair: `LIVEKIT_API_KEY`/`_SECRET` (both, secret ≥ 32; required with `LIVEKIT_URL`
  in production – a LiveKit elsewhere never reads the made file), else made once in
  `DATA_DIR/livekit/keys.yaml` (`slider<hex>: <secret>`, 0600) with `CALL_DOMAIN` (production),
  else dev's `devkey`/`secret` with a warning. API address: `LIVEKIT_API_URL`, else LIVEKIT_URL's
  http(s), else `http://livekit:7880`. CSP: `sfuOrigins` puts its wss + https origin into the
  page's `connect-src`. Deploy: compose profile `call`, `deploy/livekit/start.sh` (keys from
  Slider's volume, TURN/TLS with Caddy's certificate – restart at once when it first appears, a renewed one only 2–4 h UTC: LiveKit's SIGTERM drains, taking no new rooms until every call in it ends), docs/self-hosting.md.
- Many people (`CallDock`): small view with more than 4 tiles = the speaker (`useSpokeAt`, last
  spoke wins, the agent too) + a chip „{n} im Anruf“ that enlarges; large = a grid up to 4 × 4,
  first page self + those who spoke last (kept in join order), the rest paged („Vorherige /
  Nächste Seite“, „x / y“).
- Signalling: a stream per tab (`GET /api/calls/live?peer=<id>`, the id is new per page load)
  says the calls one sees (`hello`, `call`, `ended`) and the signals for this tab alone;
  `POST /calls/:id/signal` relays offer/answer/candidates only between tabs of that call (from
  must be one's own tab). The hub is in memory – a restart of the API ends all calls; several
  API processes would need a shared hub.
- Leaving without hanging up: Bun notices a closed stream only when it writes to it – the
  stream pings every 10 s and a gone tab leaves 12 s after (`GONE_AFTER_MS`). A tab closed or
  loaded anew hangs up itself on `pagehide` (`keepalive` request). Vite's dev proxy does not
  close the API's stream when the browser goes: in dev only `pagehide` and the ping catch it, a
  hard-killed browser (Playwright's `browser.close()`) leaves its tab in the call until then.
- Networks (mesh only; LiveKit brings its own TURN): `CALL_ICE_SERVERS` (JSON list of `RTCIceServer`, `stun:`/`turn:` URLs, checked at
  start). Default none: calls work on the same network and localhost only; across NATs a TURN
  server (coturn) is needed. The stream's `hello` (every open page) carries only the `stun:`
  entries; TURN credentials come only with `CallJoined`. With `CALL_TURN_SECRET` (coturn
  `use-auth-secret` / `static-auth-secret`) each joiner gets their own: username
  `<expiry s>:<userId>` (12 h), credential base64 HMAC-SHA1 – the list's static ones are only
  the fallback without it.
- No recording (no audio or video is kept). Written along only where notes are on
  (`callNotes` and live/AI keys, below): then every turn is transcribed and the agent writes
  notes from it – the call shows „Wird mitgeschrieben“.
- Desktop: `tabs.mjs` answers `getDisplayMedia` with the system's picker where there is one
  (macOS 15+, `useSystemPicker`), else the first screen; the packaged mac apps carry the
  microphone/camera entitlements and `NSMicrophoneUsageDescription`/`NSCameraUsageDescription`
  (without them macOS never asks and the tracks stay silent).
- Looking at it: scratch API + Vite on own ports (see Sender); Chrome with
  `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream` and context permissions
  `camera`, `microphone` gives each browser a moving test picture; `--auto-select-desktop-capture-source=Entire screen`
  answers screen sharing. Two browser contexts (the second with a seeded session cookie) call
  each other; check `video.videoWidth` > 0 on both sides. More people: with the scratch API
  stopped, a bun script inserts `users` + `workspace_members` + `sessions` (`token_hash` = sha256
  hex of the cookie's `slider_session`) into `<DATA_DIR>/db`. A call over only becomes an entry
  when something was said: while „Wird mitgeschrieben“ shows, `POST /api/calls/:id/transcript`
  `{peerId, text}` per context (its `peerId` from its `calls/live?peer=` request) gives real
  lines. A `page.goto` reloads and so hangs up – move around by clicks while in a call.
- Looking at it through LiveKit: `brew install livekit livekit-cli`, `livekit-server --dev`
  (ws://localhost:7880, devkey/secret) and the scratch API with `LIVEKIT_URL=ws://localhost:7880`
  (the webhook needs a config file with `webhook: {api_key: devkey, urls: [http://localhost:<api
port>/api/calls/livekit]}` and `--config`). Rooms: `lk room list` / `lk room participants list
<call id>` (`--url ws://localhost:7880 --api-key devkey --api-secret secret`). Many people
  without many Chromes: join each extra person through the API (open its `live` stream, `POST
/calls/:id/join` – more users via the email code flow against a small SMTP sink, `SMTP_URL` /
  `MAIL_FROM` on the scratch API), then `lk room join --identity <its peerId> --publish-demo <call
id>` publishes a moving picture as that tab. Measured 2026-11-22: 2 Chromium + 10 `lk`
  publishers, all 12 videos played in the large grid for 30 s+, a foreign identity was sent out by
  the webhook, hanging up closed the room. Without `LIVEKIT_URL` the same check runs the mesh.
- Agents in calls (the user's call 2026-11-19): every tab writes down only its own person –
  `lib/listener.ts` takes the call's mic track to 16 kHz into `LiveTranscript` (Mistral realtime,
  token from `POST /calls/:id/live`) and posts each turn to `POST /calls/:id/transcript`. Loaded
  only while the call has `notes` or `agent`. Turn end (2026-11-20): the call's `LiveTranscript`
  asks for Voxtral's `turn_detection` (aggressive preset; only when an `onSignal` is given –
  Viewer/Writer voice unchanged). At `turn.end` the listener flushes and cuts once the text since
  the last turn ends in `.?!…` or at `transcription.done`, at most 1.2 s; without turn events it
  falls back to 0.5 s quiet + flush. Traps, measured with a probe: `turn.end` comes 420–860 ms
  after speech end, but its last words can come after it (0–60 ms in the probe, more in the
  browser) – cutting on „no new words for 200–350 ms“ split „Hauptstadt von | Australien?“. A
  flush ends the realtime session (`session.created` follows); `transcription.done` ~450 ms after
  it. Without turn detection words lag 0.7–1.2 s behind speech.
- Notes („Notizen in Anrufen“, KI tab, `workspaces.call_notes`, default on): a call has `notes`
  when the setting is on and the workspace has a `live` and an `ai` key (`notesIn`, decided at
  the call's start). The notes stand at the call only (`call_records`, below): its page, and
  their start as two lines in the chat's call box (`CallEntry`, `CallBrief.summary`), sent
  live as `changed` once written (`announceCallNotes`). No agent posts them into the
  conversation any more (2026-11-25: the user found them twice – once in the call, once as an
  agent's message; `services/call-notes.ts` and `afterCall` are gone).
- Calling an agent: `POST /cloud/agents/:id/call` (who may write to it, needs `live`, else 409)
  – a call of one's own (`place` `agent:<agent>:<user>`, `channelId` empty, nobody rings). An own
  agent call is the one with an empty `channelId` – check that, not `call.agent`, for title,
  link, camera and screen buttons. Where the `live` key is Mistral, each turn is answered by the
  fast voice path (`services/call-voice.ts`, below); else it goes into the agent's chat
  (`messageCloudAgent`) and the hub polls `getCloudAgent` for the finished reply (seconds).
- The fast voice path (2026-11-20, `speak` in `calls.ts`): `mistral-small-latest` streamed
  (`streamChat`, metered `live`) with a short German prompt (`voiceSystem`: per du with first
  names, one or two sentences, digits – it said „360 Tage“ and „Herr Hofmann“ before), its last
  16 turns, who is there, the agent chat's summary and the call's orders. Work goes through the
  tools `auftrag_ausfuehren` (sent at once), `auftrag_vormerken` (listed) and `auftrag_verwerfen`
  (see „Orders from a call“); no text but an order → „Ich kümmere mich drum: „X“.“ / „Hab ich
  vorgemerkt: …“ / „Verworfen: …“ (`saidOf`). The answer is cut into parts as it streams (`speechCut`:
  after `.!?…` + space, not after digits or abbreviations; the first part also at `, ; : –`
  after 60 chars) and each part becomes a `say` at once. Each turn is kept in the agent's first
  chat afterwards (`noteCallTurn`, not while the agent runs). `warm` (on call/bring-in/first
  turn) loads the live key, the voice list and the chat summary ahead – the first answer was
  ~0.8 s slower cold. Not a word after 700 ms (about one turn in ten): a cached „Moment.“ is said
  meanwhile (`ACK`, made once per call, not in the history).
- Looking up in a call (2026-11-25; the user: a call agent „hat komplett gelogen“ – the quick voice
  has no tools, 400 tokens, and the warm prompt made it invent): the voice gets `nachschauen`
  {frage} on turns to it (never overheard) and is told never to guess. A look-up says „Ich schau
  nach.“ (`LOOK_ACK` when it wrote nothing) and `CallHub.lookUp` runs _not awaited_ (the call and
  the voice go on): the call's Cloud agent where who asked may write to it, else their own
  (`ownCloudAgent` – never one made for it), with a briefing as `prompt` (use tools now, no
  `SOFORT`/`AUFTRAG`, three spoken sentences, say when nothing is found) and the question as the
  chat's text; with more than one person in the call `foreign` (no mail/connections – the frage is
  the voice's words, read out to all). The answer is read out, its `SOFORT:` lines become orders,
  and it goes into `voiceHistory` as „(Nachgeschaut: …)“ + answer so the voice does not contradict
  it. Timeout (`AGENT_ANSWER_MS`) → „Das Nachschauen hat zu lange gedauert.“. `ORDER_HOWTO` now
  says questions are answered with the agent's own tools; only long work goes to an order. In an
  own-agent call the look-up also stands in its chat beside the call's one entry (`keep`). The
  look-ups of a call run one after the other (`call.looking`): two at once in one agent chat
  both read its last answer (`answerOf`). Tried live 2026-11-25 (`voiceAnswer`, real
  `mistral-small-latest`, two runs each): Q3 revenue, „was steht morgen in meinem Kalender“, „was
  hat Tom im Kanal geschrieben“ → `nachschauen` with no text before it; „hallo, wie geht's“ → an
  answer, no look-up; „mach sofort …“ → order; „mach die Anpassung“ with a slide → order with
  `folie`; „was steht auf der Folie“ → answered from the page. The whole path (Cloud agent with real
  tools) was not run live.
- The call's model (`workspaces.call_model`, `CALL_MODELS` review|create|quick, default review =
  Sonnet; „Der Agent im Anruf denkt mit“ under „Notizen in Anrufen“, `PATCH /workspaces/:id/ai`
  `callModel`): look-ups and every `ask` turn pass it through `messageCloudAgent(… model)` →
  `Waiting.model` → `callModelConnection` (only `model` swapped, usage booked as usual; quick =
  `quickModelOf`). Asked at each turn (`thinksOn` – a change applies mid-call). The first turn of a notes agent
  made without the quick voice runs on it too (`createCloudAgent(… model)` in `wake`). Not covered,
  on purpose: orders sent off (ordinary agents outliving the call, review model; slide orders on
  Slider's AI) and the quick voice itself (Mistral). A failed turn leaves the next asked
  (`call.asking` catches). A run batches waiting messages of the same person
  (`joins`): the first message's model wins.
- Adding to a conversation's call: „Hinzufügen“ (`personAdd`) in the dock (`AddToCall`) – first
  „Neuer Agent“ (marked on open, `Menu`'s `pickFirst`; ↵ brings it), then the agents one may write
  to, a line (`MenuAction.divider`), the workspace's members not in the call (ringing ones greyed).
  With an agent in it only people („Person dazuholen“). An agent → `POST /calls/:id/agent`
  (same rights and `live` 409 as calling it; `invitedBy`; it works with the inviter's rights);
  `agentId: null` makes one first (`createIdleCloudAgent`: no order, empty chat, titled „Anruf mit
  … am …“, the area's where one may, else private; the `live` check comes before, so none is left
  over). ✕ on its tile → `POST /calls/:id/agent/leave` (anyone in the call). A member →
  `POST /calls/:id/invite`: rung 45 s as a guest of the call (`Call.guests`) – in its audience and
  `people` though they do not see the conversation (`freshen` keeps them), they join through the
  conversation's call route like the others. Only direct and group calls end „unanswered“ /
  „declined“; a meeting whose guest does not answer goes on.
- No call goes on with nobody in it: a tab that dropped its call without hanging up (an error, a
  sign-in change, a page part reloaded) but still is a peer at the hub sees itself in the next
  `hello` / `call` and hangs up there (`leaveIfLeftBehind`, not while joining or handing over the
  last words); `signedIn` hangs up (`goingAway`) instead of only tearing down – a stream reopened
  with the same `peerId` cancels the hub's 12 s leave, which kept a lone „Beitreten“ with one's
  own face. A stream event that throws is caught (the stream goes on); what breaks in the dock or
  ringing card is caught by `CallGuard`: hung up, toast „Der Anruf wurde wegen eines Fehlers
  beendet.“, the app goes on. A brought-in agent answers turns to it (`spokenTo`):
  `CALL_AGENT_ADDRESS` (`\bagent(in)?\b`, not „Agentur“), its short name (`calledBy`: at the start,
  after „hey/hallo“, at the end; not a ≥4-word chat title), or who it just answered going on
  within 30 s (`FOLLOW_UP_MS`) – unless that turn names another person in the call („Vera, …“).
  Other turns it overhears like a colleague (the user's call 2026-11-24: „nicht nur auf agent
  hören sondern wie ein richtiger kollege“): 1.5 s after the talk pauses (`overhear`, each new
  turn restarts it) the quick voice gets the lines since it last spoke with `overheard` – it
  answers `[still]` (never read out, `SILENT_MARK`) or chimes in; no „denkt“, no „Moment.“, only
  `auftrag_vormerken`/`auftrag_verwerfen` (a now-order overheard is listed, never sent), anyone
  speaking before its first word aborts it (`call.quiet`). Silently: no history entry, `heardFrom`
  stays. Only on the fast path (a Cloud agent per turn would be seconds and an AI round each),
  only where the speaker may write to the agent, counted against `aiRequests` (over it: quiet).
  The message carries who is there plus the lines since it was last asked
  (`heardFrom`, at most 40 lines / 8000 chars), ending „<Name> zu dir: …“. Measured with Claude:
  „Agent, wann ist laut uns der Launch?“ after „Launch ist am dritten März“ → right answer in
  ~2 s. The live token always carries „Agent“ as a key term.
- Its voice: where the `live` key is Mistral, `say` has `voice: true` and a `sayId`; the hub
  starts `speechStream` (`POST /v1/audio/speech`, `stream: true`, SSE `speech.audio.delta` with
  base64 WAV – 16-bit, 24 kHz mono, a header per generation; German preset Heidi, metered
  `voice`) the moment the part exists and keeps its chunks for every tab (last 12 parts). Each
  tab fetches `GET /calls/:id/says/:sayId?peer=` as soon as `say` arrives (`fetchVoice`) and
  `speaker.ts` schedules the PCM gaplessly through Web Audio (one `AudioContext`, woken in the
  click that joins – `wakeVoice`); a part resolves 150 ms before its end so the next follows
  without a gap (measured: 0 gaps over 3 parts). Audio failed before its first byte → 502 → the
  tab reads the part with `speechSynthesis`.
- Which voice: each person's own (`users.call_voice`, `/einstellungen` „Anrufe“,
  `CallVoiceSection`, `/me/call-voice`) – the agent speaks in the voice of `call.agentBy`, who
  called it or brought it into a group's call (user's call; reset with `call.voice`/`call.ack`
  when another brings it). Picked from the live key's `GET /v1/audio/voices` of the first of the
  person's workspaces whose live key is Mistral (presets and the account's own, German first –
  only Heidi is German, but every preset speaks German, with its accent; checked by transcribing
  samples back; presets' slugs are the same on every key). Unpicked: the first German one. Read
  once per call (`voiceOf`, `AiConnection.speechVoice`). Samples (non-streamed `/audio/speech`)
  are kept in memory per key and voice. The workspace column of 0139 is dropped by 0140.
  Picked as „Sprache“ → „Stimme“ → „Stimmung“ (`call-voice-choices.ts`): 66 presets in 22
  languages (`fr`/`fr_fr` and `en_GB`/`en_gb` are one), a speaker's moods („Paul - Sad“) one entry
  with a „Stimmung“ row only where it has several (plain first, then Neutral). Each change saves
  and reads the sample – German for all on purpose: the call's agent always speaks German.
- Talking over it (barge-in): the listener stays on while the agent speaks. One's own voice louder
  than 0.05 RMS (echo cancelling leaves the agent's below that; normal speech gate 0.02) for 160 ms
  (a leaky counter: a dip takes off a quarter of its length) stops it: the tab hushes at once, drops
  the answer's later parts and posts `POST /calls/:id/hush {peerId, heard}`; the server aborts the
  stream and the speech, publishes `hush` (every tab stops) and keeps only the parts heard up to
  `heard` + „… (unterbrochen)“ in the history. While the agent speaks and nobody talks over it, what
  the transcription hears is dropped (echo guard); talking over keeps the words of the last 800 ms.
  Mic blocks are 2048 samples (~43 ms). Measured (fake mic, 2 runs): talking start → silent here
  224–267 ms, `hush` in all tabs 232–283 ms; a bare „Stopp,“ (~130 ms loud, then a pause) stops it
  only with the next words (~1.05 s). A hush cuts the voice's last answer only where what was heard
  is part of it or its „Moment.“ (`answer.ack`) – talked over during a look-up's answer read out
  after it, that answer and what was found stay as they were – unless the next answer is already
  being written (`answering`, not yet `kept`, not only overheard): that one goes whole.
- Measured 2026-11-20 (10 German questions, real Mistral; server = transcript post → event,
  browser = speech end in a fake-mic Chromium → first sound): before – Cloud agent polled, MP3
  per answer – `say` 2.17 s median / 2.89 s p95, audio 3.01 / 4.63 s after the post, first sound
  ~4.6 s after speech end. After – `say` 0.44 / 0.76 s, first audio byte 0.76 / 1.12 s; turn
  handed over 0.75–0.99 s, first sound 1.59–1.72 s median, p95 2.0–3.1 s (3 runs). The floor is
  Voxtral's turn end (~0.75 s) + Mistral Small's first sentence (~0.45 s) + TTS first byte
  (~0.3 s); ≤ 1.2 s would need a speculative start on `turn.eager_end`.
- Orders from a call (the user's call 2026-11-19, changed 2026-11-24: „klar werden was direkt
  gemacht werden soll und er dann macht und was er sich erstmal als auftrag vorbehält und einfach
  auflistet“ – no more „Soll ich X losschicken?“): the agent in a call (own or brought in) is told
  (`ORDER_HOWTO`, on the first turn of an own call, in every message of a brought-in one) not to
  do longer work in the call but to give it to an agent of its own: said to be done now →
  `SOFORT: <Titel> | <Auftrag>` (fast path: tool `auftrag_ausfuehren`), sent at once with the
  speaker's rights, no question back; work that only came up → `AUFTRAG: <Titel> | <Auftrag>`
  (`auftrag_vormerken`), listed quietly as `proposed` („Vorgemerkt | ✓ schickt es los“ in the
  dock), nobody asked; dropped → `VERWERFEN: <Titel>` (`auftrag_verwerfen`, `drop`: by title,
  else by its words). `ordersIn` takes the lines out of the answer, `give` applies them
  (`propose` hands back what it made or changed; a now-order under a listed title sends that
  one). Listed work is also sent/dropped by voice without the agent (`orderReply`, the turn is not
  passed on): „Schick … los“ / „Verwirf …“ / „Vergiss …“, ≤ 10 words, for the orders it names
  (`namedIn`: half a title's words by 5-letter stems, or one ≥ 6 letters), „alle“, or the only one
  listed when nothing else is said („Schick ihn los“) – never a plain „ja“ (listed work was not
  asked about), never „Schick Ben die Mail ab“ beside an unrelated listed one; the agent says
  „Losgeschickt: …“ / „Verworfen: …“. ✓ „Losschicken“ / ✕ „Verwerfen“ in the dock's „Aufträge“
  (`POST /calls/:id/orders/:orderId {send}`) as before, silent. Sent = `createCloudAgent` with
  the sending person's rights (in the call's area, else outside it); the hub polls it every 3 s
  while the call runs (`running` + `doing` → `done`). An order about the presentation in front
  (the user, 2026-11-25: „im call in slider … mach mal die anpassung → einfach n kommentar
  schreiben und ki drauf senden, kein extra agent“): where the speaker's page has a Slider line
  (`slideInFront`) the voice's order tools get `folie` (offered then only) and a system line;
  `folie: true` marks the order in `call.orderOnSlide` (beside it – the call's state goes to every
  tab; `propose` keeps it through a replace, drop/✕ clear it). Sent by who asked (their `here`),
  `toSlide` does what `edit_slides` does (`askSliderAi`: their comment on that slide, anchor
  `slide`, links as names, counted as an AI request), polls the proposal: `doing` „Die KI ändert
  die Folie“ (no number – the file's differs with hidden slides), applied → „Fertig“, asks/nothing changed → `done` with `doing` saying so (the card shows it)
  and a question said aloud; refused (no edit right, no ODP, no key – `ApiError`, German) →
  `failed`, said in the call too. Sent by someone else, or a `SOFORT:` text line (no flag): an
  agent as before – also every call without the quick voice (live service not Mistral: text
  path, no `folie`). The happy path is untested in api (calls' test context has no editable ODP –
  `edit_slides`'s own success path is untested too); the refusal is. Whether the voice model sets
  `folie` was not tried live. Cloud agents rename themselves with `name_chat` – the howto
  tells them not to, else the called agent took the order's name. Measured with Claude (old
  confirm flow): proposal ~4 s, a memo agent done in ~21 s.
- Correcting a waiting order (the user's call 2026-11-20: „Ja, und nenn ihn Test 2 Bereich“ gave a
  second, identical order): a correction is the same order, changed (`propose`: same id, new
  title + text). The model names it – tool field `ersetzt` / line `AUFTRAG: … | … | ersetzt:
<alter Titel>` – and the voice prompt lists the waiting orders' text; the server also takes a proposal
  under a waiting order's title (Mistral Small re-proposes the waiting one beside a new one) and,
  with one waiting, any `ersetzt`. A yes/no with a change („Ja, nenn es …“, „Nein, lieber …“;
  `orderReply`'s change words) is not a yes: it goes to the agent, which amends it.
  Measured with Mistral Small (8+6 runs): amended in place every time; a different order while one
  waits stays a second order in 7/8 (once a renamed re-proposal without `ersetzt` doubled it).
  The prompt said „ersetzt = <Titel>“ first – titles then came out as „X = Name“.
- The agent that writes along answers too: in a call with `notes`, a turn „Agent, …“ with no
  agent in the call `wake`s it – a Cloud agent made then as the speaker (call area, else none),
  titled like the notes („Notizen: Anruf in … am …“), shown as the call's agent (✕ sends it
  away, the next „Agent, …“ brings the same one back). It writes no notes after the call (they
  stand at the call). Measured with Claude: answer ~2 s. It is its maker's private
  agent (in a group or direct call): the others in the call ask it through its maker (`ask`'s
  `through`), `confined` to posting into the call's conversation – never with the maker's tools.
  Everything said before a question goes along marked „Gesagtes, kein Auftrag an dich“ (also the
  stored protocol); `heardFrom` moves only once a question is taken (a refused one keeps it), a no
  is said once a minute per person (`refused`), `mayAsk` keeps only real answers.
- Who sees a conversation's call is asked anew (`freshen`) when older than 5 s at the next event
  and before every stream's `hello`: one taken out is sent `ended` and `leave`s with every tab.
  At once too when someone may have been taken out – `leaveGroup`, `setAreaMembers` (someone
  gone), `updateArea` (visibility), `removeMember` call `audienceShrank(workspaceId)`
  (`call-audience.ts`, weak registry of the hubs) → `CallHub.freshenIn` – a quiet P2P call
  keeps nobody who left.
- A wrong Mistral key is marked broken on its first refused token (401) – after that `live` is
  off (notes off, agent calls 409). In a scratch check with a placeholder key, route
  `**/api/calls/*/live` to `null` in Playwright and stub `speechSynthesis` (headless Chromium
  has no voices: `onend` fires at once or never; `speak` gives up after the reading time).
- `leave()` waits ~0.7 s so the last turn lands before the call ends; `leaving` keeps the call
  id so a `pagehide` in that window still leaves (else a ghost through Vite's proxy).
- Calls that are over are kept (`call_records`, `services/call-records.ts`, migration 0143) where
  they were written down (an agent in it or notes on – `call.record` fills only then) and
  something was said: people's turns from `heard()`, the agent's from `say()` (an answer's parts
  in one turn, its „Moment.“ not; `hush()` cuts it to what was heard, „… (unterbrochen)“), the
  orders sent. `CallHub` hands it over in `end()` (`keep`, wired in `app.ts`). One's own call
  with an agent is ONE `cloud_agent_messages` row (`call_id`, `keepCallInChat`) instead of a
  message per turn – its text is the agent's memory of the call (later runs read it as its own
  turn), the chats show the entry (`CloudAgentMessage.call`, `CallEntry`) and the page
  (`…/agenten/:id/anruf/:callId`, Sender `…/agent/:id/anruf/:callId`). A conversation's call is
  ONE `sender_messages` row too (`call_id`, migration 0144, `keepCallInConversation`), authored
  by who started it, not editable or deletable, opening `…/kanal/:id/anruf/:callId` (Sender
  `CallPage` serves both); an agent brought in keeps `noteCallTurn` per turn in its chat. Unread:
  no news to who was in it – a sender entry is skipped when `call_records.person_ids` has the
  reader, an agent-chat entry when its `user_id` is the reader (`unreadOf`, `agentUnread`,
  `sender-news.ts`); others count it once like a message. Notes: `runToolCall` (`anruf_notizen`, feature `summary`) once in the
  background, links = orders' agents, the call's area, names said resolved with the starter's
  `searchNodes` – filtered per viewer in `GET /calls/:id/record` (404 for who doesn't see the
  conversation/agent). `notesState` 'pending' left by a restart is written on the next open.
  Export `anrufe.json` (own words + notes), deletion anonymises (`anonymiseCalls`). In a scratch
  check `page.route` the agent's GET (add a message with `call`) and `/api/calls/*/record`.

## Companion – „Begleiter“ (`features/companion/`, `services/companion.ts`, `lib/companion.ts`)

> Web side removed (2026-12-16, the user's call: „die Companion App raus“) – page, button, setting,
> watch, the show stepped from the phone. The API (`services/companion.ts`, `/calls/companion`,
> `users.companion`) is still there, unused by the web app. What follows describes the old state.

- The phone beside the computer shows what goes with the computer's page at `/begleiter`: mail →
  „KI zur Mail“ (`MailAside`), chat → its agents, calendar → the event / the day's column, file →
  preview + Verlauf (a page `/dateien/seite/:id` or diagram `/diagramm/:id` too), to-do
  (`?aufgabe=`) → its card (tapped: its panel on the phone), area chat without a channel → the
  area's first channel, deck → the slide shown + its open comments (during a slide show: the
  presenter remote, below), Writer/Reader → comments, anything else → coming events + own to-dos. Below it the workspace's AI (`CompanionChat`, Cloud's chat
  with `here`) and the call button in the header; mail and calendar have their own „Nachfragen“,
  so no field below there (`ASKS_ITSELF`).
- Wire: every tab (`CompanionWatch`, in `router.tsx`) posts `POST /calls/companion`
  `{peerId, device, active, view}` whenever that changes (page, lines, in front / left;
  debounced); `CompanionHub` (memory) keeps the newest desktop per user and sends SSE
  `companion` on the existing `/calls/live`. `view` comes
  from the path (`lib/view.ts` `viewOf`) plus the page's call-here lines (`ownCallHere`) – so the
  agent on the phone knows what the computer shows. The desk is „active“ with its tab in front and
  input in the last 2 min (`COMPANION_RECENT_MS`), „there“ for 60 min (`COMPANION_GONE_MS`).
  The hub is in memory: one API process (a second one would split the tabs). Bounded: reports
  1200 per 10 min per user, 20 tabs per user (a new one takes the place of the oldest without its stream),
  a report whose stream never came is dropped after 2 min unheard. „Nie“: tabs post `view: null`,
  nothing of their page.
- `lib/device.ts`: phone = coarse pointer and small (< 768 wide or < 500 high); tablet = coarse
  pointer, bigger, no `any-pointer: fine` → reports as phone (never the desk) and is only offered
  the companion (`CompanionButton`), never opened by itself; anything else is a desk.
- A dead tab's stream is noticed only when a write fails – behind a proxy (the Vite dev proxy
  holds the upstream; seen in e2e) or with a lid closed that can take minutes. So „active“ and a
  running show count only while the tab keeps saying it: a desk in use or presenting re-posts its
  unchanged report every `COMPANION_REFRESH_MS` (60 s), the hub drops both after 1.5× that
  (`live()` in `services/companion.ts`). Without it a zombie that last said „active“ outranked the
  tab really worked at once that one went idle.
- Back channel: the phone posts `POST /calls/companion/command` (`companionCommandSchema`: a show
  step `{type:'show', deckId, action: next|prev|black, from: slideId}` or `{type:'open', path}`);
  the hub hands it to the one desk tab the phone shows (`deskTab`), SSE `companion-command`; 404
  when no desk; 1200/h. `path` must be the app's own (`companionPathSchema`: starts with one `/`,
  not `//` or `/\`) – checked on both sides. A desk with a show or call running reports `busy`:
  `open` is refused there (409, the phone toasts why). 204 only means written into a stream that
  may be dead unnoticed (up to a heartbeat), so the phone says „Am Computer geöffnet.“ only once
  the desk's report shows that page (`openAtDesk`/`deskShows`, 5 s), else an error toast.
- Slide show remote: `PresentationMode` and `PresenterView` call `useShowRemote` (`show-hooks.ts`):
  publish `{deckId, slideId, ended, black, startedAt, slideIds}` (the list fixed at the show's
  start) into `lib/companion.ts` (`setCompanionShow`),
  `report.ts` adds it to the deck's view and posts show changes without the settle delay. A step is
  applied only if `from` is the slide shown (idempotent, a double tap does not skip two). The phone
  (`CompanionShow.tsx`) lists the slides by `slideIds` (`showSlidesOf` only for a tab that sent
  none), its stopwatch from the earliest `startedAt` heard (presenter view and audience window
  each start their own),
  steps optimistically (forgotten after 2.5 s if the desk did not move), notes A−/A+ kept per
  browser (`slider.companion.notesSize`). A show ranks above „active“ and keeps the desk in use.
- Touched, it holds still (`lib/hold.ts`): while the phone was touched in the last 20 s
  (`BUSY_MS`) a new desk page waits in a bar „Am Computer: … | Zeigen“; „Am Computer öffnen“
  (header, when the phone has `?aufgabe=` or `?termin=` open) sends that page to the desk.
- Rest (`lib/ambient.ts`, `CompanionAmbient.tsx`): 2 min untouched with the same desk page →
  near-black overlay, big clock, one line (the kind only, no title – passers-by), shifts a few px
  every 3 min against burn-in; a tap or a new desk page wakes it – on `click`, not `pointerdown`
  (gone on the touch, its click would hit ✕ below); never during a show,
  the AI chat or an open to-do/event panel. A web page cannot dim the screen itself.
- Setting `users.companion` (`auto` default | `ask` | `never`), on `/einstellungen` in its own
  section „Begleiter“ and by the agents' `change_settings`. `auto` opens it on the phone only when it lies there (seen, untouched
  20 s, no field focused, no call) and the computer is in use, not again after ✕ until the computer
  was left (`lib/auto.ts` `opensByItself`) – left = not heard in use for 2 min (`deskLeft`, timed
  on the phone: a desk tab reloading sends `desk: null` a moment, or the hub falls back to an
  idle tab with an old `at`). A broken stream forgets the desk after
  15 s without reconnect (`companionStreamLost`). `ask` (and `auto` once left): `CompanionButton`, an icon
  left of the date in the header on a phone, green dot while the computer is in use – no pop-up.
- Screen Wake Lock (`lib/wake-lock.ts`) only while the computer is there; re-taken on
  `visibilitychange` (browsers drop it when hidden). Needs https (localhost counts).
- Kept on the account, so the phone sees them: the mail agent mapping and hidden calendars
  (`user_kept`, `GET/PUT /me/kept/:key`, keys in `packages/shared/src/kept.ts`, web `useKept`;
  the browser's copy is per account, an old unscoped copy goes up once only where no other account
  is signed in; in the export as `gemerkt.json`). `set` takes a change, not a value: sent, it is
  applied to what the server keeps right then (GET, then PUT) – the other device's change made
  meanwhile is not overwritten. The workspace of `/d/`, `/t/`, `/r/`,
  `/diagramm/` comes from what the page loaded (query cache, `useOpenedWorkspace`).
- Check: web `features/companion/lib/companion.test.ts` (`viewOf`, `opensByItself`, `offered`),
  api `calls.test.ts` (hub, SSE, commands, the zombie tab), `cloud.test.ts` „opens an area …“
  (`here` in the prompt), `account-data.test.ts` (setting, kept, export); e2e
  `17-companion.spec.ts` (desk + phone + tablet contexts; the phone's waits via
  `context.clock.install()` + `fastForward`, ~15 s). Other agents' edits reload the e2e dev server
  (HMR) – a long real-time wait there is flaky, use the clock.

## „Installationen“ – switching between Eigen Offices (2026-12-15, the user's call)

- The header's workspace menu (`WorkspaceMenu`, beside the app logo – as Slack's top left) shows
  the workspace one is in and lists the other installations one goes to (`InstallationRows`,
  `useInstallations`) – one installation, one workspace, so another workspace is another
  installation (the user, 2026-12-15; no „Neuer Workspace“: a new one is a new installation).
  Kept per account on each installation (`/me/kept/installations`, origins only – https, or http
  on this machine; `installationOrigin` in `@slider/shared` › `kept.ts`; a host without a dot is
  refused but on this machine). „Workspace beitreten …“ takes an address or an invitation link
  (`/join/…`), typed in place: kept first – `useKept`'s setter settles once the server has it,
  leaving at once cancelled the write – then the link's own page (`?von-installation=` added).
  „Entfernen“ takes one off the list.
- Going from A to B opens `B/?von-installation=A`; B reads it as the app loads (before the router
  redirects, `takeArrival`), keeps it for the tab and adds A once someone is signed in – the way
  back without typing. Only the host is shown, never a name the other side hands over (a link can
  carry any address). `von` alone is taken (`/dateien/seiten?von=`).
- Cloud's app (`desktop/cloud`) switches in its window: `cloudDesktop.openInstallation` →
  `cloud:installation` (only an exact https origin, or this machine). Signed in there before (and
  `/api/me` still knows the person): the session kept for it (`sessions.bin` beside
  `session.bin`, sealed, `session.mjs`) becomes the app's, the one left is kept; the tabs and the
  Finder's place go and come as on signing out and in (one account's). Not yet: asked first, the
  host named (an address can come by a link), then the browser signs in as at the start, the
  window stays until it is done. „Abmelden …“ ends them all; a
  session that ended on its server only itself. Slider's app syncs with its one server
  (`/desktop/cloud/start` refuses another while signed in): no switch there – its tabs hand the
  other address to the browser.

## Hosted instance


- A new release reaches an app left open (an installed one, for days) by `lib/app-version.ts`:
  the page's release (first `version` seen, `/me` or `/api/health`) against the server's,
  `/api/health` asked every 5 min and on focus/blur/visibility. It reloads only when quiet –
  window not in front, 2 min without input, no call (`holdReload` in `CallProvider`), no
  `beforeunload` guard (a synthetic event asks them all: editor outbox, uploads, reader) and no
  text in a textarea/contenteditable; till then Einstellungen → Version shows „Neu laden“. A
  checkout has no `OFFICE_VERSION`, so nothing happens in dev. Desktop on the Mac (ad-hoc signed)
  does not update itself – the web pages inside do, by the same check.

- The hosted office's address is one constant per platform, a placeholder (`office.example.com`)
  until its domain is set: `HOSTED_URL` (`packages/shared/src/desktop.ts`), `HOSTED_SERVER`
  (`desktop/hosted.mjs`), `OFFICE_SERVER` (`mobile/ios/project.yml`, `Session.swift`) and
  `officeServer` (`mobile/android/app/build.gradle.kts`) – store builds sign in there, self-hosted
  ones set their own at build time or with „Server ändern“. Since 2026-12-09 nothing of the former hosts is left: no migration of
  sessions, links or tabs from an older address (`movedServer` & co. are gone), app ids are
  `eigen.office.*` (desktop) and `eigen.office` (iPad, Android) – a new app for the stores and the
  systems, installed builds with the old ids do not update to it.
- The website left this repository on 2026-11-30:
  it is eigen-hq/eigen-website (locally `~/Developer/eigen-website`), with its own image,
  `deploy/website/` and `deploy-website.yml`; older notes here that say `apps/site` mean it.
  It renders a snapshot of a few app components (`src/app/` there), so changes to the app's
  look no longer reach it. Still in this repo: the stack's side (`deploy/docker-compose.website.yml`,
  `WEBSITE_DOMAIN`/`WEBSITE_DIR` in deploy/.env – Caddy mounts the site's `website.caddy` from
  that checkout at `/opt/slider-site`) and the API routes the site calls (`/api/contact`,
  `/api/site-live`, `packages/shared/src/site-live.ts`; the site keeps a copy of that file –
  change both). `deploy.sh` no longer builds the site's image: it stops while it is missing.
  The site needs a domain of its own (`WEBSITE_DOMAIN`) before it is served again.

## Desktop app (`desktop/`)

- Electron shell around the self-hosted setup: `main.mjs` has the staged Bun API
  (`apps/api/src/supervisor.ts`) started with `NODE_ENV=production OFFICE_DESKTOP=true` – as a
  service of its own, see „One service per computer“ – and loads the web app it serves. Not a bun workspace: own `package.json`/`bun.lock`. From the root `bun run desktop` installs,
  stages and starts it (`bun run open` in `desktop/` starts the last stage without building).
  Started from the repo it runs a clone of Electron.app named `node_modules/.slider-dev/Slider.app`
  (`scripts/dev-name.mjs`): the Dock takes the bundle folder's name, the Info.plist alone is not enough.
- `OFFICE_DESKTOP`: dev login allowed in production, `HOST` defaults to and must stay loopback,
  the owner is instance admin (AI keys via the normal Integrationen page), unused accounts never
  deleted. The Electron env is clean (no shell variables, no `.env`) – Bun loads `.env` from its
  cwd, so testing the API from the repo root picks up the dev logins and turns dev login off.
- Sign-in to a Slider server (BER-201, like Figma): „Anmelden“ → local `POST /desktop/cloud/start`
  (PKCE) → system browser on `<server>/desktop-anmelden` → `POST /auth/desktop/code` (signed,
  5 min, taken once) → `slider://auth?code&state` → Electron `open-url` → local
  `/desktop/cloud/finish` trades it at `<server>/api/auth/desktop/token` for a session token, kept
  sealed in `<dataDir>/cloud.json`. Server like Bitwarden: „Anmelden“ goes to the one signed in to
  last (kept in `cloud.json` after signing out, too), else `OFFICE_CLOUD_URL` (default
  `HOSTED_URL`); „Server ändern“ on /konto sends `{ server }` – origin only, https unless
  loopback, `/api/health` must answer `ok` – and it counts once the sign-in finished. Another
  server starts the links (`cloud-sync.json`) afresh. Dev: `OFFICE_CLOUD_URL=http://localhost:5173
bun run desktop`, or type `http://localhost:5173` there. `slider://`
  from `electron .` registers the dev Electron; the real test is the packaged app.
- Signed in, the account's holdings live here as copies (`services/cloud-sync.ts`, a pass every
  15 s, after sign-in, on „Jetzt synchronisieren“ = `POST /desktop/cloud/sync`): workspaces and
  decks new/deleted on one side follow on the other (this machine's „Mein Workspace“ merges into
  the account's first writable one); local edit steps go up as their operations
  (`/edit/operations`, `clientEditId` `desktop:<step id>`, server's `applyWhatFits`); steps that
  aren't plain operations (revert, AI, pictures uploaded here) go up as a new version
  (`/revisions`); server changes come down via `GET /decks/:id/file` → `importUpload`. Links in
  `<dataDir>/cloud-sync.json`. Offline the pass stops at the first request, steps wait as local
  `deck_edits`. „Abmelden“ pushes first (refused offline), then works like iCloud: decks brought
  from the server (`origin: 'cloud'` in the link) are deleted unless marked „Auf diesem Computer
  behalten“ (`keep`, deck menu + chip on the thumbnail, `PUT /desktop/cloud/decks/:id/keep`, `CloudStatus.cloudDecks`);
  decks made here (`origin: 'local'`) always stay. Their links stay `detached` (workspace links
  are dropped – rematched by name): the same account signed in again joins them to their server
  decks, a side deleted meanwhile only drops the link. Links from before `origin` existed get it
  from which side's `createdAt` is younger. A missing `cloud-sync.json` while signed in is made
  on the next pass. The server dedupes identical bytes per workspace – tests need distinct
  files. Not carried yet: comments, folders, templates, decks without edit rights;
  renames go both ways (here wins when both changed). Electron still sets the server cookie
  (`/desktop/cloud/session`) so server pages opened in the app are signed in.
- Local server guard (`http/desktop-guard.ts`): the Host must be loopback (a page rebound to
  127.0.0.1 got the signed-in owner without a login before) and a request needs the page cookie
  `slider_desktop` (HMAC of the secret, set by Electron on its session after the API answers) or
  the `x-slider-desktop-secret` header; only `/api/health` is open. Plain curl gets 403. Tests:
  `test/helpers.ts` adds the cookie when the config is desktop.
- Live mode (`live.mjs`, `main.mjs` `followConnection`): signed in and the server answering
  `/api/health`, the tabs show the server's pages, live; two misses (checked every 10 s and on
  focus) move them to this computer's copies via the id maps of `/desktop/cloud/session`
  (`decks`, `workspaces` local→cloud, swapped in `/d/:id`, `/w/:id`, `?workspace=`); back online a
  sync pass goes first, then the tabs move back. A deck made offline has no server id yet: its tab
  stays local. The offline switch is not e2e-tested (no safe way to take the dev server down).
- Bridge `window.sliderDesktop` (`page-preload.cjs`: state, openFiles, saveAs, reveal, keep,
  signOut) is answered for this computer's and the server's pages; page deck ids are mapped to
  local ones in main. The web app asks for the bridge (`lib/desktop-bridge.ts`), never for the
  platform. In a Chromium browser without it, `lib/web-files.ts` does „Öffnen …“ / „Als Datei
  sichern …“ with File System Access: handles in IndexedDB `slider-web-files` (gone on sign-out),
  written 1.5 s after the edit `seq` moves and on blur, a newer `lastModified` on focus goes up as
  a new version; after a reload the browser lets Slider write again on the first click or key.
- Files on this computer (`services/local-files.ts`, `<dataDir>/local-files.json`): `fs.watch` on
  the linked files' folders (`.slider` temp files ignored), the DB revision looked at every 1 s,
  the files every 30 s as fallback. A step is written once editing rests 1.5 s, at once on
  `POST /desktop/files/sync` (Electron calls it on blur, focus and quit). The write is atomic
  (temp + rename) and keeps mode and xattrs (Finder tags; `com.apple.quarantine` skipped); a file
  renamed in its folder is found again by inode. An outside change comes in as a new version,
  `changedAt` makes the viewer say so.
- One service per computer (`desktop/service.mjs`, the user's plan of 2026-11-18 for Slider,
  Writer and Cloud as apps side by side): the API is no child of the app any more – started
  detached (own process group, log through a file descriptor), it is used by every app of the
  family and outlives the one that started it. Every app carries the whole service and can start
  it; what they share lies in one folder, `sharedFolder` = `<appData>/Slider` – Slider's own data
  folder, so nothing moved (data, `logs`, `port`, `keys.bin`). In it
  `service/apps/<pid>` names each app using the service, `service/state.json` the service that
  runs (pid, port, version), `service/lock` is held while one app starts or
  stops it, `service/newest` is the newest release that ran on the data. Rules:
  - The newer service wins (`newer`: version; from the repo `0.0.0` and the stage's time): an
    app finding an older one ends it and starts its own on the same port, the others go on with
    that. An older _release_ does not open data a newer one worked on
    (`refuseOlder`, noted once the newer one answered; repo starts are not counted and not
    refused). The version is the service's: the family's apps count on one line of versions.
  - The last app to go ends it (`leaveService`); with no app left it ends itself after three
    looks of 5 s (`OFFICE_APPS_DIR` → `watchApps` in `apps/api/src/supervisor.ts`,
    `desktop-apps.ts`), and the server ends when its supervisor is gone (`server.ts`,
    `process.ppid`) – killed alone it would hold port and data with nothing to end it.
  - A process is named by id _and_ start (`startedAt` / `processStarted`, the same words on
    both sides): an id alone is given out again, after a restart of the computer to any
    program, and a marker left then kept the service alive for good. macOS: `ps -o lstart=`
    under `LC_ALL=C TZ=UTC` (seen equal from a German locale in Berlin time). Linux:
    `/proc/<pid>/stat` field 22 with the boot id – `ps` works its `lstart` out from the clock
    there, a second apart between two looks or moved when the clock is set (from what is known
    of procps; **the Linux side has not run anywhere yet**). A look that fails (`null`) counts
    as running: it must not clear away a live app's marker. Markers and the lock are written
    whole (beside, then moved or hard-linked in): read half-written they looked left behind.
  - A pid from the state is only ever signalled when it runs `supervisor.ts` (`ps`; Linux:
    `/proc/<pid>/cmdline`). CI runs the check on Linux (test matrix „desktop service“) – look
    there first: it is the only place that side runs.
  - The database bears one process: besides the lock the _server_ – the process that has the
    data open – holds a port of its own from before it opens anything until it is gone
    (`OFFICE_GUARD_PORT` = port + 1000, `holdData`; taken → exit 76). So the lock can fail
    without two services on one data folder, and a server on its way out keeps the next one
    off: `useService` tries its start again (4 × 5 s) before it says the port is taken.
  - An app only uses a service the state names. One that answers on the port without
    (another person's on this computer, another data folder with the same port) is not ours.
  - The app looks every 5 s whether its service answers (`watchService`): gone for three looks
    it is taken or started anew; one that still runs is left alone for two minutes (it may be
    starting); started anew three times in ten minutes Slider says so and ends. Quitting waits
    up to 10 s for a start under way (it holds the lock).
    Check: `bun run --cwd desktop check:service` (real processes on a folder of its own, the
    repo's API, ~2 min, needs `apps/web/dist`) and api `desktop-apps.test.ts`.
    In the app: start with `OFFICE_USER_DATA=<folder>`, kill the service (back after 15 s), quit (service gone,
    `service/` empty but `apps/`). `service.mjs` is in `build.files` – a file `main.mjs` imports
    and that list lacks only fails in the packed app. Never stage (`bun run desktop`, `app`)
    while a desktop app from the repo runs: its service runs out of `desktop/build/app`.
    So far Slider is the only app using it – Cloud's app has no local API. Open:
  - The keys for a second app. `keys.bin` is encrypted by `safeStorage`, whose key is the
    keychain item `<app name> Safe Storage` (seen: „Slider Safe Storage“, „Cloud Safe
    Storage“) – another app cannot read Slider's without macOS asking the person, so it could
    use a running service but not start one alone. A keychain group shared by the apps needs
    them signed by one team with that entitlement; not built, not measured.
  - With a second app open the service outlives the app it came from: an update swaps that
    app's bundle under it (the next start of the updated app replaces it), and a Linux
    AppImage's mount may go with its app. Not measured.
- Reader's app (`desktop/reader`, scheme `slider-reader`, `bun run reader` / `reader:app` /
  `reader:dmg`, dev clone `--reader`) is Writer's over again: a window on the server's Reader
  pages, no service of its own; home is the PDFs, `/r/:id` a tab, the bar prints, exports and
  closes (`readerDesktop.docBar` ↔ `reader:desktop`, `features/reader/hooks/useReaderDesktop.ts`).
  Other apps' pages go to the browser. No `.pdf` file association: Writer's `.odt` one has no
  `open-file` behind it, so there is nothing to follow. Cloud's app does not hand Reader pages on
  yet (`APP_PAGES` there knows Slider and Writer only).
- Fixed port per install (`port` in that folder, from 47821): the page origin, and with it the
  IndexedDB outbox and service worker, hang on it. `OFFICE_SECRET`/`OFFICE_DATA_KEY` are generated
  once and kept in `userData/keys.bin`, encrypted by the keychain (`safeStorage`, async API).
- `bun run app` = `scripts/stage.mjs` + electron-builder. The stage is built like the Dockerfile
  (production install of `@slider/api` with `--linker hoisted`, sources, web built into the
  stage, the bun binary).
  electron-builder drops symlinks and `node_modules` from extraResources, so the stage is
  dereferenced (`cp -RL`) and copied in by `scripts/after-pack.cjs`. Output
  `desktop/dist/mac-arm64/Slider.app`, unsigned, arm64 (`bun run app`/`dmg` pass
  `-c.mac.identity=null`; the config itself is set up for signing).
- Release (release.yml job `desktop`, after a release's Publish run passed, beside the deploy;
  again by hand with its tag): `macos-14` builds the Mac (Apple Silicon only – no Intel build),
  `ubuntu-24.04` / `ubuntu-24.04-arm` Linux x64 / arm64 – never cross-build, `@napi-rs/canvas`
  and the staged bun are per platform. Artifact names are stable, so
  `releases/latest/download/<name>` works: `Slider-arm64.dmg`/`.zip`, `Slider-x86_64.AppImage`,
  `Slider-arm64.AppImage`, `Slider-amd64.deb`, `Slider-arm64.deb` (electron-builder turns
  `${arch}` into x86_64 for AppImage, amd64 for deb). Each build brings its own feed
  (`latest-mac.yml`, `latest-linux.yml`, `latest-linux-arm64.yml`), no merging. The version
  comes from the tag (`-c.extraMetadata.version`). Linux is unsigned and always uploaded; the deb
  maintainer is `author` in package.json. The Mac is signed only when the secrets `CSC_LINK`,
  `CSC_KEY_PASSWORD`, `APPLE_API_KEY` (.p8 contents), `APPLE_API_KEY_ID`, `APPLE_API_ISSUER` are
  set there: hardened runtime with `entitlements.mac.plist` (JIT for V8 and bun, library
  validation off for native addons), notarized, checked with codesign/spctl/stapler, uploaded.
  Without them the app is signed ad hoc (`codesign --sign -`, after a `--dir` build, the DMG then
  from `--prepackaged`) and only `Slider-arm64.dmg` goes on the release – no feed, no zip: macOS
  asks before the first start and installs no unsigned update. (`-c.mac.identity=-` does not do
  this: on a machine with any certificate electron-builder signs with that one.) A deb builds on
  the Mac too (`npx electron-builder --linux deb --x64`, binaries inside are the Mac's – only for
  checking the package); AppImage only on Linux.
- Planned (the user, 2026-11-27): releases are also to build an iPhone/iPad and an Android app –
  native shells around the web app, `mobile/ios` (SwiftUI) and `mobile/android` (Kotlin), not yet
  in any release workflow (no Capacitor/React Native/Expo project). The Mac stays Apple
  Silicon only, for every app (Desktop, Cloud, Writer, Sender): no Intel build is to come back.
- The release chain (2026-11-29): a published GitHub release → publish.yml („Publish“, the full
  ci.yml on its tag) → on success, by `workflow_run`: release.yml (image and desktop apps), whose
  job `deploy` calls deploy.yml (`workflow_call`) once `image-tags` is done (not when Release is
  run again by hand: an older tag would take the server back) – the server pulls
  `ghcr.io/eigen-hq/eigen-office:<version>` (`OFFICE_IMAGE` in deploy/.env, written by deploy.yml)
  instead of building: each release built on the server had filled the build cache (12 GB beside
  32 GB used, 2026-11-29). The package is private, so deploy.sh logs in for that one pull with the
  run's token (stdin, a throwaway `DOCKER_CONFIG`), then drops every other tag of the image and
  the old `slider:local`. Without `OFFICE_IMAGE` (an old tag, a self-hosted install) Slider is
  built as before. The website (deploy-website.yml) is built in CI too, for the server's
  platform (arm64), and handed to `deploy-website.sh --load` as a `docker save` on stdin. Still
  built on the server: speech to text (once, its image holds the model), the spam filter's small
  resolver. release.yml runs on main's workflow files with `TAG` from
  `workflow_run.head_branch` (GITHUB_REF_NAME is main there); the release event itself reads the
  tag's. Container image: release.yml builds each platform on its own runner (ubuntu-24.04,
  ubuntu-24.04-arm – the tag's smoke caches are out of main's reach), pushes by digest and tags
  `ghcr.io/eigen-hq/eigen-office:<version>`, `:<major.minor>`, `:latest`. GHCR makes the package
  private on its first push – set it public once by hand. `deploy/docker-compose.image.yml`
  (Slider + Postgres, no Caddy) pulls it, for hosts doing HTTPS.
- Linux: system window frame with the menu bar hidden (Alt shows it, „Datei“ in place of the app
  menu). `slider://` links arrive as an argument (first start or `second-instance`), not
  `open-url`; the .desktop file registers `x-scheme-handler/slider`. electron-updater updates
  both: the AppImage in place, the deb through `dpkg` behind `pkexec` (asks for the admin
  password; it knows the kind from `resources/package-type`, which electron-builder writes).
- Updates: `updates.mjs` (electron-updater, feed set in code because `--dir` builds have no
  `app-update.yml`), packaged app only, at start and every 6 h, asks „Neu starten“ once loaded,
  Hilfe → Nach Updates suchen; log in `userData/logs/updates.log`. macOS installs only signed
  updates – unsigned builds just log the refusal.
- LibreOffice (until P7b, 2026-12-01): the Mac app loaded a pinned TDF build into
  `userData/libreoffice` (asked at start, Hilfe → LibreOffice laden), kept as a plain folder (a
  copied `.app` hangs at `_dyld_start`) and re-signed ad hoc with `LSUIElement` so `soffice` showed
  no Dock icon; Linux used the system's. All gone (`libreoffice.mjs` removed); a folder left from
  then is not read. The service draws with the server Chrome – `RENDER_CHROME_PATH`, else the
  development install (`scripts/render-chrome.sh`); a packaged app carries none yet (open).
- Window = a `BaseWindow` (`titleBarStyle: hiddenInset`, traffic lights at 16/13, tabs from 88 px)
  with the tab bar as a 40 px `WebContentsView` (`tabbar/`) + one view per tab (`tabs.mjs`). Never
  a BrowserWindow with the bar as its own page: that page spans the window and on macOS it (with
  its drag region) took every real click meant for the views over it – Playwright's CDP clicks
  still worked, so only a real mouse shows it. Home
  („Präsentationen“) stays first; a `/d/:id` reached at home opens as a tab (or picks its tab) and
  home steps back – past `/neu` – inside the page, one `history.back()` after the router took the
  last. A tab leaving `/d/` closes and home follows via pushState + popstate. Open tabs are kept
  in `userData/tabs.json` (saved only after start and not while the window closes – views report
  `""` then). ⌘W / ⌘1–9 / ⌃Tab are menu items; the bar follows the app's theme by reading
  `data-theme` once a second. A double click on a tab renames its deck in place (only with
  `permissions.canManage`, read with the title): `tabs:rename` → main PATCHes `/api/decks/:id`
  from that tab's page; refused, the server's title comes back. State arriving while typing waits.
- Tab bar, top right: the deck in front's „Präsentieren“, „Referentenansicht“, „Exportieren“ and ✕
  „Präsentation/Vorlage schließen“ (the deck pill drops them when `sliderDesktop.deckBar`
  exists; ✕ navigates in the page as the pill's did, so the tab closes and home follows). The page reports its offer
  (`DesktopBar.tsx` → `tabs:deckBar`, `null` while presenting); a click
  runs in the page as `slider:desktop-bar` via `executeJavaScript(…, true)` – an IPC message
  carries no user gesture, and full screen and the presenter's window need one. A tab's HTML full
  screen (`enter-html-full-screen`) gives its view the whole window and hides the bar – a
  `WebContentsView` keeps its bounds otherwise.
- Theme: Slider opens in the app's last choice (`userData/theme.json`, read off `slider.theme`),
  else the system's (`nativeTheme`); splash and tab bar get it as `?theme=`. The start screen plays
  the web app's logo animations: `scripts/logo-css.mjs` (run by the stage) copies them, the easing
  curves and logo colours out of `apps/web/src/styles/index.css` into `generated/` – rename its
  markers there and the script fails loudly.
- e2e of the shell: Playwright `_electron.launch` with `OFFICE_USER_DATA=<folder>` keeps tests out
  of the real `~/Library/Application Support/Slider`. Its key presses go
  through CDP, not the macOS menu – check ⌘C/⌘V/⌘Z by hand.
- Start screen of the apps without a local server (Cloud, Writer, Sender, Reader `start.html`,
  the iPad's `StartView`, Android's `startView`) – one look, the web login's (2026-11-28): dot
  grid, mark + name, one line, „Anmelden“ (44 px, radius 12, glow) at the server shown small under
  it (host only when https) – the one signed in to last (desktop: `server.txt` in userData, kept
  after signing out; iPad: UserDefaults `server`; Android: prefs `server`), else the default
  (desktop `<APP>_SERVER` env, iPad build setting `OFFICE_SERVER` → Info.plist `OfficeServer`,
  Android `-PofficeServer=` / `OFFICE_SERVER` → `BuildConfig.SERVER`). „Server ändern“ opens the
  field („Adresse des Eigen-Office-Servers“, prefilled), „Abbrechen“ (Esc, Android back) closes it
  and drops what was typed; an error keeps it open. The four `start.html`/`start.js` are copies –
  change all four (`diff` them: only title, mark size, name, line, bridge name differ). Look at it
  without Electron: Playwright on the `file://` page with `window.cloud` (etc.) stubbed by
  `addInitScript` (`onState`, `ready`, `signIn`). Slider itself has no such screen: /konto's
  „Server ändern“.

## Tablet app (`mobile/ios`)

- The iPad app „Eigen Office“ (`eigen.office`): a SwiftUI shell around one `WKWebView` on the
  server's own pages, as the thin desktop apps (Cloud, Sender) – no bundled web app, no offline.
  `cd mobile/ios && xcodegen generate` makes `Office.xcodeproj` (not in git; `brew install
xcodegen`); no CocoaPods, no packages. On a device: open the project, pick a Team under Signing,
  run – a free Apple ID's build lasts 7 days.
- Signing in as the desktop apps (`Session.swift`): `/desktop-anmelden?app=tablet` in
  `ASWebAuthenticationSession` (Safari's sign-ins, never the web view – Google refuses those), the
  code back through `slider-tablet://auth` (`DESKTOP_SCHEMES.tablet`), traded with the PKCE
  verifier for a token at `/api/auth/desktop/token`, set as the session cookie
  (`__Host-slider_session` on https, `slider_session` on http, httpOnly, Lax) before the first
  load; token in the keychain (this device only). The pages going to `/login` (their „Abmelden“,
  a session over) sign the app out too – `/api/auth/desktop/logout`, cookie gone, start screen.
- The status bar (2026-11-28): the web view stays under it, its room behind it in the page's
  colour (`WKWebView.themeColor`, the web app's `theme-color` = its canvas, set before the first
  paint by `theme-init.js`); the window's `overrideUserInterfaceStyle` follows that colour (bar
  text light on a dark page), the web view's is pinned to the scene's so `prefers-color-scheme`
  (the page's „System“) stays the system's; signing out resets it. Pages are not drawn under the
  bars (no `viewport-fit=cover`): an older server could not pad itself. Tried with a stand-in
  server (health, token, a page with `theme-color`; `/login` signs out) on the probes.
- `OfficeWebView.swift`: other sites, `mailto:`, `tel:` go to Safari/their app; own `window.open`
  loads in the view; camera and microphone only for the server's origin; downloads go to the
  share sheet; `window.sliderInk` is a user script in the page world answering through
  `WKScriptMessageHandlerWithReply`, main frame of the own origin only.
- Pencil (`OfficeWebView.swift`, web side `lib/pen.ts`, `PenCatcher.tsx`): the double tap as the
  iPad is set (Settings › Apple Pencil) goes to the page as `sliderpenciltap` – „Radierer“ to the
  eraser and back to the tool before, „Letztes Werkzeug“ to the tool before, the rest (palette,
  off) nothing; iOS 17.5's `didReceiveTap`, the older `pencilInteractionDidTap` only below it (both
  would toggle twice). A page the Pencil draws on (`PenCatcher`, editable or to be) says so through
  `sliderInk.pencilDraws(true)` – not while a field has the focus, Scribble writes there – and the
  app's `UIScribbleInteraction` refuses Scribble meanwhile; a new page starts at false. Whether a
  `UIScribbleInteraction` on the `WKWebView` governs WebKit's content view is unproven (no Pencil
  in the simulator) – the page's `preventDefault` on stylus touches stays what keeps Scribble out.
  Proven in the simulator: the tap reaches the page (`OFFICE_PENCIL_PROBE`), a page in
  Bearbeiten says `pencilDraws` true on its own, false while its field has the focus
  (`OFFICE_PENCIL_DRAWS`). On a device still to see: one double tap
  switches once, Scribble stays out of drawings, Scribble writes in a field tapped into.
- Icon: Cloud's Icon Composer document (`brand/logo/icon/Cloud.icon`, the web app's own icon in
  `index.html`), taken from there by `project.yml` – no copy; Xcode writes the PNGs older iPadOS
  needs.
- Handwriting (`InkReading.swift`): each line drawn as a picture (black on white, 160 px tall,
  round caps), Apple's Vision (`VNRecognizeTextRequest`, accurate, `de` → `de-DE`), pieces in
  reading order (rows top down, each left to right) – offline, built into iPadOS, nothing sent
  anywhere. Chosen over ML Kit: its iOS pod has no arm64-simulator slice (cannot run in the simulator on Apple silicon), downloads its
  model from Google and sends Google usage data (device, app id, languages, events; no opt-out
  documented). Behind `HandwritingReader`, so another reader can take its place. Tried with
  Hershey script strokes through the real path (renderer → Vision → bridge → JS): some lines read
  right, others come back with words wrong („Termin morgen frueh“ → „Jerm in morg en fruch“) –
  Vision reads pictures, not strokes; real Pencil writing is only tried on an iPad, and if it reads
  as poorly, ML Kit (strokes) is the reader to try.
- Trying it in the simulator (`Probe.swift`, DEBUG only, `SIMCTL_CHILD_…` env on `simctl
launch`; build with `CODE_SIGN_IDENTITY=-` – unsigned, the keychain keeps nothing):
  `OFFICE_SIGN_IN_TO=<server>` starts signing in, `OFFICE_NO_BROWSER` prints
  `OFFICE_SIGN_IN <url>` instead of the sheet – post its `challenge` to `/api/auth/desktop/code`
  (a dev-login scratch server answers without a cookie) and write
  `slider-tablet://auth?code=…&state=…` to `OFFICE_CALLBACK_FILE` (the simulator asks before
  opening a scheme, no test can tap); `OFFICE_INK_PROBE=<lines.json>` asks `window.sliderInk` once
  the page loads (`OFFICE_INK […]`); `OFFICE_SIGN_OUT_PROBE` then goes to `/login`; `OFFICE_COOKIE_PROBE` prints the cookie an
  https server would get; `OFFICE_PENCIL_PROBE` double-taps once the page loads; `OFFICE_OPEN=<path>`
  goes on from the start page to a page (create one with curl at
  `/api/workspaces/:id/cloud/files?name=X.md`, open `/w/:id/dateien/seite/:node?neu`),
  `OFFICE_FOCUS_PROBE` focuses its first field and leaves it, `OFFICE_CHANGE_SERVER` opens the
  start screen's „Server ändern“. Note a dev-login
  server signs in every request from this machine – `OFFICE_COOKIES` shows the cookie
  was set, the page alone proves nothing.
- Needs the server's web app from after 0.1.0 (`app=tablet`, `window.sliderInk` reading, the
  Pencil's double tap) – the hosted instance only once released. „Weiteres Konto hinzufügen“ (`/login?add=1`) stays in the web
  view (no sign-out), where Google's login refuses it. Never run in the simulator: the real
  Safari sheet (`browse()`) – the first thing to try on a device.

## Android app (`mobile/android`)

- The iPad app's twin for Android tablets: one Activity (`MainActivity.kt`) with a WebView of the
  server's pages (`OfficeWebView.kt`), no Compose, no AppCompat. AGP 9.5 (its built-in Kotlin, no
  kotlin plugin), Gradle 9.9 wrapper in the repo, compileSdk/targetSdk 37, minSdk 30 (the insets code needs 30; `./gradlew :app:lintDebug` catches such – `assembleRelease` does not), id
  `eigen.office`. Build with Android Studio's JDK:
  `JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ./gradlew assembleDebug`
  (`local.properties` with `sdk.dir` is not in git). `assembleRelease` signs only with
  `ANDROID_KEYSTORE` (+ `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`)
  set, else unsigned; `APP_VERSION` sets versionName and versionCode (1.2.3 → 10203, 0.0.0 on a
  machine). release.yml's „Android app“ puts `Eigen-Office-Android.apk` on each release, signed
  with the repository's secrets (`ANDROID_KEYSTORE_BASE64` etc., key made 2026-11-27, kept by the
  owner) – without them it puts nothing there. Another key cannot update an installed app.
- System bars (2026-11-28): edge-to-edge, their room in the page's colour – the document-start
  script posts `theme-color` (and its changes) as `{themeColor}`, `MainActivity.paint` sets the
  root's background and light/dark bar icons; the start screen's grid reaches under them. Contrast
  scrims off (`is…BarContrastEnforced = false`).
- The iPad app is in no release (2026-11-27): iPadOS installs no `.ipa` from a download – only
  TestFlight, the App Store, ad hoc with registered devices, or Xcode; each needs the Apple
  developer account set up first.
- Signing in (`Session.kt`) as the iPad app: a Custom Tab on `/desktop-anmelden?app=tablet`,
  `slider-tablet://auth` back into the `singleTask` activity (verifier and state on disk – Android
  may end the app meanwhile), the token from `/api/auth/desktop/token` as the session cookie
  (`slider_session` on http, `__Host-slider_session` on https) through `CookieManager`, kept
  AES-GCM encrypted with an Android Keystore key, `allowBackup=false`. `/login` (not `?add=1`) in
  the web view signs the app out (logout called, both cookies expired). Cleartext http only to
  localhost/127.0.0.1 (`res/xml/network.xml`).
- Handwriting (`InkReading.kt`): ML Kit Digital Ink (`digital-ink-recognition` 19.0) reads the
  strokes themselves – the owner's yes, 2026-11-27, knowing it downloads its model from Google
  (once per language; `de` → `de-DE`, prefetched when the pages open) and sends Google
  usage data. Strokes get made-up times (10 ms a point, 100 ms between strokes), a writing area of
  1000 × 1.5 line heights; one recognizer per language, lines read in parallel. Offline before
  the model is there: the promise rejects with a German message, the drawing stays unread. Hershey
  script strokes (as for Vision): „Milch und Eier“, „Termin morgen fruch“, „Anruf bei Ama“ –
  better than Vision on the same lines.
- Bridge: `WebViewCompat.addWebMessageListener` (`sliderInkNative`, own origin, main frame only) and
  `addDocumentStartJavaScript` put a frozen `window.sliderInk.recognize` on the page; answers find
  their promise by id. Downloads: own `http(s)` through `DownloadManager` with the cookie, the name
  read from `Content-Disposition` (`filename*` first – `URLUtil.guessFileName` misses it and says
  `content.bin`); `blob:` links (`a[download]`, also `a.click()` on a detached link) are read in
  the page and saved to Downloads through MediaStore under the link's `download` name. Camera,
  microphone and file picker asked only for the own origin. Other sites open in the browser.
- Not done: Pencil-like double tap (`sliderpenciltap`) and `pencilDraws` – Android has no such
  gesture API. Pen strokes come as `pointerType === 'pen'`, but Chrome on Android gives the touch no
  `touchType`: PenCatcher keeps any touch while a pen is down from the page (`penDown`), else the
  WebView scrolled and sent `pointercancel` ~10 px into a stroke begun outside a drawing (seen
  then: the new drawing took no further strokes until a reload – not chased, gone with the fix).
  Tried with `adb shell input stylus swipe x1 y1 x2 y2 ms` and the WebView's DevTools (`adb forward
tcp:29222 localabstract:webview_devtools_remote_<pid>`, Playwright `connectOverCDP`); a real
  stylus (palm, pressure) not. Chrome 145 on Android has no Handwriting Recognition API, so without the app Android
  reads nothing.
- Trying it on the emulator (arm64 image with Google Play services – ML Kit needs them; `Probe.kt`,
  DEBUG only, intent extras of `adb shell am start -n eigen.office/.MainActivity --es …`,
  answers in `adb logcat -s OFFICE`): `signInTo <server>`, `noBrowser 1` (prints `OFFICE_SIGN_IN
<url>`; post its `challenge` to `/api/auth/desktop/code` on a dev-login scratch server, then
  `adb shell am start -a android.intent.action.VIEW -d 'slider-tablet://auth?code=…&state=…'`),
  `open <path>`, `inkProbe <file>` / `js <file>` (a file in the app's `files/`: `adb shell "cat
/data/local/tmp/x | run-as eigen.office sh -c 'cat > files/x'"`; `js` runs 4 s after each
  start page load – guard it to run once), `signOutProbe 1`, `changeServer 1` (start screen's
  „Server ändern“ open). An emulator with a release build installed (or its data kept) refuses the
  debug APK (signature, version code): `adb shell pm uninstall eigen.office` first. A scratch web server on the Mac is
  `http://localhost:<port>` in the emulator after `adb reverse tcp:<port> tcp:<port>`. Each page
  logs `OFFICE_PAGE` and `OFFICE_COOKIES` (names only). Chrome's first-run screen comes up before
  the first Custom Tab („Stay signed out“). Tablet size: `adb shell wm size 1600x2560` and
  `wm density 320` (reset after).
- Tried on the emulator: real Custom Tab sign-in, staying signed in after a restart, sign-out,
  `window.sliderInk` through the page, both download kinds, the adaptive icon (Cloud.icon's layers;
  the themed/monochrome one not looked at), a page in Bearbeiten at tablet size, drawing with an
  emulated stylus (anywhere and in a drawing). Not tried: a real tablet and stylus,
  camera/microphone in a call, the file picker, an https server.
