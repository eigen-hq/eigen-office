# Plan: Eigenes Format statt LibreOffice (Slider und Writer)

Stand 2026-11-30 | Status: **freigegeben** (Entscheidungen unten) – noch nichts davon ist gebaut, `do-not-break.md`
ist unverändert (Vorschläge für neue Wortlaute stehen unten).

## Kurz gesagt

Heute zeichnen zwei Programme dieselbe Folie: LibreOffice auf dem Server (Prüfen, Leiste, Präsentation,
Exporte, KI-Sicht) und der Browser im Editor (Bearbeiten). Jede Eigenheit von LibreOffice muss im
Browser nachgebaut werden – darum tauchen Unterschiede zwischen Bearbeiten und Prüfen immer wieder
auf.

Ziel: **Ein Zeichner, unserer.** Wahrheit ist ein eigenes Modell (JSON), gezeichnet als HTML – im
Editor, in Prüfen, in der Leiste, in der Präsentation, und auf dem Server in einem Chrome ohne Fenster
für Vorschaubilder, PDF und die Sicht der KI. ODF (ODP, ODT) wird zum Import- und Exportformat.
LibreOffice verschwindet aus dem Produkt; bis zum Schluss bleibt es als Rückfall und als Messlatte.
Das gilt für Slider und Writer.

Zwei Korrekturen zu dem, was im Gespräch vorher gesagt wurde:

1. **LibreOffice kann nicht zuerst raus.** Alles, was unser Renderer noch nicht kann, ist heute nur
   sichtbar, weil LibreOffice es zeichnet (Sonderformen, Tabellen, Schatten, gekippte Elemente,
   Bildfüllungen, Felder, Hintergrund-Unschärfe …). Erst muss der Renderer alles können, dann geht
   LibreOffice. Entfernen ist die letzte Phase.
2. **„Ein Renderer = überall pixelgleich“ stimmt nur innerhalb einer Browser-Engine.** In dieser
   Session gemessen: Chrome 158 und Playwrights Chrome 156 zeichnen dieselbe Unterstreichung
   verschieden. Safari und Firefox setzen Text noch etwas anders (nicht gemessen). Darum zeichnet der
   Browser des Nutzers Bearbeiten **und** Prüfen mit demselben Code im selben DOM (dort garantiert
   gleich); der Server-Chrome macht nur Bilder und PDFs, in der aktuellen stabilen Version (Phase 0). Wie nah Safari und
   Firefox kommen, misst Phase 0, bevor gebaut wird.

## Kürzung (2026-11-30)

Entscheidung des Users, weitergegeben von der Session „plan-größe-prüfen“: **Stopp nach P3.**

- Bleibt, in dieser Reihenfolge: P1, P2, P3 mit ihren Gates unverändert; **W1**; aus P7 nur die
  **LibreOffice-Entfernung**.
- **Gestrichen:** P4 (Modell als Wahrheit), P5 (KI/Vorlagen/Master aufs Modell), W2, E3 (`.html` mit
  eingebettetem Modell als Cloud-Datei). **ODP bzw. ODT bleibt die gespeicherte Datei und die
  Wahrheit**; Operationen laufen weiter über `packages/odp` bzw. `odt`.
- **Microsoft-Formate ganz raus** (Nachtrag, Entscheidung des Users, ebenfalls über
  „plan-größe-prüfen“): **Word und Excel sofort** (Aufräumen W, unabhängig wie A); **PPTX** mit
  Aufräumen B am Ende von P2 (wegen der e2e-Fixture `slider-demo.pptx`).
- **Editor ohne LibreOffice** kommt damit nicht erst mit P4, sondern in P2/P3 (siehe dort): gesperrt
  wird heute nur, weil LibreOffice Folienbilder und Ebenen zeichnet; die ODP-Bearbeitung selbst ist
  TypeScript.
- Ein HTML-Export (reveal.js-Stil) aus dem Renderer ist nicht gestrichen, aber auch nicht beauftragt.

## Entscheidungen (getroffen 2026-11-30)

Grundlage: **Es gibt keine Nutzer.** Alles ist Test-Entwicklung – Daten, Verlauf und bestehende Decks
dürfen weg. Keine Umstellung, kein Einfrieren, keine Rücksicht auf alte Stände.

| #   | Frage                                                                                                      | Entschieden                                                                                                                                                                                                                                                                                                                   |
| --- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | **Material** (Büroklammer auf Folie 1, „Material“ im ⋯-Menü und ⌘K, MCP-Material-Werkzeuge, Writer-Boards) | **Raus, ganz.** Eigene kleine Phase („Aufräumen A“), sofort möglich. Die Erstellung bekommt Beschreibung und Dateien direkt als Eingabe des Auftrags statt über Material.                                                                                                                                                     |
| E2  | **Microsoft-Formate** (PPTX, Word, Excel)                                                                  | **Egal, werden entfernt** (bestätigt 2026-11-30 nach der Kürzung, auch PPTX). `packages/pptx`, PPTX-Upload und -Sync, Word-Import, Word/Excel-Vorschau und -Text, SheetJS. Zeitpunkt: Ende Phase 2 („Aufräumen B“) – vorher hängt die e2e-Suite an `slider-demo.pptx` (ohne LibreOffice zeichnet nur `packages/pptx` die Vorschaubilder). Bestehende PPTX-Decks werden gelöscht. |
| E3  | **Datei in Cloud**                                                                                         | **Gestrichen 2026-11-30** – ODP/ODT bleiben die Datei. Ursprünglich: **Eigenständige `.html`-Datei mit eingebettetem Modell** (`cloud_nodes.app = 'slider'` bzw. `'writer'`, wie heute Pages). Öffnet in jedem Browser, Slider liest beim Öffnen nur das eingebettete JSON. ODP/ODT/PDF als Download.                                                                                              |
| E4  | **Gemeinsames Bearbeiten**                                                                                 | **Operationen behalten** (`SlideOperation`, `WriterOperation`, Server vergibt die Reihenfolge), nur auf JSON statt XML angewandt. Yjs überall wäre eine eigene spätere Entscheidung.                                                                                                                                          |
| E5  | **Writer**                                                                                                 | **Nur W1** (W2 gestrichen 2026-11-30). Ursprünglich: **Zwei Stufen.** W1 (früh): LibreOffice raus aus Writer. W2 (nach Slider): Modell als Wahrheit, ODT nur Import/Export.                                                                                                                                                                                                        |
| E6  | **Nicht darstellbar beim Import** (Diagramme, OLE, Fontwork)                                               | **Ersatzbild aus der Datei** (`ObjectReplacements/`, sonst Platzhalter), Original unverändert mitführen und beim ODF-Export zurückschreiben. Nicht bearbeitbar, „an die KI geben“ geht.                                                                                                                                       |
| E7  | **Browser**                                                                                                | **Chrome/Edge sind Referenz.** Safari und Firefox: Ziel gleiche Zeilenumbrüche, gemessen in Phase 0.                                                                                                                                                                                                                          |
| E8  | **Alter Verlauf, bestehende Decks**                                                                        | **Egal.** (Phase 4 gestrichen; gilt weiter für Schemaänderungen.) Beim Wechsel aufs Modell (Phase 4) wird die lokale DB zurückgesetzt bzw. jedes Deck einmal aus seiner neuesten ODP neu importiert; alte Schritte, Vorschläge und `deck_edits` fallen weg.                                                                                                                           |
| E9  | **Kleine Abweichungen** (bestätigt vom User 2026-12-01)                                                    | **Entscheide ich selbst.** Maßstab: Slider funktioniert aus Nutzersicht wie heute mit LibreOffice – gleiche Darstellung in allen Ansichten und Rollen, Auswahl/Boxen/Ebenen-Modus und Kollaboration wie heute, Performance in Chrome mindestens wie heute (Safari darf etwas ruckeln). Nicht sichtbar oder ändert das Erlebnis nicht: durchwinken, Bild und Messwert in den Bericht, weiter. Gilt auch für alles, was schon auf „Offen für den User“ stand. Echte Produktentscheidungen weiter an den User. Arbeitsweise dazu (User, 2026-12-01): ganzer ODF-Renderer nach Best Practice, Codequalität vor Messaufwand, testen nur riskante Logik (Parser, Geometrie, Speichern, Kollaboration, Netz-Sicherheit), bestehende Tests grün, so viel parallel wie möglich. **Vorgeschlagene Ergänzung (wartet auf direkte Bestätigung des Users):** gleich wie LibreOffice bei normalem Inhalt (Text, Formen, Layout, Farben); wo LibreOffice sichtbar schlecht aussieht (3D, alte Effekte, Kanten), darf Slider besser aussehen – dort kein Pixel-für-Pixel-Zwang. |

## Wo wir heute stehen

Gemessen und gelesen (Pfade relativ zum Repo):

- **Speicherung Slider**: Jeder Bearbeitungsschritt speichert eine **komplette ODP-Datei**
  (`deck_edits.file_key`), dazu LibreOffice-Bilder je Folie (`slide_versions.image_key`, 3840 px WebP +
  1280 px). Das Editor-Modell wird bei jedem Lesen aus dem ODP berechnet
  (`packages/odp/src/document.ts` `describe()`, `live.ts`), gecacht nach Blob-Schlüssel.
- **Änderungen**: 29 Operationsarten (`packages/shared/src/editing.ts` `slideOperationSchema`). Der
  Server ist maßgeblich: `applyEdit` → `OdpDocument.applyWhatFits` → `toBytes()` → LibreOffice zeichnet
  die geänderten Folien neu (`services/edits/drawing.ts`). Der Client wendet dieselben Operationen schon
  heute optimistisch auf JSON an (`editing/live/model.ts` `applyToElement`).
- **Rückgängig/Zusammenführen**: Drei-Wege-Vergleiche auf Folien-XML (`packages/odp/src/revert.ts`,
  `merge.ts`); KI-Vorschläge speichern rohes `draw:page`-XML (`ai_proposals.changes`).
- **KI**: schreibt teilweise **rohes ODP-XML** (`write_slide`/`edit_slide` in `services/ai-proposals.ts`,
  5018 Zeilen), Tabellen und Diagramme nur als XML; neue Elemente sonst über Operationen.
- **Bearbeiten braucht LibreOffice**: `services/edits/target.ts:37` sperrt den Editor ohne LibreOffice.
  Darum öffnet die normale e2e-Suite den Editor nie.
- **Wer zeichnet heute was** (`document.ts` `describe()`, `paint.ts`, `live.ts`): Browser ganz
  (`paint`-Whitelist: Rechteck, Ellipse, 5 Slider-Presets, einfache Füllungen/Linien, Live-Text),
  Browser-Text auf LibreOffice-Bild (`live` ohne `paint`), sonst LibreOffice-Bild je Element
  (Hell/Dunkel-Paar für Transparenz, `toLayerBytes`).
- **Zählung** (Phase-0-Vorgeschmack, ältere Kopie der lokalen DB, 7 ODP-Decks, 72 Folien, 3727
  Elemente). Über alles 67,8 % nur LibreOffice – **aber das täuscht**: ein einziges Deck (29 Folien,
  aus PowerPoint stammend) hat 2509 der 2528 reinen LibreOffice-Elemente. Seine Formen sind fast nur
  **Rechtecke** (`ooxml-rect` 3069, `ooxml-non-primitive` = freie Pfade 129, `ooxml-ellipse` 39 – nur
  3 Formtypen); LibreOffice zeichnet sie wegen Text oder Stil, nicht wegen der Form. Die anderen sechs
  Decks haben zusammen **26** reine LibreOffice-Elemente (8 Ellipsen, 2 Pfade, 4 Bilder, 1 Tabelle, 7
  Gruppen, 4 Rechtecke ohne Live-Text). Die 73 Vorlagen (`.otp`) haben ihre Elemente auf Master-Seiten
  – diese zählt die Zählung noch nicht. Folge: Phase 1 deckt die meisten echten Decks schon fast ganz
  ab; die „~180 Presets“ sind nicht der erste Brocken.
- **LibreOffice-Nutzer außerhalb des Editors**: Prüfen, Folienleiste, Präsentation und Morph,
  Ebenen-/3D-Bilder (`edit-backgrounds.ts`), Hintergrund-Unschärfe (`edits/backdrops.ts`), Exporte
  (PDF, Folie als PDF/PNG, `/edit/send`, `/edit/keep`), KI-Sicht (`view_slide`, `deck_overview`,
  Voice), leere Folie beim Start (`ready-blank.ts`), Master-Vorschauen (`master-deck.ts`), Cloud
  (Vorschaubilder, Seitenansicht, Suchtext von ODT, „Als PDF ablegen“), Sender-Anhangsvorschau
  (`attachment-pages.ts`), Material-Text (fällt mit E1 weg), Writer-Word-Import (fällt mit E2 weg), Vorlagen-Build
  (`packages/templates/src/build.ts`), Desktop-App (`desktop/libreoffice.mjs`), Docker-Image (~500 MB
  apt), CI-Image-Smoke (`scripts/smoke-convert.ts`).
- **Writer**: Modell ist schon JSON (`packages/shared/src/writer.ts`: Absätze, Läufe, Tabellen,
  Seite), eigener Editor (`features/writer/editor/engine.ts`), Seitenumbruch im Client
  (`lib/paginate.ts`). Gespeichert wird die ODT-Datei: Operationen → `OdtDocument.apply` →
  `toBytes()` → neue Cloud-Version (`services/documents.ts`). Unbekanntes bleibt byte-genau im XML und
  ist im Editor gesperrt. LibreOffice nur für Vorschau/Suchtext/PDF und Word-Import.
- **Pages** (Markdown in Cloud): eigenes Format (`.md`) mit Yjs als Live-Wahrheit
  (`services/page-live.ts`) – das ist schon das Zielmuster „eigenes Modell, Datei daraus geschrieben“.
  Bleibt, wie es ist.
- **Tests**: rund 480 von 1000 erlaubten. `odt` läuft in CI nicht mit (`ci.yml` listet es nicht).

## Zielbild

```
   ODP / ODT ──Import──►  Modell (JSON, versioniert)  ──Export──► ODP / ODT / HTML / PDF
                               │   ▲
                 Operationen ──┘   │ eine Funktion für Client und Server (applyOperation)
                               ▼
                     Renderer (ein Paket, React → HTML/CSS/SVG)
          ┌────────────────────┼───────────────────────────┐
   Browser des Nutzers:  Bearbeiten, Prüfen,      Server-Chrome (stabile Version,
   Leiste, Präsentation, Morph, Ebenen            kein Netz): Vorschaubilder, PDF,
   (gleiches DOM → gleich)                        KI-Sicht, Cloud/Sender-Vorschau
```

Grundsätze:

- **Ein Codepfad**: Was der Nutzer in Bearbeiten sieht, ist dieselbe Komponente wie in Prüfen;
  Bearbeiten legt nur Griffe darüber.
- **Gezeichnet wird nur aus dem Modell**, nie aus fremdem HTML. Eine hochgeladene `.html` wird nur nach
  ihrem eingebetteten JSON gelesen und geprüft (Schema), ihr Markup nie eingefügt („Uploaded files run
  nothing in Slider's origin“ bleibt wahr).
- **Server-Chrome**: Chrome for Testing **headless shell** in der **aktuellen stabilen Version**, im
  Image fest eingetragen und mit jedem stabilen Chrome-Release angehoben (Phase 0 hat gemessen: shell und
  voller Build derselben Version brechen und zeichnen gleich, 299/299; der Unterschied bei den
  unterstrichenen Leerzeichen kam von der Version 156 ↔ 158). Vor jedem Anheben läuft
  `cross-browser.ts` gegen den Chrome der Nutzer. Netz gesperrt außer
  eigenem Server für Bilder/Schriften, wartet auf `document.fonts.ready` und decodierte Bilder, rendert
  dasselbe Bundle wie der Client. Dieselbe Chrome-Art nutzen die Parity-Skripte.
- **SVG-Bilder** nur über `<img>` (nie eingebettetes SVG-Markup), im Client wie im Server.
- **Dieselben Schriftdateien** überall (`apps/web/public/fonts/office`, Workspace-Schriften).
- **LibreOffice bleibt Messlatte**: einmal eingefrorene Goldbilder plus ein Dev/CI-Skript, das unseren
  ODF-Export in echtem LibreOffice öffnet. Im Produkt: nichts mehr.
- **Was die Datei vom Nutzer betrifft**: Das Original eines Uploads bleibt als erste Version, byte-genau.

## Phasen

Jede Phase ist für sich nutzbar und hat ein Gate (messbar, vom Agenten automatisch prüfbar), bevor die
nächste anfängt. Größen relativ: S < M < L < XL.

### Phase 0 – Messen und festlegen (S)

Ziel: die echte Größe des Umbaus kennen, bevor jemand baut.

1. **Korpus festlegen**: alle 73 Vorlagen (auch Master/Layouts), alle ODP-Decks der lokalen DB (frische
   Kopie), `--sample`, die ODP-Fixtures in `packages/odp/test`, 10–20 öffentliche ODP-Präsentationen
   (LibreOffice-Beispiele, verschiedene Ersteller), ODT-Fixtures plus 10 echte ODT.
2. **Zählskript** (`apps/web/scripts/census.ts`, außerhalb der Suite): je Element _wer zeichnet_ und
   _warum nicht der Browser_ (Grund aus `explainLive().why` und den Ablehnungsgründen in `paintOf`;
   dafür gibt `paintOf` künftig einen Grund zurück statt `undefined`). Ausgabe: Tabelle Grund → Anzahl
   → Decks. Diese Zahl ist die Arbeitsliste für Phase 3.
3. **Goldbilder einfrieren**: LibreOffice zeichnet den Korpus einmal (3840 px), abgelegt außerhalb des
   Repos (`~/.slider-golden/`, Pfad per Env). Spätere Vergleiche brauchen dann kein LibreOffice mehr.
4. **Browser-Vergleich**: `live-parity` mit Chromium (Playwright), echtem Chrome (`channel: 'chrome'`),
   WebKit und Firefox über den Korpus; gemessen werden Zeilenumbrüche je Absatz (gleich/ungleich) und
   Pixel-Abweichung je Folie. Dazu klären, **woher** der gemessene Unterschied 156 ↔ 158 kommt: Version
   oder „headless shell“ gegen vollen Chrome (gleiche Version in beiden Arten vergleichen) – davon hängt
   ab, welcher Chrome auf den Server kommt.
5. **Writer headless**: prüfen, ob die Seitenansicht des Writer-Editors (`paginate.ts`) aus dem Modell
   allein in einem Server-Chrome entsteht (Voraussetzung für W1 als „S“).
6. **Rechte für Prüfen**: klären, ob Modell und Ebenen ohne Bearbeitungsrecht lesbar sind (heute unter
   `/edit/`; die Präsentation nutzt Ebenen nur „with edit rights; else the plain picture“). Ohne das
   sähen Kommentierende, Lesende und Freigabe-Links weiter LibreOffice-Bilder – zwei Leute auf derselben
   Folie sähen Verschiedenes. Phase 1 braucht eine Lese-Route für alle mit Leserecht.
7. ~~Entscheidungen~~ – getroffen (oben).

Gate:

- Zählung liegt vor, mit Grund für jedes nicht vom Browser gezeichnete Element.
- Entschieden, welcher Chrome auf den Server kommt (Version und Art), mit Messung belegt.
- Writer-Seitenansicht entsteht headless aus dem Modell (sonst W1 neu schätzen).
- Lese-Route für Modell und Ebenen ohne Bearbeitungsrecht ist geklärt.
- WebKit und Firefox: **≥ 99 % der Absätze gleich umbrochen** wie Chrome, sonst Zielbild für diese
  Browser neu besprechen (z. B. Umbrüche vom Modell vorgeben statt den Browser umbrechen lassen).

### Aufräumen A – Material raus (S, sofort, unabhängig) – Code und Migration (`0202_drop_material`) entfernt 2026-11-30; offen vom Gate: MCP-Erstellung mit angehängter Datei ansehen

- Web: `DeckMaterialPanel`, Büroklammer, Einträge in ⋯-Menü und ⌘K, Writer-Boards.
- API: Routen `materials.ts`, `material-chat.ts`, `material-questions.ts`, `material-extract.ts`;
  Tabellen `deck_materials`, `deck_board_items` (Migration bei gestoppter API); MCP-Werkzeuge
  `add_note`, `add_link`, `add_file`, `list_materials`, `search_materials`, `read_material`,
  `read_sheet`, `view_material`; Material-Treffer in `search`/`fetch`; MCP-Server-Anleitung.
- Erstellung (`deck-creation/`, MCP `build_presentation`): Beschreibung plus Dateien/Notizen kommen
  direkt mit dem Auftrag, gelesen beim Start, nicht mehr aus Material.
- `do-not-break.md`: Material-Regeln streichen (mit dir, wenn es so weit ist).

Gate: Typecheck, `bun run test`, `bun run e2e` grün; `git grep -nwE
'deckMaterials|deckBoardItems|materialChunks|materialChats|MATERIAL_TOOLS|list_materials|read_material'`
außerhalb von `apps/api/drizzle/` leer, keine Route `/api/materials`, keine `/documents/:id/material*`
(ein bloßes `grep -ri material` trifft Unverwandtes: Bibliothek `MaterialPage`, `materialPdf`, die
Vorlage „Material“, Material-Icons); neue Präsentation mit angehängter Datei per MCP erstellt und
angesehen.

### Phase 1 – Prüfen zeichnet der Browser (M)

Ziel: Bearbeiten und Prüfen sind im Browser des Nutzers **derselbe Code**. Damit ist das Problem, das
diesen Plan ausgelöst hat, für jede Folie gelöst, sobald sie ganz vom Browser gezeichnet wird – und für
den Rest nicht schlechter als heute.

- Renderer-Code als eigenes Paket herauslösen (`packages/render`: heute `editing/live/render.tsx`,
  `css.ts`, `grow.ts`, `fonts.ts`, `ElementView`, `LineView`, `SlideGround`, Füllungen, Formpfade aus
  `shared/shape-path.ts`). React bleibt; der Server rendert dasselbe Paket.
- Prüfen, Präsentation und Morph zeigen den `SlideCompositor` (wie Bearbeiten, ohne Griffe) statt
  `slide.imageUrl` – **für jeden mit Leserecht** (auch Kommentierende und Freigabe-Links), über eine
  Lese-Route für Modell und Ebenen (Phase 0, Punkt 6). Elemente, die der Browser nicht kann, kommen wie
  heute als LibreOffice-Ebene je Element – auch in Prüfen.
- Folien mit sehr vielen LibreOffice-Ebenen (das Ausreißer-Deck hätte ~85 je Folie) zeigen bis zur
  vollen Abdeckung das ganze Folienbild statt einzelner Ebenen (Schwelle messen), damit Prüfen nicht
  langsamer öffnet als heute.
- **PDF-Decks** haben kein Modell: Sie behalten ihre Bilder (Prüfen-only wie heute). PPTX-Decks bis
  „Aufräumen B“ ebenso.
- Folienleiste, Karten, Minimap bleiben vorerst Bilder (Phase 2 macht sie mit unserem Renderer).
- `do-not-break` „Instant fill/stroke/move“, „No flicker“, „Slide background changes draw live“ gelten
  jetzt auch für Prüfen.

Gate:

- **Bearbeiten = Prüfen pixelgleich** (Screenshot derselben Folie in beiden Modi, echter Chrome,
  ≤ 0,05 % Abweichung) über den ganzen Korpus – neuer Teil von `e2e:live`.
- `live-parity --sample` und `--compose` wie heute (≤ 1,5 % je Folie, ≤ 2 % je Element) gegen die
  Goldbilder.
- Präsentation: 60 fps beim Folienwechsel und Morph auf einem mittleren Laptop (Trace in Playwright,
  keine Frames > 32 ms).
- **Zeit bis zur ersten Folie in Prüfen** nicht schlechter als heute (ein Bild): gemessen auf dem
  BER-Deck und dem Ausreißer-Deck, kalter und warmer Cache.
- **Offline**: ein Deck in Prüfen offline wieder öffnen (`e2e:live:bundle` `offline.spec.ts`).
- Kommentierende und ein Freigabe-Link sehen dieselbe Darstellung wie Bearbeitende (e2e mit zwei
  Rollen).

### Phase 2 – Server-Chrome statt LibreOffice-Bilder (M)

Ziel: Jedes Bild und jedes PDF kommt aus unserem Renderer. LibreOffice liefert nur noch Ebenen für
Elemente, die der Renderer noch nicht kann.

- `apps/api/src/render/`: Pool aus Seiten der Chrome-headless-shell (aktuelle stabile Version, über Playwright gesteuert) (Größe per `RENDER_WORKERS`), eine
  Seite lädt das Render-Bundle einmal, bekommt Modell + Ebenen-URLs, liefert WebP (3840/1280) oder PDF
  (`page.pdf`, Foliengröße als Seitengröße, Vektor-Text). Netz gesperrt bis auf eigene Bild- und
  Schrift-URLs (Playwright `route`), Zeitlimit je Auftrag, Seite nach N Aufträgen neu.
- Umgestellt werden: `slide_versions`-Bilder nach jedem Schritt (`drawing.ts`), `view_slide`,
  `deck_overview`, Voice-Folienbild, PDF-Export und Folie als PDF/PNG (`edits/export.ts`, `state.ts`),
  `/edit/send`, `/edit/keep`, leere Folie (`ready-blank.ts`), Master-/Layout-Vorschauen, Cloud-
  Vorschaubild von Präsentationen.
- `slide_versions.renderer` bekommt `'eigen'`; der Chip „Gerendert mit LibreOffice“ (`DeckBits.tsx`)
  verschwindet für solche Folien.
- **Editor ohne LibreOffice, Teil 1** (Kürzung 2026-11-30): `edits/target.ts` sperrt ohne LibreOffice
  nur noch Decks, deren Folien Elemente oder Master-Teile haben, die der Browser nicht ganz zeichnet
  (eine Ebene wäre nötig); alle anderen ODP-Decks sind bearbeitbar, Folienbilder kommen vom
  Server-Chrome. Begründung: Gesperrt wird heute nur, weil LibreOffice Bilder und Ebenen zeichnet
  („ohne lassen sich Folien nicht neu zeichnen“); die ODP-Bearbeitung selbst ist TypeScript. Gate: ein
  Deck nur aus Browser-Elementen öffnet und bearbeitet sich in einem Server ohne LibreOffice (api-Test
  mit `rendering` ohne `libreOfficePdf`, e2e-Lauf mit `LIBREOFFICE_PATH=/nonexistent`).

Gate:

- **Server-Bild = echter Chrome des Nutzers** (blockierend): dieselbe Folie im Server-Chrome und in
  einem aktuellen echten Chrome (`channel: 'chrome'`) ≤ 0,5 % je Folie über den Korpus. (Server gegen
  Client mit derselben Engine wäre gleich per Bauart und prüft nichts.)
- **PDF-Treue**: Druckweg (`page.pdf`) kann Filter, `backdrop-filter` und 3D anders oder gerastert
  ausgeben. Jede PDF-Seite mit pdf.js (liegt im Repo) rastern und gegen das Folienbild vergleichen,
  ≤ 1 % je Seite; Folien mit Effekten und gekippten Elementen im Korpus.
- Durchsatz: eine geänderte Folie ≤ 0,15 s bis zum Bild (heute 0,05–0,1 s mit dem Pool), 30 Folien PDF
  ≤ 5 s; Speicher je Seite gemessen und in `docs/self-hosting.md` notiert.
- Sicherheit: Test, dass eine Folie mit externer Bild-URL im Server-Chrome **keine** Anfrage nach außen
  macht (api-Test mit Request-Log).
- api `edits.test.ts`, `edit-commit`, `odp.test.ts` grün; MCP `view_slide`/`download_presentation`
  liefern Bilder/PDF.

### Aufräumen W – Word und Excel raus (S, sofort, unabhängig) – neu 2026-11-30

- Word-Import in Writer, Word/Excel-Vorschau und -Text (Cloud, Sender-Anhänge, `read_file`, MCP),
  Filter-Tabellen für Word/Excel in `import/libreoffice.ts`, `import/any-file.ts`, `import/sheets.ts`
  (`readWorkbook`), SheetJS (`apps/api/package.json`); `cloud-agents.ts` schreibt Tabellen nur noch als
  `.ods`. Microsoft-Dateien in Cloud bleiben als Dateien ohne Vorschau.

Gate: `grep -ri "docx\|xlsx\|sheetjs"` in `apps/`, `packages/` findet nur Endungslisten für „ohne
Vorschau“; Typecheck und betroffene Tests (cloud, edits, sender, link, documents) grün.

### Aufräumen B – PPTX raus (S, Ende Phase 2)

Gilt wie geplant für PPTX (bestätigt 2026-11-30); Word und Excel sind schon mit Aufräumen W weg.

Erst jetzt, weil der Server-Chrome ODP-Importe selbst zeichnet und die e2e-Suite auf eine
ODP-Fixture wechseln kann (nur Elemente, die der Browser ganz zeichnet – läuft so ohne LibreOffice).

- `packages/pptx` (Helfer, die `odp/src/{archive,xml}.ts` daraus nutzen, wandern nach `odp`),
  `import/pptx*.ts`, PPTX-Sync, Filter-Tabellen für Word/Excel/PowerPoint, Writer-Word-Import, SheetJS
  (`cloud-agents.ts` schreibt Tabellen nur noch als `.ods`, `mail-attachment-text.ts` liest kein xlsx
  mehr), `comments.source = 'pptx'`, Master-Format `'pptx'`.
- e2e-Fixture `slider-demo.pptx` → `slider-demo.odp` (gleiche fünf sichtbaren Folien plus eine
  versteckte), 8 Specs und api-Tests (`import`, `deck-fonts`, `workspace-masters`) umstellen.
- PPTX-Decks in der lokalen DB löschen; Microsoft-Dateien in Cloud bleiben als Dateien ohne Vorschau.

Gate: `grep -ri "pptx\|docx\|xlsx\|sheetjs"` in `apps/`, `packages/` findet nichts mehr außer
Dateiendungs-Listen für „ohne Vorschau“; ganze Suite grün.

### Phase 3 – Der Renderer kann alles (XL)

Ziel: Die Zählung aus Phase 0 geht auf **null**. Danach braucht keine Folie mehr LibreOffice.
Reihenfolge nach Häufigkeit in der Zählung (vorläufig, Phase 0 entscheidet):

1. **Häufige Formen mit fremdem Stil**: Rechtecke und Ellipsen (auch `ooxml-rect`/`ooxml-ellipse`),
   die heute nur wegen Text, Füllung oder Linie an LibreOffice gehen – laut Zählung die große Masse.
   Gründe aus der Phase-0-Zählung einzeln abarbeiten.
2. **Freie Pfade, Polygone, Verbinder** (`draw:path`, `draw:polygon`, `draw:connector`,
   `ooxml-non-primitive`).
3. **Sonderformen** (`draw:custom-shape` mit `draw:enhanced-geometry`): eine Geometrie-Engine, die
   ODF-Formeln (`draw:equation`), Griffe (`draw:handle`), Pfade (`draw:enhanced-path`), Spiegeln und
   Textbereiche auswertet und SVG-Pfade liefert – LibreOffice-eigene Formen und `ooxml-*`-Presets.
   Generisch statt Form für Form; klar definiert (der ODF-Standard beschreibt jede Formel). Größe
   hängt davon ab, wie viele Typen der Korpus wirklich nutzt.
4. **Gruppen als Ganzes**, Spiegeln mit Text, wachsende Nicht-Rechtecke.
5. **Füllungen und Linien**: alle Verlaufsarten (Rand, Intensität, Stufen, mehr Stopps,
   Transparenzverlauf), Schraffur, Bildfüllung (Kacheln, Strecken), mehrere Ebenen, alle Strichmuster,
   Linienenden und Pfeilspitzen.
6. **Effekte**: Schatten, Glühen, weiche Kante, Unschärfe (CSS/SVG-Filter, an Goldbildern
   abgeglichen); **Hintergrund-Unschärfe live** über `backdrop-filter` statt Backen beim Bearbeiten
   (`edits/backdrops.ts` entfällt). Der **ODP-Export backt sie** dann (Server-Chrome zeichnet den
   unscharfen Ausschnitt als Bildfüllung), sonst wäre sie in LibreOffice weg.
7. **Bilder**: fremde Zuschnitte, Helligkeit/Kontrast/Gamma/Umfärben (SVG-Filter), Transparenz,
   Rahmen, Vektor-/Metafile-Bilder (SVG direkt; WMF/EMF → Ersatzbild der Datei).
8. **Gekippte Elemente (3D)**: CSS-3D statt LibreOffice-Bild.
9. **Text**: hoch/tief, Kapitälchen, doppelte Durchstreichung, Kontur, Textschatten, Skalierung,
   Relief, Symbolschriften, Durchschuss, relative Ränder, senkrechter Text, gedrehter Text,
   Absatzrahmen/-hintergrund, Felder (Foliennummer, Datum, Fußzeile – vom Renderer eingesetzt),
   Nummerierung mehrstufig und mit Neustart, Bild-Aufzählungszeichen, „an Größe anpassen“ (Text
   schrumpft), Breite wachsen, kein Umbruch.
10. **Tabellen mit Zellmodell** (Zeilen, Spalten, verbundene Zellen, Zellstile) – gezeichnet in Phase 3,
    bearbeitbar ab Phase 4.
11. **Diagramme, OLE, Fontwork**: Ersatzbild aus der Datei (E6).
12. **Master und Layouts**: Master-Formen und -Hintergründe vom Renderer statt LibreOffice-Bild
    (`masterShapes`).

Für jeden Punkt: Folie im `--sample`-Deck ergänzen, Gate gegen Goldbild. Was der Browser zeichnen
kann, muss nicht bearbeitbar sein – „Hand editing = text + box; anything complex goes to the AI“ bleibt.

Gate:

- Zählung über den Korpus: **0 Elemente** ohne Browser (außer E6-Ersatzbildern, die zählen als
  Browser).
- Je Element ≤ 2 %, je Folie ≤ 1,5 % gegen die Goldbilder; Ausnahmen einzeln mit Ausschnitt-Bild
  begründet und von dir abgenommen.
- Danach: Schalter `LIBREOFFICE_LAYERS=off` – der ganze Korpus und `e2e:live` laufen ohne
  LibreOffice-Ebenen.
- **Editor ohne LibreOffice, Teil 2** (Kürzung 2026-11-30): `edits/target.ts` braucht LibreOffice gar
  nicht mehr; e2e öffnet den Editor (der Schalter `LIBREOFFICE_PATH=/nonexistent` in
  `e2e/playwright.config.ts` bleibt und prüft genau das), `e2e:live` geht in `e2e` auf.

### Phase 4 – Das Modell wird die Wahrheit (Slider) (XL) – gestrichen 2026-11-30

Gestrichen durch die Kürzung: ODP bleibt die Wahrheit. Der Text bleibt zur Nachvollziehbarkeit.

Ziel: Gespeichert, synchronisiert und rückgängig gemacht wird das Modell. ODP wird nur noch beim
Import gelesen und beim Export geschrieben.

- **Schema v1** in `packages/shared/src/deck/` (versioniert, mit Migrationen): Präsentation (Größe,
  Schriften, Farben), Master und Layouts, Folien (Hintergrund, Übergang, Notizen, Varianten, Raster),
  Elemente (heutiges `EditableElement` + `LiveElement` als Kern, erweitert um alles aus Phase 3:
  Geometrie, Tabellen, Effekte, Felder) und **fremde Teile** (`foreign`: Original-XML + Ersatzbild,
  für den Export unverändert zurückgeschrieben).
- **Eine `applyOperation`** in `packages/shared` für Client und Server (heute doppelt:
  `live/model.ts` und `OdpDocument.apply`). `SlideOperation` bleibt unverändert (E4).
- **Speicherung**: je Schritt die Operationen plus alle N Schritte ein Modell-Schnappschuss (JSON,
  gzip, verschlüsselt wie heute); statt einer kompletten ODP je Schritt. Rückgängig und
  KI-Rückgängig auf JSON (je Element und Eigenschaft drei-Wege, ersetzt `revert.ts`/`merge.ts`).
- **Import ODP → Modell**: aus `describe()`/`live.ts` heraus, plus Phase-3-Leser.
  **Export Modell → ODP**: neuer Schreiber auf Basis von `packages/templates/src/odf.ts` und
  `live-write.ts`; fremde Teile kommen byte-genau zurück.
- **Keine Umstellung** (E8): Schema frei ändern, `deck_edits` mit ODP je Schritt und
  `ai_proposals.changes` als XML fallen weg; vorhandene Decks einmal aus ihrer neuesten ODP neu
  importieren (Skript), alles andere zurücksetzen. Kein Flag, kein Doppelbetrieb.
- **Brücke für die KI bis Phase 5**: Die KI schreibt bis dahin weiter Folien-XML (`write_slide`,
  `edit_slide`, `writeChanges` in der Erstellung, Vorschläge). Das läuft über
  Export → XML-Änderung → Import nur der betroffenen Folie (abgesichert durch das Rundreise-Gate);
  KI-Rückgängig springt wie heute auf einen Stand, nur als Modell-Schnappschuss. So bleibt der
  meistgenutzte Weg in jeder Phase nutzbar.
- **Cloud-Version bis Phase 7**: Die Präsentation in Cloud zeigt weiter auf eine ODP – nach jedem
  Schritt (entprellt wie heute `scheduleDeckFile`) aus dem Modell exportiert. Der Wechsel auf die
  `.html`-Datei (E3) kommt erst in Phase 7.
- `edits/target.ts` gibt den Editor ohne LibreOffice frei. **e2e öffnet ab jetzt den Editor** – der
  Schalter `LIBREOFFICE_PATH=/nonexistent` in `e2e/playwright.config.ts` fällt, `e2e:live` geht in
  `e2e` auf.

Gate:

- **Rundreise**: ODP → Modell → ODP → Modell ist gleich (Test über den Korpus, CI).
- **Export in echtem LibreOffice**: unser ODP-Export, in LibreOffice gezeichnet, gegen das Goldbild
  des Originals ≤ 1,5 % je Folie (Dev/CI-Skript `scripts/odf-roundtrip.ts`, braucht LibreOffice –
  das ist die Absicherung für „sieht in anderen ODF-Apps richtig aus“).
- **Neu-Import** aller lokalen Decks und der 73 Vorlagen ohne Fehler; je Deck gleiche Folienzahl und
  gleicher Text wie die ODP vorher.
- api `edits.test.ts`, `edit-commit`, `sync`, Nebenläufigkeit (zwei Editoren gleichzeitig, verlorene
  Schritte, Wiederholung mit `clientEditId`) grün gegen das Modell.

### Phase 5 – KI, Vorlagen und Master auf dem Modell (L) – gestrichen 2026-11-30

Gestrichen durch die Kürzung. Vorschaubilder von Vorlagen und Workspace-Mastern kommen trotzdem vom
Server-Chrome (P2).

- **KI** (ersetzt die XML-Brücke aus Phase 4): `write_slide`/`edit_slide` (rohes XML) werden zu
  Werkzeugen auf Modell-JSON (Elementliste
  einer Folie lesen und schreiben, Schema-geprüft); Tabellen und Diagramme über das Modell;
  `change_elements`, Voice-Quick-Edits, Erstellung (`deck-creation/`) und MCP `edit_slides` laufen
  ohnehin über Operationen. Vorschläge speichern Modell-Diffs statt `draw:page`-XML.
- **Vorlagen**: `packages/templates` schreibt das Modell (plus `.otp` als Export), Vorschauen vom
  Server-Chrome statt LibreOffice.
- **Workspace-Master**: Import ODP → Modell (`workspace-masters.ts`), Vorschauen vom Renderer.

Gate:

- api `ai-proposals.test.ts`, `voice.test.ts`, `deck-creation.test.ts`, `workspace-masters` grün.
- **KI-Auswertung**: 30 feste Aufträge (neue Folie, Tabelle ändern, Layout umbauen, Diagramm, Text
  kürzen …) vor und nach dem Wechsel aufs Modell, mit echtem Modell: Erfolgsquote nicht schlechter, jede
  Ergebnisfolie im Renderer ohne Fehler, Zählung = 0.
- 73 Vorlagen: Zählung = 0, Vorschaubilder angesehen.

### Phase 6 – Writer (W1: S, W2: L)

**W1 – LibreOffice raus aus Writer** (kann nach Phase 2 parallel laufen; „S“ nur, wenn Phase 0 Punkt 5 bestätigt):

- Vorschaubild und Seitenansicht in Cloud: Server-Chrome rendert die Lese-Ansicht des Writer-Editors
  (gleicher Seitenumbruch `paginate.ts`).
- Suchtext und `read_file`: direkt aus dem Modell (`OdtDocument.blocks()`), kein PDF-Umweg.
- „Als PDF ablegen“ und **neuer PDF-Export** in Writer: Server-Chrome.

**W2 – Modell als Wahrheit** – gestrichen 2026-11-30 (ODT bleibt die Wahrheit):

- Gespeichert wird `writer.ts`-JSON (Operationen + Schnappschüsse), Cloud-Datei nach E3.
- ODT-Import nach Modell; was Writer nicht kennt (Rahmen, Felder, Fußnoten, Abschnitte,
  Verzeichnisse, Änderungsverfolgung) wird ein **fremder Block** mit Original-XML: im Editor gezeigt
  und gesperrt wie heute, beim ODT-Export byte-genau zurück.
- `odt` in die CI aufnehmen (`ci.yml`).

Gate:

- W1: Vorschaubild/Seitenansicht angesehen gegen das alte LibreOffice-Bild; Suchtext gleich; api
  `documents.test.ts`, `cloud.test.ts` grün.
- W2: ODT-Rundreise über den Korpus (Modell gleich, fremde Blöcke byte-genau); unser ODT-Export in
  LibreOffice geöffnet gegen das Original (Text, Absätze, Tabellen, Seitenzahl gleich); `model.test.ts`,
  `documents.test.ts`, Zusammenarbeit (zwei Editoren) grün.

### Phase 7 – Dateien, Exporte, Aufräumen (M) – gekürzt 2026-11-30

**Nach der Kürzung bleibt nur die LibreOffice-Entfernung** (office-pool, office-worker, libreoffice.ts,
Config, Dockerfile-apt, `desktop/libreoffice.mjs`, `smoke-convert` → Server-Chrome-Smoke, Doku) mit
ihrem Gate. Gestrichen: Cloud-Datei nach E3, HTML-Download/-Import, `pptx_key`-Umbenennung. Sender-
Anhänge: ODP/ODT-Vorschau über Import + Server-Chrome, andere Formate ein Symbol.

- **Cloud-Datei** nach E3: `.html` mit eingebettetem Modell, Darstellung mit eingebettetem CSS und
  Schriften (nur frei lizenzierte Schriften einbetten; Workspace-Schriften nur verlinkt, Lizenz!).
- **Downloads**: HTML (präsentiert sich selbst, reveal.js als Abspieler, unser CSS zeichnet), ODP, ODT,
  PDF. **Import** der eigenen `.html` (nur eingebettetes JSON, Schema-geprüft).
- **LibreOffice entfernen**: `office-pool.ts`, `office-worker.py`, `libreoffice.ts`,
  `edit-backgrounds.ts`-LibreOffice-Teil, `deband.ts` (prüfen, ob Server-Chrome-Verläufe es noch
  brauchen), Config `LIBREOFFICE_*`, `IMPORT_WORKERS`, Dockerfile-apt (~500 MB kleiner, `tini` prüfen),
  `deploy/docker-compose.yml`-Kommentar, `desktop/libreoffice.mjs`, `scripts/smoke-convert.ts`
  (Image-Smoke prüft stattdessen den Server-Chrome), `docs/self-hosting.md`, `agent-notes.md`
  §LibreOffice (bleibt nur als Messlatten-Anleitung).
- `revisions.pptx_key` → `file_key` umbenennen (Migration, API stoppen).
- **Sender-Anhänge**: ODP/ODT-Vorschau über Import + Server-Chrome, andere Formate ein Symbol (bis
  dahin ODF-Vorschau über LibreOffice wie heute).

Gate:

- **Endzustand (User, 2026-12-01): LibreOffice ist raus – kein Rückfall, kein Schalter.**
  `LIBREOFFICE_LAYERS` und alle anderen `LIBREOFFICE_*`-Einstellungen gibt es nicht mehr: nicht in
  Config, `.env.example`, `docs/self-hosting.md`, Code, Tests oder Docker-Image – kein toter Schalter,
  kein „off“ als Standard, sondern weg. Bis dahin bleibt der Schalter (Standard `on`) nur als Übergang.
  Ein optionaler LibreOffice-Wandler für PPTX ist nicht beauftragt.
- `grep -ri "soffice\|libreoffice"` in `apps/`, `packages/`, `desktop/`, `Dockerfile`, `deploy/`,
  `.env.example`, `docs/self-hosting.md` findet nur die Messlatten-Skripte (Entwickler-Werkzeug, nicht
  Laufzeit) und einen kurzen Historie-Hinweis in `agent-notes.md`.
- Docker-Image baut und startet ohne LibreOffice, Image-Smoke grün auf amd64/arm64.
- Ganze Suite (`bun run test`, `bun run e2e`, `e2e:bundle`) grün; Desktop-App startet ohne
  LibreOffice-Download.

### Nach P7: 3D mit three.js (geplant 2026-12-01, nicht vor ganz ODF + P7)

Vom User besprochen (weitergegeben von der Session „plan-größe-prüfen“). Ein gemeinsamer Baustein,
nur bei Bedarf geladen.

1. **`draw:extrusion`** auf Custom Shapes – heute gar nicht gelesen, still flach gezeichnet (steht in
   der Lückenliste in `agent-notes.md`).
2. **`dr3d:scene`** – heute Platzhalter (R3); Kamera, Licht, Material und Körper auf three.js abbilden.
3. **Neu: 3D-Modelle** (glTF/`.glb`, z. B. aus Blender) einfügen. In ODF als `draw:frame` mit
   `draw:plugin` (`xlink:href` auf das `.glb` im Paket, `draw:mime-type="model/gltf-binary"`) und
   `draw:image` als Ersatzbild. Slider zeigt das Modell live und drehbar (Doppelklick = drehen,
   Blickwinkel im eigenen Namensraum gespeichert, für alle gleich; in der Präsentation frei drehbar
   oder als Animation). LibreOffice, PDF und Druck nehmen das Ersatzbild, neu erzeugt aus dem
   gespeicherten Blickwinkel.
   **Formate** (Ergänzung des Users): nicht nur Blender/glTF, auch 3D-Druck und Maschinenbau.
   - Kernformat GLB: Slider rendert nur glTF; alles andere wird beim Einfügen einmal im Browser nach
     GLB gewandelt.
   - In der ODP: GLB (gerendert) + Originaldatei daneben (wieder herunterladbar, später neu wandelbar)
     + Ersatzbild.
   - three.js-Loader: OBJ (+MTL), FBX, DAE, PLY, USDZ (teilweise). 3D-Druck: STL (ohne Farbe und
     Einheit → Bauteilfarbe), 3MF. CAD: STEP/IGES über OpenCascade-WASM (`occt-import-js`, LGPL,
     ~7 MB, nur bei Bedarf geladen), Baugruppen und Farben erhalten, Detailstufe begrenzt.
   - Nicht: `.blend` (Hinweis „in Blender als glTF exportieren“), proprietäre CAD-Formate (Hinweis
     „als STEP exportieren“).
   - Einheiten: immer in den Rahmen einpassen.

Technik: Live-WebGL nur auf der aktiven Folie und beim Bearbeiten, sonst ein einmal gerendertes,
zwischengespeichertes Bild (WebGL-Kontext-Limit; der Server-Chrome rendert per CPU).

## Auswirkungen auf die anderen Tools

A = Aufräumen A (Material), B = Aufräumen B (Microsoft-Formate).

| Tool                                     | Was sich ändert                                                                                                                                                                                                                     | Phase      |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| **Slider**                               | Prüfen/Leiste/Präsentation/Exporte/KI-Sicht aus unserem Renderer; Modell als Wahrheit; Editor ohne LibreOffice                                                                                                                      | 1–5        |
| **Writer**                               | Vorschau/Suchtext/PDF ohne LibreOffice; neuer PDF-Export; Modell als Wahrheit, ODT Import/Export; Word-Import und Writer-Boards fallen weg                                                                                          | A, B, 6    |
| **Pages** (Markdown)                     | Bleibt. Nur: `.md` bekommt kein LibreOffice-Vorschau-PDF mehr (steht heute in `DOCUMENT_IMPORT_FILTERS`), Vorschau aus dem Markdown                                                                                                 | 7          |
| **Cloud**                                | Vorschaubilder/Seitenansicht für Präsentationen und Dokumente vom Server-Chrome; „Als PDF ablegen“ über Server-Chrome; Word/Excel/PowerPoint nur noch als Datei ohne Vorschau; Präsentation/Dokument als `.html`-Datei nach E3      | 2, B, 6, 7 |
| **Sender**                               | Anhangsvorschau: ODF über Import + Server-Chrome, Microsoft-Formate ohne Vorschau und ohne Text                                                                                                                                     | B, 7       |
| **Reader** (PDF)                         | Unverändert (pdf.js, kein LibreOffice)                                                                                                                                                                                              | –          |
| **Material**                             | Entfällt ganz (E1)                                                                                                                                                                                                                  | A          |
| **KI-Apps (MCP)**                        | Material-Werkzeuge entfallen, `build_presentation` nimmt Dateien direkt; `view_slide`/`download_presentation` aus dem Renderer (neu auch HTML-Download); `read_document` aus dem Modell; `edit_slides` unverändert für den Aufrufer | A, 2, 5, 6 |
| **Agenten**                              | `write_file` schreibt Tabellen nur noch als `.ods`; `read_file` von ODT aus dem Modell                                                                                                                                              | B, 6       |
| **Diagramme, Kalender, Calls, Aufgaben** | Nicht betroffen                                                                                                                                                                                                                     | –          |
| **Desktop-App**                          | Kein LibreOffice-Download/-Bundle mehr, Chromium für den Server-Renderer (Playwright-Chromium oder Electron selbst)                                                                                                                 | 7          |
| **Self-Hosting/Docker**                  | Ohne LibreOffice (~500 MB kleiner), mit Chromium (~150 MB); neue Env `RENDER_WORKERS`                                                                                                                                               | 2, 7       |
| **CI**                                   | Image-Smoke ohne LibreOffice; e2e öffnet den Editor; `odt` in der Suite; Messlatten-Skripte (Goldbilder, ODF-Rundreise) als eigener, manueller Job mit LibreOffice                                                                  | 4, 6, 7    |

## Validierung im Überblick

Drei Ebenen, damit „es funktioniert“ messbar ist und nicht Gefühl:

1. **Tests in der Suite** (Budget: heute ~480 von 1000; neue Fälle als Assertions in bestehenden
   `it`s, wo möglich):
   - `applyOperation`: gleiche Ergebnisse auf Client und Server (eine Funktion, ein Test je
     Operationsart – Erweiterung von `model.test.ts`).
   - Import/Export: Rundreise je Fixture (odp `live.test.ts`, `document.test.ts`; odt
     `document.test.ts`).
   - Server-Renderer: keine Netzanfragen nach außen, Zeitlimit, Bild entsteht (api).
   - e2e: Bearbeiten öffnet ohne LibreOffice; Bearbeiten = Prüfen (Screenshot-Vergleich), Flimmern
     (`flicker.spec.ts`), offline.
2. **Korpus-Skripte** (außerhalb der Suite, von Agenten bei jeder Änderung im betroffenen Bereich
   laufen gelassen):
   - `census.ts` – wer zeichnet was, Gründe; Ziel 0.
   - `live-parity.ts` – gegen eingefrorene Goldbilder statt Live-LibreOffice; je Folie ≤ 1,5 %, je
     Element ≤ 2 %; Ausschnitt-Bilder der schlechtesten Elemente.
   - `cross-browser.ts` – Chrome/WebKit/Firefox, gleiche Zeilenumbrüche ≥ 99 %.
   - `odf-roundtrip.ts` – Export in echtem LibreOffice gegen Original (Dev/CI-Job mit LibreOffice).
3. **Ansehen** (CLAUDE.md: „Visual work is not done until you have looked at it“): je Phase eine
   Stichprobe – dein BER-Deck, 5 Vorlagen, ein Deck mit vielen Sonderformen – in Bearbeiten, Prüfen,
   Präsentation, als PDF und als ODP in LibreOffice, nebeneinander als Bild im Bericht.

Gates je Phase stehen oben. Kein Gate wird gesenkt, ohne dass du die Ausnahme mit Bild gesehen hast.

## Vorschlag für `do-not-break.md` (erst nach deiner Freigabe eintragen)

Ersetzt den ersten Punkt unter „Editor drawing“, sobald Phase 2 steht:

> - **Bearbeiten looks exactly like Prüfen** – one renderer (`packages/render`) draws every slide from
>   the model, in the browser for Bearbeiten, Prüfen, the strip and the show, and in the server's
>   Chrome for pictures, PDFs and the AI's view; edit mode only adds handles. Check: e2e
>   „Bearbeiten = Prüfen“ (≤ 0.05 %), `live-parity` against the golden pictures, `census` (0 elements
>   not drawn by the browser).

Ersetzt den Writer-Punkt, sobald W2 steht:

> - **The model is the document, ODT comes in and goes out whole** – a Writer document is its model;
>   what Writer does not know is a locked foreign block with its original XML, written back byte for
>   byte on export. Check: odt round-trip over the corpus, api `documents.test.ts`.

Neu ab Phase 2:

> - **The server's Chrome reaches nothing outside** – it draws only from the model, network blocked
>   but for our own pictures and fonts. Check: api render test (request log).

Entfallen mit Phase 7: „soffice finds Slider's fonts“, „Editor drawings are fast (pool of running
LibreOffices)“, „Hintergrund-Unschärfe is LibreOffice's picture too“; „Gradients are smooth“ wird auf
den Server-Chrome umgeschrieben.

## Risiken

- **Sonderformen-Engine** ist der größte Einzelposten (Formeln, ~180 Presets plus LibreOffice-eigene
  Formen). Abfedern: Formeln generisch auswerten statt Formen einzeln nachbauen; Goldbilder je Form.
- **Fremde ODP-Dateien** aus anderen Programmen nutzen Dinge, die im Korpus fehlen. Abfedern:
  öffentliche Beispieldateien im Korpus; im Produkt zählt jedes unbekannte Element mit (Log), damit
  wir sehen, was hochgeladen wird.
- **Safari/Firefox** könnten anders umbrechen. Abfedern: Phase-0-Gate; notfalls Zeilenumbrüche im
  Modell festhalten.
- **Server-Chrome** braucht Speicher (je Seite ~100–200 MB, zu messen). Abfedern: kleiner Pool, Seiten
  wiederverwenden, Grenzwerte in `self-hosting.md`.
- **KI-Werkzeuge** hängen tief am XML (5000 Zeilen). Eigene Phase, eigene Auswertung.
- **Schrift-Lizenzen** beim HTML-Export: Workspace-Schriften dürfen meist nicht eingebettet weitergegeben
  werden.
- **Paralleles Arbeiten**: Andere Agenten bauen gleichzeitig am Editor. Jede Phase landet in kleinen
  Commits auf `main`, hinter Schaltern (`RENDER=eigen`, `LIBREOFFICE_LAYERS`), damit
  nichts halb fertig sichtbar wird.

## Reihenfolge und Abhängigkeiten

```
Aufräumen A (Material) ─ jederzeit

Aufräumen W (Word/Excel) ─ sofort

P0 ─► P1 ─► P2 ─► Aufräumen B (PPTX) ─┬─► P3 ─► P7 (nur LibreOffice-Entfernung)
                                      └─► W1 ─────┘
```

Gekürzt 2026-11-30: P4, P5, W2, E3 gestrichen. Ursprünglich:

```
P0 ─► P1 ─► P2 ─► Aufräumen B ─┬─► P3 ─► P4 ─► P5 ─┬─► P7
                               └─► W1               └─► W2 ─► P7
```

Nach P1 ist dein ursprüngliches Problem für alle Folien gelöst, die der Browser ganz zeichnet; nach P3
für alle. P4–P7 sind der Weg zum eigenen Format.
