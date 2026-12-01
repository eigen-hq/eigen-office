# Phase 0 – Bericht (2026-11-30)

Messungen zu [`plan-eigenes-format.md`](plan-eigenes-format.md), Phase 0. Skripte liegen in
`apps/web/scripts/` (außerhalb der Suite, mit bun):

| Skript             | Was                                            | Aufruf                                                                                    |
| ------------------ | ---------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `corpus.ts`        | Korpus laden (von den anderen benutzt)         | –                                                                                         |
| `census.ts`        | Zählung: wer zeichnet, warum nicht der Browser | `bun apps/web/scripts/census.ts [--json out.json]`                                        |
| `golden.ts`        | Goldbilder (LibreOffice, 3840 px)              | `bun apps/web/scripts/golden.ts [--force]`                                                |
| `cross-browser.ts` | Zeilenumbrüche je Browser gegen Chrome         | `cd apps/web && bun --tsconfig-override=tsconfig.app.json scripts/cross-browser.ts [out]` |

## Korpus

| Gruppe      | Dateien | Folien                                            | Quelle                                                                                            |
| ----------- | ------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| templates   | 73      | 73 (je Layout eine Folie für die Goldbilder: 659) | `packages/templates/library/*.otp`                                                                |
| libreoffice | 23      | 99                                                | LibreOffices eigene Vorlagen (`…/template/common/presnt/*.otp`): ODP von einem anderen Hersteller |
| fixtures    | 2       | 7                                                 | `packages/odp/test/fixtures/*.odp`                                                                |
| decks       | 7       | 72                                                | ODP-Decks der lokalen DB, frische Kopie, jeweils neueste Revision                                 |

`CORPUS_ONLY=templates,decks …` grenzt die Gruppen ein, `CORPUS_DB=<dir>` liest eine vorhandene
DB-Kopie.

Nicht drin, obwohl der Plan sie nennt:

- `--sample` aus `live-parity` (ein Deck, das im Skript erzeugt wird);
- öffentliche ODP von Dritten aus dem Netz (LibreOffices Vorlagen stehen dafür);
- ODT-Dateien (der Writer-Spike nutzt ein künstliches Dokument).

## 1. Zählung (`census.ts`)

`paintOf`, `picturePaintOf` und `linePaintOf` haben jetzt einen optionalen Parameter
`why: PaintRefusal`, in den sie den Ablehnungsgrund schreiben. Ihr Rückgabewert ist unverändert.
`OdpDocument.census()` entscheidet wie `describe()`, für Folien und Master-Seiten. Den Grund für
„Text nicht live“ liefert `explainLive().why`.

### Folien

| Gruppe      | Elemente | Browser ganz      | Browser-Text auf LO-Bild | nur LibreOffice   |
| ----------- | -------- | ----------------- | ------------------------ | ----------------- |
| templates   | 0        | –                 | –                        | –                 |
| libreoffice | 632      | 315 (49,8 %)      | 22 (3,5 %)               | 295 (46,7 %)      |
| fixtures    | 27       | 16 (59,3 %)       | 10 (37,0 %)              | 1 (3,7 %)         |
| decks       | 3727     | 1024 (27,5 %)     | 175 (4,7 %)              | 2528 (67,8 %)     |
| **alle**    | **4386** | **1355 (30,9 %)** | **207 (4,7 %)**          | **2824 (64,4 %)** |

Die Decks verteilen sich sehr ungleich:

- „CompanyConsultingTeam_Undergraduate“ (aus PowerPoint): 2677 von 3341 Elementen nicht ganz vom
  Browser, davon 2509 wegen Text ohne Umbruch.
- „Growth marketing strategy“: 18 von 51.
- Die übrigen fünf Decks: 0 bis 7 je Deck.

Gründe (Folien, nicht ganz vom Browser):

| Grund                                                                                                                                                                         | Elemente | Decks    |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------- |
| Text nicht live: no wrap (Text ohne Umbruch)                                                                                                                                  | 2597     | 6        |
| Umriss: ooxml-non-primitive (freier Pfad aus PowerPoint)                                                                                                                      | 129      | 1        |
| Form nicht live: draw:path                                                                                                                                                    | 128      | 6        |
| Umriss: ooxml-ellipse                                                                                                                                                         | 39       | 1        |
| Linienende rund/eckig                                                                                                                                                         | 28       | 3        |
| Form nicht live: draw:polygon                                                                                                                                                 | 28       | 3        |
| wachsende Box mit Strichmuster, Transparenz oder Verlauf                                                                                                                      | 9        | 4        |
| Objekt draw:connector                                                                                                                                                         | 8        | 2        |
| Form nicht live: draw:ellipse                                                                                                                                                 | 8        | 1        |
| Umriss: left-arrow (eigener Pfad)                                                                                                                                             | 8        | 1        |
| Form nicht live: draw:polyline                                                                                                                                                | 6        | 2        |
| Umriss: flowchart-alternate-process, non-primitive (eigener Pfad)                                                                                                             | 5 + 5    | 1 bzw. 2 |
| Text nicht live: shadow / grows in width                                                                                                                                      | 4 / 4    | 1        |
| Bild: mehrere oder eingebettete Fassungen                                                                                                                                     | 4        | 1        |
| Tabelle                                                                                                                                                                       | 3        | 3        |
| Schatten                                                                                                                                                                      | 3        | 2        |
| Rest (je 1–2): Objekt draw:object, ohne Rahmen, Bildanpassung, text:author-name, ooxml-cloud/heart/wave/moon/lightningBolt/snip2DiagRect, Hintergrund-Unschärfe, gekippt (3D) | 16       | –        |

„Form nicht live“ bedeutet: Der Live-Editor nimmt die Form nicht an
(`explainLive`: „not a text frame or rectangle“). Damit fehlt auch der Grund für ein ganzes
Browser-Bild.

### Master-Seiten

- 844 Master haben Elemente.
- Schmuck (alles ohne Platzhalter-Rolle): 13 353 Elemente. Der Browser könnte davon 4209 (31,5 %)
  ganz zeichnen, 8894 kann nur LibreOffice.
- Platzhalter: 2173 (title 768, outline 576, subtitle 309, footer 152, date-time 151,
  page-number 151, object 41, graphic 25).

| Grund (Schmuck)                      | Elemente | Decks |
| ------------------------------------ | -------- | ----- |
| Text nicht live: no wrap             | 3751     | 81    |
| Form nicht live: draw:polygon        | 1755     | 42    |
| Form nicht live: draw:ellipse        | 1282     | 43    |
| Form nicht live: draw:path           | 1213     | 33    |
| Linienende rund/eckig                | 602      | 9     |
| Umriss: non-primitive (eigener Pfad) | 230      | 2     |
| Strichmuster fremd                   | 112      | 6     |
| Objekt draw:connector                | 62       | 1     |
| draw:ellipse arc/section/cut         | 52/39/2  | 5     |
| Umriss: puzzle                       | 20       | 1     |
| Bildformat svg                       | 16       | 4     |

Custom-Shape-Typen (`draw:type`), die nicht vom Browser gezeichnet werden:

- **Folien:** ooxml-rect 2452 (fast alle mit Text ohne Umbruch), ooxml-non-primitive 129,
  ellipse 50, ooxml-ellipse 39, hexagon 18, rectangle 15, left-arrow 8,
  flowchart-alternate-process 5, non-primitive 5, mso-spt100 4, sechs ooxml-Presets je 1.
- **Master-Schmuck:** ellipse 282, non-primitive 231, rectangle 128, round-rectangle 35, puzzle 20,
  parallelogram 8, flowchart-document 1, rectangular-callout 1.

**Folge für Phase 3:** Die Arbeitsliste beginnt nicht mit den rund 180 Presets. Sie beginnt mit:

1. Text ohne Umbruch (`fo:wrap-option="no-wrap"`, `autogrow-width`): 2597 Elemente auf Folien und
   3751 auf Mastern.
2. Einfache Zeichenformen `draw:path`, `draw:polygon`, `draw:polyline`, `draw:ellipse` (auch
   arc/section): im Master-Schmuck über 4300 Elemente. Ihre Geometrie liegt schon als SVG-Pfad bzw.
   Punktliste in der Datei, sie brauchen keine Formel-Engine.
3. Runde und eckige Linienenden: 630 Elemente.

Freie Pfade und echte Presets (enhanced-geometry) kommen zusammen auf unter 400 Elemente.

## 2. Goldbilder (`golden.ts`)

- **Ablauf:** wie im Produkt. Die Datei wird zur Präsentation (`markAsPresentation`), dann
  `createLibreOfficePdf` → `rasterizePdf` (pdf.js, WebP mit `PAGE_IMAGE_WIDTH` = 3840 px). Slider-Vorlagen
  zeichnet `odpLayoutDeck` (eine Folie je Layout, wie die Master-Vorschau).
- **Ablage:** `$SLIDER_GOLDEN`, sonst `~/.slider-golden/`. Pfad je Bild:
  `<gruppe>/<name>/NN.webp` (NN = Folie im gezeichneten Deck, ausgeblendete fehlen). Dazu
  `manifest.json` mit SHA-256 der Datei, gezeichneten Folien und LibreOffice-Version. Bei
  unveränderter Datei springt das Skript sie über.
- **Ergebnis:** 105 Dateien, 0 Fehler, **834 Bilder** (3840 × 2160), 158 MB. Davon templates 659,
  libreoffice 99, fixtures 6, decks 70. Gezeichnet mit LibreOffice 26.8.3.1, in rund 7 Minuten.

## 3. Browser-Vergleich (`cross-browser.ts`)

Jede Folie mit Live-Text wird gesetzt wie im Editor (`LiveElementView`, `textOnly`, dieselben
Fonts aus `/fonts/office`, 1920 px breit). Für jeden Absatz (`[data-live-paragraph]`) misst das
Skript, ab welchem Zeichen eine neue Zeile beginnt. Als gleich zählt ein Absatz nur, wenn Text und
alle Zeilenanfänge mit Chrome übereinstimmen.

Ergebnis: 49 Folien mit Live-Text, 299 Absätze, davon 81 mehrzeilig.

| Browser                                               | Version       | gleich umbrochen wie Chrome | davon mehrzeilig gleich |
| ----------------------------------------------------- | ------------- | --------------------------- | ----------------------- |
| Chrome (`channel: 'chrome'`, Referenz)                | 158.0.8127.38 | 299/299                     | 81/81                   |
| Chromium headless shell (Playwright)                  | 156.0.8078.4  | 299/299 (100 %)             | 81/81                   |
| Chromium voll, neuer Headless (`channel: 'chromium'`) | 156.0.8078.4  | 299/299 (100 %)             | 81/81                   |
| WebKit (Playwright)                                   | 27.2          | 299/299 (100 %)             | 81/81                   |
| Firefox auf macOS (Playwright)                        | 157.0         | startet nicht               | –                       |

Dieselbe Messung auf **Linux**: Playwright-Server im Docker-Image
`mcr.microsoft.com/playwright:v1.64.1-noble` (colima, aarch64), verbunden mit `PW_REMOTE_WS`.
Seiten und Fonts kommen über dieselbe Route vom Mac, es sind also dieselben Dateien. Referenz bleibt
Chrome 158 auf dem Mac.

| Browser auf Linux (Playwright 1.64.1) | Version       | gleich umbrochen wie Chrome 158 (Mac) | davon mehrzeilig gleich |
| ------------------------------------- | ------------- | ------------------------------------- | ----------------------- |
| Firefox                               | 157.0         | 299/299 (100 %)                       | 81/81                   |
| WebKit                                | 27.2          | 299/299 (100 %)                       | 81/81                   |
| Chromium headless shell               | 156.0.8078.80 | 297/299 (99,33 %)                     | 79/81                   |

Chromium auf Linux weicht in zwei Absätzen ab (beide `Neue Präsentation 4`, Folie 2):

- „Nach der gescheiterten Generalunternehmer-Vergabe 2008 …“: Chrome beginnt Zeilen bei
  0,23,42,68,94,117,135, Chromium/Linux bei 0,23,50,72,98,122,135. Chrome trennt nach
  „Generalunternehmer-“, Linux nimmt „Generalunternehmer-Vergabe“ ganz in die Zeile.
- „Der Aufsichtsrat war mit Politikern …“: Chrome 0,25,45,68,88,111, Linux 0,25,45,72,88,111.

Chromium 156 auf dem Mac bricht diese Absätze wie Chrome 158 um, und die Probe weicht auf Linux in
Zeile 2 um 1 px ab (319/114). Der Unterschied kommt also von der **Plattform**, wahrscheinlich von
den Glyphenbreiten (Hinting, Subpixel-Positionierung unter Linux). Ein kurzer Versuch mit
`--font-render-hinting=none` und `--enable-font-subpixel-positioning` änderte nichts. Nicht
geprüft ist, ob die Flags über den Launch-Header überhaupt ankamen. Später direkt am Launch der headless shell 158 gemessen: `--font-render-hinting=none`
bricht auf Linux 299/299 wie Chrome auf dem Mac um (`plan-gates.md`, „Server-Bild Mac ↔ Linux“).

Negativkontrolle (`CROSS_BROWSER_NO_FONTS=webkit`): WebKit auf dem Mac ohne die Office-Fonts bricht
nur 246/299 (82,27 %) gleich um, mehrzeilig 28/81. Die Messung erkennt also fehlende Fonts.

Einschränkungen:

- Die Stichprobe ist klein. Gemessen wird nur Live-Text. Text ohne Umbruch (2597 Elemente auf
  Folien) und Text in Formen, die der Live-Editor nicht annimmt (216), sind heute nicht live und
  fehlen deshalb (Abschnitt 1). Bei 81 mehrzeiligen Absätzen läge schon eine einzige Abweichung
  unter 99 %.
- Die Fonts waren auf allen 49 Folien in jedem Browser geladen (im Schnitt 1,7 Office-Fonts je
  Folie, keine Folie ohne). Vor dem Warten auf `document.fonts.ready` erzwingt das Skript ein
  Layout, und eine Folie ohne geladenen Font lässt den Lauf scheitern. Die Negativkontrolle
  (`CROSS_BROWSER_NO_FONTS`) steht oben.
- Gemessen sind nur Umbrüche, keine Pixel-Abweichung je Folie. Das Gate verlangt Umbrüche.
- Playwrights Chromium 156 und WebKit blieben auf macOS 27 gelegentlich ganz hängen, ohne Timeout
  (je einmal pro Lauf). Das Skript startet den Browser dann neu und versucht die Folie noch einmal.
  Beide Wiederholungen liefen durch. Chrome 158 hing nie.

### 156 ↔ 158: Version, nicht Build

Probe: 310 px breit, `Slider Liberation Mono` 20 px, `pre-wrap`, ein unterstrichener Lauf mit
`&nbsp; ` am weichen Umbruch. Gemessen wird, bei welchem px die Tinte jeder Zeile endet.

| Browser                     | Zeile 1 endet bei | Zeile 2 endet bei |
| --------------------------- | ----------------- | ----------------- |
| Chrome 158                  | 319 px            | 113 px            |
| Chromium 156 headless shell | 295 px            | 113 px            |
| Chromium 156 voll           | 295 px            | 113 px            |
| WebKit 27.2                 | 319 px            | 113 px            |

Chromium 156 als headless shell und als voller Build (neuer Headless-Modus) zeigen dasselbe Bild.
Nur die Pixel weichen ab, und zwar im Antialiasing. Chrome 158 unterstreicht die überhängenden
Leerzeichen am Zeilenende mit, ebenso WebKit 27.2. Chromium 156 tut das nicht. **Der Unterschied
kommt von der Version.**

### Firefox

**Auf Linux gemessen: 299/299 (100 %), mehrzeilig 81/81**, Firefox 157.0 (Playwright 1.64.1,
Docker-Image `mcr.microsoft.com/playwright:v1.64.1-noble`). Fonts waren auf allen 49 Folien
geladen. Die Probe endet bei 317/115 px (Chrome 319/113), das ist Antialiasing an der
Unterstreichung, kein Umbruch. Bun kann sich nicht mit dem Playwright-Server verbinden (WebSocket,
Timeout). Für den Linux-Lauf hat deshalb `bun build --target=node` das Skript gebündelt, ohne
Playwright und PGlite, und Node hat es ausgeführt.

Auf macOS nicht messbar: Playwrights Firefox 157.0 (Build 1555, passend zu `@playwright/test` 1.64.1)
startet auf macOS 27.0.1 nicht. Die Meldung lautet „Could not find profile folder.“, auch beim
direkten Aufruf der Binary mit `-profile`. Neu installiert mit `npx playwright install --force
firefox` und ohne Sandbox getestet: Der Fehler bleibt. Auf diesem Rechner ist auch kein anderer
Firefox installiert.

## 4. Writer headless

**Ja.** `FlowView` (`lib/view.ts`) und `paginate()` (`lib/paginate.ts`) brauchen nur das DOM,
`WriterBlock[]`, `metricsOf(page)` und `pictureUrl`. Den Editor (`WriterEngine`) und React brauchen
sie nicht.

Spike: ein Vite-Bündel mit `FlowView`, `paginate`, `writer.css` und den Office-Fonts, darin 60
Absätze (Überschrift und Blocksatz). Ergebnis in der Playwright-Chromium-Headless-Shell:

- 6 Seiten A4, Rechnen und Umbrechen in 42 ms;
- ein Absatz bricht korrekt am Seitenende und läuft auf der nächsten Seite weiter (Bild geprüft).

Für W1 fehlt:

1. `lib/view.ts` importiert `cssFamily` aus dem Barrel `@/features/viewer`, das die ganze App
   nachlädt (bun und vite scheitern im isolierten Bündel). Abhilfe: direkt aus
   `viewer/editing/live/fonts` importieren. Auch `fonts.ts` zieht über `@/lib/workspace-fonts`
   React nach; das sollte entfallen.
2. Kopf, Fuß und Seitenzahl zeichnet heute React (`Editor.tsx`), nicht `paginate`. Ein
   Druck-Einstieg muss sie selbst setzen. `metricsOf(page, 0)` liefert die Maße schon, so wie der
   Druckmodus `printing` sie nutzt.
3. Bilder kommen über `pictureUrl`. Der Server-Chrome braucht dafür eine Route mit Leserecht
   (siehe Abschnitt 5).
4. Mit einem echten ODT ist das noch nicht geprüft (Tabellen, Listen, gesperrte Blöcke).

## 5. Lese-Route

Heute ist **kein** Teil von Modell oder Ebenen ohne Bearbeitungsrecht lesbar:

| Route                                                                      | Prüfung                                         | Recht   |
| -------------------------------------------------------------------------- | ----------------------------------------------- | ------- |
| `GET /decks/:id/edit` (Modell: Folien, Elemente, `live`, `paint`)          | `getEditState` → `requireDeckAccess(…, 'edit')` | member+ |
| `POST /decks/:id/edit/slides/:slideId/layers` (Ebenen)                     | `slideLayers` → `editTarget` (`'edit'`)         | member+ |
| `GET /decks/:id/edit/pictures`, `/edit/images/:imageId` (Bilder der Datei) | `editTarget`                                    | member+ |
| `GET /decks/:id/notes`                                                     | `'view'`                                        | viewer+ |
| `GET /decks/:id/slides` (Folienbilder)                                     | `'view'`                                        | viewer+ |

Rollen (`deckPermissions`):

- viewer schaut nur;
- reviewer kommentiert auch;
- member bearbeitet;
- admin verwaltet.

Gäste und Freigabe-Links gibt es für Decks nicht. Jeder Betrachter ist ein Konto mit Rolle
(`auth/viewer.ts:20`, `auth/access.ts:89`). Der Kommentar „guests by link“ in `routes/live.ts:50`
ist veraltet. Darum sehen viewer und reviewer heute LibreOffice-Bilder. Auch die Präsentation zeichnet Ebenen nur
mit Bearbeitungsrecht (`do-not-break.md`, Entrances).

Was Phase 1 hinzufügen muss:

1. **Lese-Variante des Modells:** `GET /decks/:id/view` (oder `/edit` mit Recht `'view'`). Sie liefert
   Folien, Elemente, `live`, `paint` und `seq`. Weglassen muss sie, was Bearbeitung voraussetzt:
   `editable`, KI, Fotos, Mail, `aiReason`. Der Blocker (Import läuft, keine ODP) gilt weiter.
2. **Ebenen und Bilder mit `'view'`:** `slideLayers` und `filePicture`/`uploadedPicture` brauchen ein
   eigenes Ziel mit Recht `'view'` statt `editTarget`. Achtung: `slideLayers` ist ein `POST` und
   startet LibreOffice-Arbeit (Pool `background`). Für Leser gehört ein Rate-Limit davor, wie bei
   `backgrounds`. Oder es bekommt einen `GET`, der nur Fertiges aus dem Cache liefert.
3. **Freigabe-Links** gibt es heute nicht. Kommen sie später, brauchen sie dieselbe Lese-Route,
   sonst sehen Link-Leser wieder LibreOffice-Bilder.
4. **Tests:** In der api-Suite einen viewer gegen die neue Route laufen lassen (200), und denselben
   viewer gegen `/edit/operations` (403 bleibt).

## Gates

| Gate                                                              | Ergebnis                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Zählung mit Grund für jedes nicht vom Browser gezeichnete Element | **erfüllt.** Alle 12 705 nicht ganz vom Browser gezeichneten Elemente haben einen Grund: 3031 auf Folien, 9674 auf Mastern (mit Platzhaltern).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Welcher Chrome auf den Server                                     | **entschieden, mit offenem Punkt.** Die headless shell reicht, denn sie bricht um und zeichnet wie der volle Build derselben Version (Mac: 299/299, Probe gleich). Version zählt: 156 und 158 unterscheiden sich sichtbar (Unterstreichung überhängender Leerzeichen). Auf den Server kommt Chrome-for-Testing-headless-shell in der **aktuellen stabilen Version**, im Docker-Image fest eingetragen und mit jedem stabilen Release angehoben. **Plattform zählt auch:** Chromium 156 auf Linux bricht 297/299 (99,33 %) wie Chrome 158 auf dem Mac um. Das liegt über 99 %, aber nicht bei 100 %. Nicht gemessen ist eine headless shell 158 auf Linux. Vor Phase 1 muss `cross-browser.ts` mit `PW_REMOTE_WS` gegen das echte Server-Image laufen. |
| Writer-Seitenansicht headless aus dem Modell                      | **erfüllt** (Spike). W1 bleibt „S“, zuzüglich der vier Punkte aus Abschnitt 4.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Lese-Route ohne Bearbeitungsrecht geklärt                         | **erfüllt.** Es gibt keine; Abschnitt 5 sagt, was Phase 1 hinzufügt.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| WebKit ≥ 99 % gleich umbrochen                                    | **erfüllt:** 299/299 (100 %), mehrzeilig 81/81. Die Stichprobe ist klein; wiederholen, sobald Text ohne Umbruch live ist (Phase 3).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Firefox ≥ 99 % gleich umbrochen                                   | **erfüllt (Linux):** Firefox 157.0 auf Linux (Docker, Playwright 1.64.1) 299/299 (100 %), mehrzeilig 81/81. Auf macOS 27 startet Playwrights Firefox nicht; dort ist nichts gemessen. Die Stichprobe ist klein; wiederholen in Phase 3.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

## Was das am Plan ändert

- **Phase 3, neue Reihenfolge:**
  1. Text ohne Umbruch;
  2. `draw:path`/`polygon`/`polyline`/`ellipse` live (Pfad oder Punkte liegen in der Datei);
  3. Linienenden;
  4. erst danach freie Pfade und Presets.

  Die Formel-Engine für enhanced-geometry ist nicht der erste Brocken.

- **Master-Seiten** sind der größte Block (13 353 Schmuck-Elemente gegen 4386 auf Folien). Alle 73
  Slider-Vorlagen haben ihren Inhalt nur auf Mastern. Ohne Master im Browser bleibt jede
  Vorlagen-Folie zum Teil ein LibreOffice-Bild.
- **LibreOffices eigene Vorlagen** sind auf Folien zu 46,7 % nur LibreOffice. Fremde ODP liegen also
  deutlich hinter den eigenen Decks (ohne das PowerPoint-Deck).
- **Server-Chrome** muss der Chrome-Version der Nutzer folgen, nicht eingefroren sein (siehe Gate).
  Dazu kommt die Plattform: Chromium auf Linux weicht in 2 von 299 Absätzen von Chrome auf dem Mac
  ab. „Alle sehen dasselbe“ gilt zwischen Server und Mac-Nutzern deshalb heute nur zu 99,3 %. Phase 1
  misst das Server-Image und entscheidet, ob das reicht oder ob die Glyphenbreiten angeglichen
  werden müssen.
- **Writer W1:** Barrel-Import auflösen, Kopf und Fuß in einen Druck-Einstieg.
