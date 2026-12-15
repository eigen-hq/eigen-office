# Do not break

The user judges Slider by these; each one regressed before. Touching the area → run its check and
say so in your report. Fixing a regression → add the case to an existing test (or the parity
fixtures). Made something new perfect the user cares about → add a line here.

Parity script (from `apps/web`): `bun --tsconfig-override=tsconfig.app.json scripts/live-parity.ts`
– below `live-parity`.

## Editor drawing

- **Bearbeiten looks exactly like Prüfen** (also 3D „Ebenen“) – one renderer (`packages/render`)
  draws every slide from the model: in the browser for Bearbeiten, Prüfen and the show, in the
  server's Chrome for slide pictures, PDFs and the AI's view; what neither draws is a stand-in
  (`plainParts`), and an edit never makes a new one (`refuseNewStandIns`); edit mode only adds
  handles. Where: `packages/render`, `packages/odp/src/live*.ts`,
  `apps/web/src/features/viewer/editing/`. Check: `bun run e2e` (`18-flicker` „two editors“:
  Bearbeiten = Prüfen ≤ 0.05 %); `live-parity --sample` (≤ 1.5 % per slide) and `--sample
  --compose` (≤ 2 % per element, incl. every upright text) against Impress (a local LibreOffice);
  `census` (elements not drawn by the browser).
- **Text keeps its font and size** in Impress and the editor – blank decks/templates name
  Inter via a common „standard“ style with font _and_ padding; automatic parent styles folded in;
  content font names need a content.xml declaration; placeholders have 0 padding. Where:
  `packages/odp/src/blank.ts`, `styles.ts` (`StyleIndex.shapeLayers`, `standardUnder`), `live.ts`
  (`inheritAutomaticParents`). Check: live-parity on a new blank deck and `--sample`; odp tests.
- **A list takes the bullet or numbering picked** – eight bullets, five ways to count, in a menu on
  right click on the list buttons (`ContextMenu`; Esc closes it alone, typing goes on after),
  per line while typing; the shapes are drawn in Inter (most
  text fonts lack them), the list's level otherwise as it was; ⌘Z brings the old one back; a
  bullet the editor only made up (list button, ⇥) is `assumed` and never asked for, so a
  template's own bullets stay. Where: `textListSchema` (`char`, `number`), `listOf`,
  `listBulletFont`, `withList`, `live-write.ts` `signedListStyle`. Check: odp `live.test.ts`,
  web `model.test.ts`; live-parity on a deck with each bullet picked (0.75 %).
- **The server's Chrome reaches nothing outside** – it draws only from the model, the network
  blocked but for our own pictures and fonts. Where: `apps/api/src/render/`. Check: api
  `render-request-security.test.ts` (request log).
- **Gradients are smooth**, not banded – the browser and the server Chrome draw them as gradients;
  a PDF's pages (an Impress PDF bands them) are smoothed when drawn. Where: `packages/render`
  (`gradient.ts`), `apps/api/src/import/deband.ts` via `smoothGradients` in `pdf-render.ts`.
  Check: dark gradient slide has no bands; WebP stays q90.
- **Slide pictures are fast** – a changed slide ≤ 0.15 s to its picture (1280 first, the 3840
  after: `renderSlideStaged`), a 30-slide PDF ≤ 5 s, from a pool of running Chrome pages. Where:
  `apps/api/src/render/`, `services/eigen-slides.ts`. Check: never start a Chrome per job; the P2
  numbers in `plan-gates.md`.
- **Instant fill/stroke/move/delete** (Bearbeiten and Prüfen alike) – a `paint` element changes in
  the same frame from the model; a stand-in keeps its last picture (moved/stretched/turned) until the new one
  is decoded; Bearbeiten acts on a slide only once composed (`useComposed`). Where:
  `SlideCompositor`, `ElementView`, `RasterItem`, `compose/composed.ts`, `EditLayer`. Check:
  `bun run e2e`; no flash/halo on a fill change.
- **No flicker after an edit** (Bearbeiten and Prüfen alike) – never swap an `<img src>` (`SwapImage` layers new under old, drops
  old once decoded); an element's new picture shows only once decoded (`useSettledLayer`); what is
  drawn over a slide until its picture goes in the frame that picture shows (`whenPictureShown`).
  Where: `stage/SwapImage.tsx`, `shown-pictures.ts`, `SlideCompositor`. Check: `bun run e2e`
  (screencast: no frame jumps back or goes blank).
- **Slide background changes draw live** (Bearbeiten and Prüfen alike) – the browser draws the slide's own background
  (`SlideGround`, from the panel draft) or the master's (`SlideLayers.masterGround`, once per
  master) beneath the master's parts (`masterLayers`) and the elements; no picture waited for.
  Where: `SlideCompositor`, `SlideGround`, `background-previews.ts`, `plainParts`.
  Check: `bun run e2e`; Hintergrund → Verlauf, drag an end: 60 fps, no jump.
- **A picture fills alike everywhere** – picture element, shape picture fill and slide background
  offer the same „Rahmen füllen: Füllen | Strecken“ + „Ausschnitt“ (`PictureFitChoice`), part
  chosen on the slide (`CropOnSlide`), baked as `coverCrop`; a shape's change shows at once over
  its real area (presets, turned, mirrored, tilted) under its text (`FillOverlay`, `fillArea`);
  double click on a picture-filled shape without text starts „Ausschnitt“. Where:
  `ImageFitControls.tsx`, `PictureFitLayer.tsx`, `picture-fit.ts`, `fills/`, `shared/shape-path.ts`,
  `SlideBackgroundPanel`. Check: `bun run e2e` (20, 21); `live-parity --sample --compose`;
  `bake-fills.test`, `FillControls.test`.
- **Hintergrund-Unschärfe (Milchglas) is live and in the file** – live by `backdrop-filter`;
  printed and in the file the picture the server Chrome draws of the slide under it, baked into
  the element's fill in the same step that made it stale (move, resize, turn, something under it,
  layers, strength; also group parts); undo takes both back; not over a stand-in (then the step
  still goes in, retried next step).
  Where: `OdpDocument.backdropWork`/`bakeBackdrop`, `services/edits/backdrops.ts`, `EffectControls`.
  Check: odp fills + api edits tests; identical in Prüfen.
- **Lines and arrows are first-class shapes** – „Linie“/„Pfeil“ in „Form“; a `draw:line` whose ends
  are its box corners, direction by `flip` (`lineEnds`), heads Impress's „Arrow“ marker 3× line
  width; browser-drawn (`LineView`); end handles (snap, ⇧ 45°); no fill/effects in its panel.
  Where: `packages/odp/src/lines.ts`, `LineFrame.tsx`, `ElementView`, `turnedLine`. Check: odp
  `live.test.ts`, `undo-ops.test.ts`, `live-parity --sample --compose` (lines slide),
  `bun run e2e` (6b).

- **The room around a slide zoomed out is worked in** (Figma's canvas round a frame) – what lies
  off the slide is drawn whole and sharp there, in Bearbeiten by the compositor (`open`: only the
  ground is cut, the corners covered), in Prüfen as the server's pictures (`OffSlideLayer`);
  picked, moved, a frame drawn, a picture dropped, a click on the free room lets go; comments too
  (pin, area, sticker, drawing – `aroundPointSchema` / `aroundRectSchema`, bounds as an element's
  box). The layers stay as large as the slide, only where they are hit reaches out (`slide-room`,
  `--room-*` from `SlideFrame`); a pointer is read on the slide or in that room (`toSlidePoint`,
  `slideRoom`). At 100 % there is no room: nothing new goes off the slide, a mark wholly beside
  it shows only while looked at. Where: `SlideFrame`, `SlideCompositor`, `lib/geometry.ts`,
  `useInsertFrame`, `AnnotationLayer`. Check: zoom out (⌃ + wheel), drag an element off the slide
  and back, draw a frame and click a comment beside it; `rect-edit.test`, api `comments.test`;
  `bun run e2e`.

## Editing behaviour

- **Undo is instant and works offline** – ⌘Z/⇧⌘Z invert one's own edits in the browser
  (`inverseOf`), sent like any edit, queued offline; others' later changes stay (toast); only steps
  with no browser inverse (slide deleted, picture swapped, tilt) go to the server, online. Where:
  `hooks/useOwnUndo.ts`, `undo-ops.ts`, `edit-outbox.ts` (merges only into the last edit). Check:
  `undo-ops.test.ts`; `bun run e2e` (4, 19); `bun run e2e:bundle`.
- **Someone else's edits draw in the same frame** – each step reaches others with its operations
  (`slides` event `step`), applied at once under one's own pending edits (`rebased`, nothing jumps
  back), dropped once the edit state has it; others' drags/picks via presence. Where: `commit.ts` →
  `LiveHub.slidesChanged`, `live-store.ts` `onLiveStep`, `remote-steps.ts`, `compose/peers.ts`.
  Check: `remote-steps.test.ts`, `pending-slides.test.ts`, api `edits.test.ts`, `bun run e2e`
  „two editors see each other at once“ (p50 < 100 ms).
- **Concurrent edits of one element both survive** – server applies each edit by element id, last
  change per _property_ wins; co-typed text via Yjs. Where: `services/edits/steps.ts` `applyEdit`,
  `@slider/shared/live-text`. Check: api `edits.test.ts`, `shared-text.test.ts`, `bun run e2e`
  two editors d, e, g.
- **Elements copy, cut, paste, duplicate** – ⌘C/⌘X/⌘V/⌘D, also while typing with nothing marked;
  a cut element is pasted from the file before its delete step; the copy is picked at once; group
  copies get final part ids in the browser (`partIds`). Where: `EditingProvider`, `copyElement` +
  `loadSources`, `OdpDocument.elementSource`, `newPartIds`. Check: odp + api edits tests,
  `model.test.ts`; ⌘X ⌘V puts it back in place.
- **⌘V from outside puts anything in** (Figma) – text from another app or a web page becomes a
  text box in the slide's body style, as wide as its lines (measured in the editor's face, ≤ 80 %),
  centred, picked; pictures become picture elements, any format the browser reads (HEIC, TIFF,
  SVG … drawn into a PNG); text beside an office app's own picture of it (HTML without `<img>`)
  is text; typing in a text box or a field, the text goes there. Where: `paste.ts`
  (`pastedOf`, `pastedTextBox`), `insert-image.ts` (`shownImage`, `readClipboard`),
  `EditingProvider` `onPaste`/`insertText`. Check: `model.test.ts`; in the editor paste text from
  another app → one box, no wrap of its lines.
- **A locked element is out of the pointer's way** – not picked/moved (also 3D, frame-select, ⌘A);
  a frame drawn on it makes a new box; double click or its lock in Ebenen (⇧L) unlocks; stored as
  `style:protect`. Where: `EditLayer`, `useInsertFrame`, `LayerStage`, `LayersPanel`,
  `readLocked`/`writeLock`. Check: odp + api edits tests.
- **Elements picked together resize and turn as one** (Figma) – one frame, corner scales each in
  the box, turn handle turns round the box centre; live from `ElementPreview.group.frames`, one
  `setBox` step, one ⌘Z. Where: `GroupSelection`, `lib/group-layout.ts`. Check:
  `group-layout.test.ts`.
- **Group / ungroup** – ⌘G/⇧⌘G; a `draw:g`, ids kept, at the topmost's place; drawn from its parts
  (no gap); ⌘Z of group in browser, of ungroup on server. Where: `groupElements`/`ungroupElements`,
  `EditingProvider` `groupPicked`, `SlideCompositor` `partsOf`, `undo-ops.ts`. Check: odp
  `document.test.ts`, api `edits.test.ts`, `undo-ops.test.ts`.
- **A double click enters a group** (Figma) – the part is edited by its id like any element (op on
  a part = change of its top group, `applyInGroup`); Esc picks the group; ⌘Z of a deleted part
  restores it in the group; empty group goes; Ebenen lists parts indented. Where:
  `OdpDocument.locate`, `EditingProvider` `entered`/`enterGroup`/`topOf`, `EditLayer`,
  `remote-steps.ts`, `LayersPanel` `PartRows`. Check: odp `document.test.ts`, api `edits.test.ts`,
  `undo-ops.test.ts`, `remote-steps.test.ts`, `live-parity --sample --compose`.
- **⇧ + drag adds inside other boxes** – no mode of its own: in Bearbeiten, ⇧ pressed on an
  element's body (not handles: ⇧ resizes in proportion / tilts there; not text being typed in)
  draws a new frame as on the free slide (crosshair while ⇧ is held); ⇧-click without a drag still
  picks it together with those picked; square only with ⇧ pressed again. Where: `useInsertFrame`
  `onPointerDownCapture`, `EditLayer`. Check: in the editor, ⇧-drag inside a text box → chooser;
  ⇧-click two boxes → both picked; ⇧ on a corner → proportional resize.

## AI

- **A box drawn while speaking to the AI goes to the AI** – in any mode, a small AI-look field
  beside the box takes the live words (cut from the voice session at open/close); ↵ sends a comment
  and asks the AI, Esc drops it; anything taking its place sends it first, never nudged; drawn
  again on a running request of one's own → adds to that thread („Ergänzt den laufenden
  Auftrag“). Where: `AiBoxComposer`, `useSendAiBox`, `usePlaceAiBox`, `voice/lib/ai-additions.ts`,
  `draft-reducer`. Check: `viewer-state.test.ts`.
- **A request about an open thread's subject goes on in that thread** – same element(s) or box IoU
  ≥ 0.6 on the same slide (`threadForRequest`) → reply there, a running run stopped and re-asked;
  own session thread → addition; threads people resolved / whole slide / typed comments unchanged.
  The AI's applied change resolves its thread itself (`resolvedBy` `ai`, sparkles instead of the
  check, listed under „Erledigt“); such a thread still takes requests, and opens again when the
  AI asks back (filter „KI“) or its change is taken back – unless another applied change of the
  AI in it stands; applied again, done again. Where: `ai-proposals.ts` `resolveThread`/`reopenThread`,
  `shared/shapes.ts`, `voice/session.ts` `joinOpenThread`/`stopRunsIn`, `useSendAiBox`. Check:
  `voice.test.ts`, `viewer-state.test.ts`.
- **The AI makes new elements as a person does** – shapes, text, lines, copies, pictures, icons,
  new slide content via `change_elements` / quick edits → `quickPlan` → the editor's
  `addElement`/`copyElement`/`addImage` (ids `sl…`, browser-drawn, typable); an empty list
  placeholder filled shows bullets; a picture or gradient as a shape's fill via `setShapeStyle`
  fills (a picture cut to the shape: `composite`); icons carry their `symbol` (searched and drawn
  from the editor's sets, `@slider/shared/icons`, `services/icons.ts`, Dockerfile copies the sets);
  XML only for tables and charts. Where: `voice/quick-edits.ts`, `ai-proposals.ts`,
  `quick-requests.ts`, `voice/router.ts`. Check: api `ai-proposals.test.ts`, `voice.test.ts`.
- **Entrances play by themselves and survive Impress** – `setEntrance` writes Impress's
  presets (`ooo-entrance-*`) into the page's main sequence, the first group `smil:begin="next"`,
  each after the one before or with it (no clicks; foreign effects kept); copied with the slide,
  gone with the element. The show plays them after the transition on the composed slide itself
  (`SlideCompositor` `entrance`: each element in its own wrapper, never a picture;
  a slide not composed shows them at once), the morph – from the composed slides' pieces,
  `MorphStage` – leaving new entrance elements to them. Where: `odp/src/entrance.ts`,
  `compose/SlideCompositor.tsx`, `lib/entrances.ts`, `editing/EntranceControls.tsx`. Check: odp
  `document.test.ts`, web `morph.test.ts`.
- **A sticker is a comment, also for the AI** – sent alone its text is the body (counted, listed,
  but no card under the slide until it has a comment of its own, a reply or the AI's answer –
  `isBareSticker`, `useCommentThreads`);
  ⌘↵ sends and asks the AI; „An die KI geben“ in its menu; AI reads its text + box (`markText`);
  the AI stickers only what people must notice. Where: `stage/lib/text-box.ts`, `TextBox.tsx`,
  `useMarkMenu`, `services/comments.ts`, `ai-proposals.ts`. Check: api `ai-proposals.test.ts`,
  `comments.test.ts`.

## Deck creation

- **What a deck is built from lies in Cloud** – the files given for a new deck are Cloud files
  (`creation.files`, `POST /decks/:id/creation/files`), read by the AI with `read_file`; nothing
  of them goes into the ODP. Material (a deck's or document's own files, notes and links, its
  chat and questions) is gone since 2026-11-30 – don't bring a per-deck store back. Check: api
  `deck-creation.test.ts`, `mcp.test.ts` (no material tools), e2e `02-upload` (no „Material“).
- **A new deck is built from the prompt on Folie 1** – „Neue Präsentation“ opens on Folie 1, the
  prompt; while the deck is its blank start Folie 1 is the prompt (description kept per deck, takes live speech
  with a strict `claim`; „Automatisch“ + 7 kinds; Stil = templates; 5–30 pages; files from Cloud as its input); „Erstellen“
  closes at once, outline shows, each slide its own AI step, Abbrechen keeps what is built; „Leer
  anfangen“ closes for good. No popup: the slide being written lies on the track in the AI's light
  (`SlideInTheMaking`), outline, step and Abbrechen at the top of the AI's panel (`DeckAiWork`).
  Where: `services/deck-creation/`, `CreatePrompt`, `creation-draft.ts`, `useHeardWords`,
  `CreationProgress`, `ai-at-work.ts`, `Timeline`. Check: api `deck-creation.test.ts`,
  `creation-draft.test.ts`.
- **A deck opens at once** – a blank „Neue Präsentation“ is ready in its own request (the blank
  slide drawn once at start-up, `BlankDecks`); an upload opens on its SVG previews – a file Cloud
  already drew (≤ 8 slides) on those pictures (`openingPages`; Cloud draws presentation files as
  their deck is – the server Chrome's pictures with the workspace's fonts – so the swap keeps the
  fonts) – and the server Chrome's pictures follow as a `fresh` re-render (viewer reloads on `renderedAt`); no import
  animation, an upload is a small toast (`UploadToast`). Where: `import/ready-blank.ts`,
  `import-deck.ts` (`later`), `DeckPage`. Check: api `odp.test.ts`, `import.test.ts`; e2e `02-upload`.

## KI-Apps (MCP)

- **AI apps act only with their bearer token, never the cookie** – `/api/mcp` reads no session;
  OAuth (PKCE, rotating refresh) or a token from „KI-Apps“ on /konto, each held to its workspace if
  chosen, „Entfernen“ ends it at once; the OAuth routes stay public, everything else needs a
  session. Where: `routes/app-connections.ts`, `services/app-connections.ts`, `services/mcp.ts`,
  `app.ts` (CORS, `sameOriginWrites`), `http/desktop-guard.ts`. Check: api `mcp.test.ts`,
  `auth.test.ts`.

## Comments

- **Comment marks stay visible and clickable over the editor**; hover boxes from one source, one
  look. Where: `useSlideBoxes`, `ShapeOutline`, `markTint`, `EditLayer`. Check: hover/click a mark
  in Bearbeiten and Prüfen – identical.
- **Comments work offline** – every comment action shown at once (pending dimmed), queued in the
  browser (`browserQueue` store `comments`), sent per deck in order, also after reload; a new
  comment carries its own id (`newCommentId`, server dedupes retries); a refusal toasts once and
  drops dependents. Where: `lib/api/comment-outbox.ts`, `comment-cache.ts`, `lib/api/comments.ts`,
  api `retriedComment`. Check: `comment-outbox.test.ts`, api `comments.test.ts`,
  `bun run e2e:bundle` 12-offline.

## App shell

- **No jerk switching Präsentationen ⇄ Bibliothek in Safari** – view switch scrolls to top. Where:
  `features/workspaces/components/WorkspaceViews.tsx`. Check: real Safari, not Playwright WebKit.
- **A template is saved the moment it exists** – no draft or save button; failed saves retried
  server-side. Check: create, reload, it is in Bibliothek → Vorlagen.
- **Closing returns to where you came from** – Vorlage → Bibliothek → Vorlagen
  (`routes.workspaceMaterial(id, 'vorlagen')`), Präsentation → Präsentationen.
- **Unsplash guideline compliance** – hotlinks, `download_location` once, visible credit. See
  agent-notes §Unsplash.

- **Completed presentation runs survive a browser change** – slide times and optional recording
  kept server-side, newest five per deck; leaving before the end or closing the tab stores no run.
  Where: `routes/show-runs.ts`, `presentation/lib/show-runs.ts`. Check: api
  `deck-creation.test.ts` (uploads, ranges, retention, retry); e2e `04-keyboard.spec.ts`.

## Cloud (the workspace's files)

- **What goes up comes down byte for byte, and nothing is overwritten** – a second upload of a
  name is the file's next version, earlier ones stay to look at and bring back; deleting keeps
  30 days. Where: `services/cloud/files.ts`, `nodes.ts`, `sweep.ts`. Check: api `cloud.test.ts`.
- **One's own files are one's own** – not even workspace admins see them (members and admins
  have them; who only looks or comments has none and may only look, whatever a share says).
  Sharing by hand is off unless `CLOUD_SHARING=true`; a share (a presentation's chosen people) opens the
  shared file or folder and what is in it, never what lies above or beside it; links for people outside are off
  unless the instance sets `CLOUD_PUBLIC_LINKS=true` (then: only its file or folder, read only,
  until it expires or is removed; turned off again, old links open nothing). Where: `services/cloud/context.ts`,
  `shares.ts`. Check: api `cloud.test.ts` (rights, link).
- **Uploaded files run nothing in Slider's origin** – only pictures, video, audio and PDFs are
  sent as what they are; text as plain text, the rest as a download, with a sandbox CSP. Where:
  `routes/cloud.ts` `inlineType` / `sendVersion`. Check: api `cloud.test.ts`.
- **The panel beside the page stays until ✕ or Esc** (the user, 2026-11-26) – a to-do, a file's
  details, an event or a call goes along to every other Cloud page (side bar, links, the to-do's
  „Zu den Aufgaben“/„Chat mit …“), set on the way itself so it neither closes nor slides in
  anew; a click beside the files lets go of the pick only. Closes otherwise only when another
  panel takes its place or its thing is deleted. Where: `hooks/useKeptPanel.ts`, `CloudPage`
  (Esc-only unpick), `CloudLayout`. Check: by hand – open a to-do, click through the side bar, the
  panel's node stays (no slide-in), ✕ and Esc close it.

## Pages (Markdown files in Cloud)

- **Tinte bleibt auf ihren Wörtern** (the user, 2026-11-28) – ink drawn over the text
  (```` ```ink 0 ````) stays on the words it was drawn on: the text never moves for it, Enter at
  the start of its block puts the new line above the ink and both move down, ⌫ brings them back,
  and no typing (⌫, Entf, a selection deleted or typed over) deletes ink – only the Radierer, the
  lasso's „Löschen“ or ⌫ on lassoed ink do. Radierer and Lasso never make a stroke; a
  box of its own (```` ```ink 360 ````, older pages) keeps its room and look. Where: `lib/ink-keep.ts`, `components/InkOver.tsx`,
  `components/PenCatcher.tsx`, `RawBlock.tsx`. Check: e2e `16-pages` (the
  ink part: stroke over „Milch und Brot“, Enter/⌫, words joined from above and ⌘Z, cut and
  paste, a join to a full line, a selection typed over, someone's step during a stroke, a lasso
  nudge, lasso + „Löschen“, Radierer beside a drawing, the lasso let go as another tool is
  picked), web `lib/ink.test.ts` (`moveInk`), api `documents.test.ts` (`keepInkWithItsText`).
- **A page opens as it is and writes nothing** (the user, 2026-11-30) – no „Bearbeiten“/„Fertig“:
  the tools top left in the row under the title, „Ansehen“ (V) in hand as a page opens – read
  only, a click into the text changes nothing; „Schreiben“ (T) is the old Bearbeiten (caret,
  typing, format bar, „/“, picking blocks), Esc/⌘↵ go back to „Ansehen“. A page just made
  (`?neu`) and a Startseite not written yet open with „Schreiben“. Who may only read gets
  „Ansehen“, no tools. Opening, clicking, reading, picking „Schreiben“, leaving send nothing –
  only what was typed or drawn is sent (~30 ms after, on Esc/⌘↵, „Ansehen“, blur, leaving). A
  place's Startseite not written yet is made by typing into it, with what was typed, the caret
  staying. The first line ~20 px under the row of tools (the sheet's own room, so a stroke can
  begin above it). Where: `PageEditor.tsx`, `lib/pen.ts`, `lib/collab.ts` (`adopt`),
  `InkReader.tsx` (stale drawings read on the first change, not on opening), `PlaceHome.tsx`.
  Check: e2e `16-pages` (`edits` empty – no `/edits`, no `/page/update` – and `seq` unchanged
  after opening and after „Schreiben“; typing in „Ansehen“ does nothing; the first line's gap;
  the Startseiten typed into; the viewer).
- **Pages are written together, live** (the user, 2026-11-30: real-time collaboration in every
  tool) – while a page is open its truth is one Yjs document on the server, shared by every
  browser that has it: what one types shows at the others' at once, without a reload, with their
  caret and name; the file is written from it (only the changed lines, byte for byte around
  them); the file changed elsewhere meanwhile (the AI, an agent, a version brought back) is
  merged in and what is typed and not written yet stays; a restart goes on with the same
  document. Where: `apps/api/src/services/page-live.ts`, `packages/shared/src/page/`,
  `features/pages/lib/collab.ts`. Check: e2e `16-pages` (two browsers on one page: typing both
  ways, the caret shown at once and gone when the tab closes; someone's step while the pen is
  down), api `documents.test.ts` (`has a page open live`), shared `page.test.ts` (`mergeFile`).

## Writer (text documents)

- **The file stays a real text file, and what Writer does not know stays in it** – an edit is
  written as single operations into the file's XML; unknown content is locked in the editor,
  never dropped. Where: `packages/odt/src/document.ts`, `services/documents.ts`. Check:
  `packages/odt/test/document.test.ts`, api `documents.test.ts`.
- **What is typed is what is saved and what others see** – the editor sends the steps between
  two states of its model; undo is the older state sent the same way. Where:
  `features/writer/lib/model.ts` (`stepsBetween`, `applySteps`), `editor/engine.ts`. Check: web
  `features/writer/lib/model.test.ts`.
- **The layout: pages left one under the other, the sheet in the middle, comments left and
  right of it, tools on the right** – and the sheet never jumps when comments come or go (the
  room beside it is always kept). Where: `features/writer/editor/Editor.tsx`. Check: look at it
  (docs/agent-notes.md, Writer).

## Reader (PDFs)

- **The PDF file is never changed** – what is filled in, typed, ticked and signed lies over it
  (`pdf_marks`) and is baked in only for export and print. Where: `services/pdfs.ts`,
  `services/pdf-bake.ts`. Check: api `pdfs.test.ts`.
- **What is filled in is what is exported and what others see** – one mark per field
  (`field:<name>`), sent through the viewer's outbox (`viewer/marks.ts`), live to everyone on the
  PDF; a field sized „fit to the box“ gets the same size on screen and in the file. Check: api
  `pdfs.test.ts`, e2e `14-reader.spec.ts`.

## Sender (messages)

- **Only who may read a conversation sees its messages, anywhere** – side bar, search hits,
  quotes, reactions, pushes and agents keep to `visibleChannels` / `seen`; an area viewer reads
  but neither writes nor reacts. Where: `services/sender.ts`, `routes/sender.ts`. Check: api
  `sender.test.ts`.
- **Nothing typed is lost** – sending is optimistic, a refused send stays in the list with „Erneut
  senden“ (text, files and quote kept); unread and mentions count only others' messages. Where:
  `lib/api/sender.ts`, `features/sender/components/MessageList.tsx`. Check: api `sender.test.ts`,
  e2e `15-sender.spec.ts`; stop the API, send, start it, „Erneut senden“.
- **A message shows as written** – formatting and links only rendered, never changed in the text;
  words with underscores and web addresses stay whole. Where: `MessageText.tsx`, `LinkedText.tsx`.
  Check: e2e `15-sender.spec.ts`.
- **The field shows a message as it will stand, and keeps its text** – `RichField` (Lexical) reads
  and writes the message's text (`lib/markup.ts`): what it wrote reads back the same (other
  spellings come back in its own: `* a` → `- a`, `*x*` → `_x_`), a „Bearbeiten“ left untouched is
  not saved, what it shows bold/italic/… the message shows the same; a mail's reply stays a
  textarea (plain text goes out). Where: `RichField.tsx`, `lib/rich-markup.ts`, `Composer.tsx`. Check: web
  `markup.test.ts`, e2e `15-sender.spec.ts`.
- **The chat's AI tells nothing private** – ⌘↵ asks the workspace's AI in the conversation; it
  sees that conversation and only files of areas everyone there sees (reading tools only), never
  the asker's own files, mail, memory or other conversations; Enter sends alone. Where:
  `services/chat-ai.ts`, `routes/sender.ts`, `Composer.tsx` `onAsk`. Check: api `sender.test.ts`.

## Calls

- **A call from a conversation opens, never a black page** – `CallProvider` and everything it
  shows (dock, ringing card, tiles, „Hinzufügen“) stand around the router in `App.tsx`: no
  router hook in there (`useSearchParams`, `useLocation`, `useActiveWorkspace`, `useAgentAvatars`
  – agent pictures by `useWorkspaceAgentAvatars`), or the first call unmounts the whole app.
  Check: web-dom `features/calls/CallProvider.test.tsx`; a call between two browsers
  (docs/agent-notes.md, Calls).
- **Through LiveKit only who the hub let in, and out when the hub says so** – tickets only with
  `CallJoined` (room = call id, identity = tab, 10 min), leaving sends the tab out of the room,
  the end deletes it, a stranger in the room is sent out by the signed webhook; without LiveKit
  the mesh stays exactly as it was (8 people). Remote video through `track.attach` (adaptive
  stream). Check: api `calls.test.ts`, web-dom `features/calls/CallProvider.test.tsx`; a call
  between two browsers with and without `LIVEKIT_URL` (docs/agent-notes.md, Calls).
