# Gates zum Plan „Eigenes Format“

Stand jedes Gates aus [`plan-eigenes-format.md`](plan-eigenes-format.md): gemessen, mit Commit.
Offen heißt: noch nicht erfüllt oder nicht gemessen. Schwellen werden nie gesenkt.

| Phase | Gate | Stand | Messwert | Commit |
| ----- | ---- | ----- | -------- | ------ |
| 0 | Zählung mit Grund je Element | erfüllt | 12 705 Elemente, alle mit Grund | 78aae913 |
| 0 | Welcher Chrome auf den Server | erfüllt | headless shell = voller Build (299/299); Version entscheidet → aktuelle stabile | 78aae913 |
| 0 | Writer-Seitenansicht headless | erfüllt (Spike, synthetisch) | 6 Seiten in 42 ms; echtes ODT fehlt (blockiert W1-Schätzung) | 78aae913 |
| 0 | Lese-Route geklärt | erfüllt | keine vorhanden, Phase 1 baut sie | 78aae913 |
| 0 | WebKit ≥ 99 % gleich umbrochen | erfüllt | 299/299 | 78aae913 |
| 0 | Firefox ≥ 99 % gleich umbrochen | erfüllt (Linux) | Firefox 157 (Playwright 1.64.1, Docker noble) 299/299, mehrzeilig 81/81; macOS-Firefox startet nicht | b8f03516 |
| 0 | Goldbilder eingefroren | erfüllt | 834 Bilder (158 MB, LibreOffice 26.8.3.1) in `~/.slider-golden/` | 5d10c3c8 |
| 0 | Befund: Chromium Linux ↔ Chrome Mac | offen für Phase 2 | Chromium 156 Linux 297/299 (99,33 %) gegen Chrome 158 Mac; Plattform, nicht Version. Phase-2-Gate misst das Server-Image mit `PW_REMOTE_WS` | b8f03516 |
| A | Typecheck api/web/shared | erfüllt | sauber auf HEAD | 46d4a894 |
| A | `bun run test` grün | erfüllt (Einzelläufe) | 16 betroffene api-Dateien nacheinander grün (90 Tests); Volllauf unter Last 27–61 nur Timeouts | 46d4a894 |
| A | `bun run e2e` grün | erfüllt bis auf fremde Arbeit | 17 grün, 2 skip, 1 rot: `16-pages` wartet auf Speichern – Seiten werden gerade auf Tiptap+Yjs umgebaut (183d8b19…d27bee9c), nicht Material | 9cc21f86 |
| A | Material-Bezeichner weg | erfüllt | kein deckMaterials/materialChunks/MATERIAL_TOOLS | 67cc51e0 |
| A | Präsentation mit Datei per MCP erstellt und angesehen | erfüllt | Scratch-API, OAuth, write_file → build_presentation: Zahlen der Datei auf den Folien (angesehen); Browser: Büroklammer, Einfügen, Neuladen, Entfernen, Erstellen | 3cad1fd9, 5de1ffa7 |
| 1 | Lese-Route Modell/Ebenen/Bilder mit Leserecht | erfüllt | `GET /decks/:id/view`, `/view/slides/:id/layers` (nur Cache, `missing`), `/view/pictures`; viewer/reviewer 200, `/edit*` 403, Fremde 404; edits 13/13, deck-access 5/5 | 7b8a2d3f, c6018b31 |
| 1 | Freigabe-Links lesen die Lese-Route | entfällt vorerst | Es gibt heute keine Deck-Freigabe-Links; wer sie baut, muss die Lese-Route öffnen | 7097c7bf |
| 1 | Prüfen, Show und Morph zeichnen mit dem SlideCompositor für alle mit Leserecht | erfüllt | Leser (Lese-Route) und Owner (eigenes Modell) zusammengesetzt in Prüfen und Show; Morph für Leser über die Ebenen je Element; Folienleiste, Karten, Minimap und `PresenterView` bleiben Bilder | 5c2e1383, d196d5d8, 0e1011e1 |
| 1 | Bearbeiten = Prüfen pixelgleich in Chrome (≤ 0,05 %) | erfüllt für zusammengesetzte Folien | ODP-Fixtures 6/6 Folien 0 %; Vorlagen 4/4 0 %; lokale Decks 43 Folien zusammengesetzt, höchstens 0,016 %; Leser = Owner Prüfen = Owner Bearbeiten. 6 Folien über `MAX_COMPOSED_PARTS` zeigen in Prüfen ihr Folienbild (wie vor Phase 1, gemessen von live-parity, nicht von diesem Gate) | 5c2e1383, 56782b8d |
| 1 | live-parity `--sample` ≤ 1,5 % je Folie, `--compose` ≤ 2 % je Element | erfüllt | Folie höchstens 0,445 % (`--sample`), 0,619 % (`--compose`); Element höchstens 1,819 % (Pfeil 10, gepunktet) | 5c2e1383 |
| 1 | Show/Morph: keine Frames > 32 ms bei Last < ~8 | erfüllt | Leser und Owner, Demo-Deck, 4 Schritte mit Morph (6–8 Teile): 0 Frames > 32 ms, höchstens 17 ms, Last ~2,5 | d196d5d8 |
| 1 | Erste Folie nicht später als mit einem Bild (kalt/warm, normales Deck und Deck mit vielen Ebenen) | erfüllt | Bild geladen, Median aus 7 (ms). Vor 56782b8d, abwechselnd nur Bild/zusammengesetzt: Demo kalt 595/584, warm 427/420; Deck mit vielen Ebenen, zusammengesetzte Folie kalt 610/583, warm 425/432; Folie über der Schwelle kalt 589/590, warm 468/460. Auf 18223ba0 (zusammengesetzt, gegen das Bild von vorher): Demo kalt 569, warm 429–436; Deck mit vielen Ebenen kalt 582–585, warm 464. Eine spätere Wiederholung warm lag bei 626 – im selben Fenster auch das Demo-Deck mit gleichem Code (609–634 statt 429), also die Maschine. Die Nachbarn setzen sich erst nach dem Bild der Folie zusammen | d4a8da19, 56782b8d |
| 1 | Schwelle „viele Ebenen“ gemessen | erfüllt | `MAX_COMPOSED_PARTS` = 40: Folien mit ≥ 49 Teilen brauchen 1,3–3 s zum Zusammensetzen, lange Tasks bis 102 ms; darüber Folienbild, kein Vorab-Zeichnen | c050ff82 |
| 1 | Vorab-Zeichnen auf dem Server | erfüllt | Letzte Zeile des Pools (`idle`), eins nach dem anderen, dedupliziert; nach Import, Schritt, erster Lücke beim Lesen (zusammengesetzt oder je Element); Lese-Route bleibt nur Cache; live `layers`; edits-Test „takes a slide apart“ grün | c050ff82, 0e1011e1 |
| 1 | Wechsel Bearbeiten ↔ Prüfen ohne Aufblitzen | erfüllt | Je 10 Wechsel auf 18223ba0: Demo-Deck 464 Frames, Deck mit vielen Ebenen 456 Frames, die Ebene der Folie nie weg oder versteckt (vorher 461 Frames, ebenso 0) | 5c2e1383, 56782b8d |
| 1 | e2e mit zwei Rollen (Editor und Leser) | erfüllt | `flicker.spec.ts` „two editors see each other at once“ erweitert: Leser ohne Bearbeiten, pixelgleich mit dem Editor in Prüfen und Bearbeiten (≤ 0,05 %), Umfärben erscheint beim Leser zusammengesetzt, nie leer. Die zwei Ausfälle davor waren der Test, nicht Phase 1: Bundle Abschnitt h (echte Ids statt `pending:…`, nachgestellt) – der Service Worker (`sw.js` `API_READS`) beantwortete Bs zurückgehaltenes Neuladen an `b.route` vorbei (im Trace mit `_serviceWorkerRef`), jetzt Bs Kontext ohne Service Worker; dev „B: dragged box at its end: gone again in frame 80 of 114“ – Chrome liefert Screencast-Frames unter Last nicht in Zeitfolge (im Log: ein weißer Frame von vor der Box kam nach roten mit späterem Zeitstempel; B ist in Bearbeiten, 56782b8d wirkt dort nicht), jetzt nach Zeitstempel geprüft, keine Schwelle gelockert. Ein schwarzer Frame ohne zusammengesetzte Ebene aus einem Lauf mitten in der Entwicklung (23:33) kam seither nicht wieder. Auf 555878db: Bundle-Abschnitt 3 von 3 grün (vorher auf 124b9b0e 1 von 1), dev im vollen `e2e:live` 3 von 3, p50 −4…19 ms | e31d0a12, 124b9b0e, 5b220c15 |
| 1 | `e2e:live:bundle` offline grün | erfüllt | `offline.spec.ts` „a deck reopened offline stays editable“ grün auf 18223ba0 (5,0 s) | 18223ba0 |
| 1 | Typecheck, eslint, Unit-Tests, `bun run e2e`, `e2e:live` | erfüllt bis auf fremde Zeitüberschreitungen | `bun run typecheck` sauber; eslint über alle berührten Dateien 0 Fehler; `bun run test` 438 grün, 12 rot – alle „Test timed out in 20000ms“ bei Last 25 (edits, edit-commit, calls, migration, ai-proposals, …), `edits.test.ts` und `edit-commit.test.ts` allein 14/14 grün; `bun run e2e` 18 grün, 2 übersprungen; `bun run e2e:live` auf 555878db 3 von 3 ganz grün (dev, Last < 6; davor auf 124b9b0e 2 weitere grün). Der eine frühere Ausfall „edits never show a stale or empty frame“ (Tab „Aussehen“ nicht da, zweimal 404 auf ein Folienbild `.webp`) nicht wieder aufgetreten, Trace nicht erhalten. Das 404 per Code belegt, nicht nachgestellt: der Server löschte ein von einem Schritt ersetztes Folienbild sofort, während Betrachter dessen URL eben noch bekommen haben konnten (so schon vor Phase 1; nicht Lese-Route, nicht Erstes-Bild-Sperre) – jetzt erst nach 5 Min wie die schnellen JPEGs (edit-commit prüft es; edits 13/13, edit-commit 1/1, remote-steps und pending-slides grün). Der fehlende Tab kam nicht vom 404: mit allen Folienbildern auf 404 (Scratch-Kopie) ist er da – Ursache offen. Voller Lauf im Bundle auf 555878db: beide flicker-Tests grün, `ERR_FAILED` auf ein Ebenenbild (einmal, 23:47, vor den letzten Phase-1-Commits) nicht wieder aufgetreten; rot war `offline.spec.ts` (älter als Phase 1): Box mit Schatten verschoben, Seite offline, ehe ihr neues Ebenenbild geladen war → offline kaputtes Bild statt des alten | e31d0a12, 18223ba0, 555878db |
| W | grep docx/xlsx/sheetjs nur Endungslisten; Typecheck; Tests grün | erfüllt | grep: nur Symbol-Endungslisten (`shared/cloud.ts`) und .docx-Test-Fixtures, die Ablehnung prüfen; Typecheck api/web/shared sauber; sender 1/1, cloud 5/5, edits 13/13, documents 3/3, import 14/14, shared 35/35 | d4031e6f…aaa4e058 |
| 2 | Sicherheit: kein Netz nach außen | erfüllt (lokal, Chrome 158); in CI übersprungen | `render-request-security.test.ts` „the server Chrome reaches nothing outside …“: img, fetch, Beacon, WebSocket, iframe, Popup, CSS-Hintergrund, Worker, `location.href` und eine erlaubte URL mit 302 nach außen – der Server „draußen“ loggt 0 Verbindungen, 0 Anfragen (Gegenprobe ohne Sperre: jeder dieser Wege erreicht ihn). preconnect, dns-prefetch und WebRTC/STUN versucht der Test auch, das Log sieht sie aber nicht (in der Gegenprobe kein Eintrag; DNS/UDP); dafür steht die zweite Sperre; eigenes Bild und eigene Schrift geladen und gezeichnet (Positivkontrolle). Zweite Sperre allein gemessen (ohne Routes, toter Proxy + kein DNS): nichts erreicht Loopback oder Internet. Läuft nur, wo ein Server-Chrome installiert ist – die Vitest-Jobs in CI haben keinen | 4dd801a8, 219818d9 |
| 2 | Pool (P2.1): Größe, faul, Recycling, Zeitlimit, Absturz | erfüllt | `render-pool.test.ts` (ohne Chrome, läuft in CI); echt: Endlosschleife → `RenderTimedOut`, nächster Auftrag auf frischem Chrome. Ein Browser je Seite (Aufnahmen in einem Browser laufen nacheinander) | 4dd801a8, b531b2bf |
| 2 | Durchsatz: eine geänderte Folie ≤ 0,15 s bis zum Bild | offen (verfehlt, P2.1 gemessen) | Chrome 158, Folie 1280 × 720 mit Foto/Schrift/Verlauf/Schatten, WebP 3840 + 1280: warm 0,37–0,39 s (Linux arm64, 2 vCPU), 0,36–0,52 s (Mac, Last 5–9). ~0,3 s davon ist das WebP-Kodieren in 3840 im Chrome; PNG + `@napi-rs/canvas` nicht schneller. Parallel je Folie 0,19–0,21 s (2–4 Chromes, Linux 2 Kerne), 0,11 s (4 Chromes, Mac) | b531b2bf |
| 2 | Durchsatz: 30 Folien PDF ≤ 5 s | erfüllt (Testbundle) | 0,22 s Linux arm64, 0,37–0,45 s Mac; Seiten exakt Foliengröße (1280 px = 960 pt, Test) | b531b2bf |
| 2 | Speicher je Seite gemessen, in `self-hosting.md` | erfüllt | Linux arm64 PSS 225 / 326 / 515 MB bei 1 / 2 / 4 Chromes (~100 MB je weiterer), RSS-Summe 409 / 680 / 1027 MB; Mac RSS 273 / 544 / 1086 MB | b531b2bf |

## Kürzung 2026-11-30

Stopp nach P3 (Entscheidung des Users, weitergegeben von der Session „plan-größe-prüfen“). Gestrichen
2026-11-30 – keine Gates mehr: P4, P5, W2, E3. Nachtrag: Word/Excel sofort raus (Aufräumen W), PPTX mit
Aufräumen B am Ende von P2. Neu: „Editor ohne LibreOffice“ Teil 1 in P2, Teil 2 in P3.

## Offen für den User

Verfehlte Gates (mit Messwert) und Produktfragen, die nur der User entscheiden kann. Die Arbeit geht
an Unabhängigem weiter.

- Der KI-Chat im Panel neben den Folien ist mit Material weggefallen (er lief ganz über Material). Das
  Panel zeigt nur noch, was die KI tut, und den Anruf. Soll es wieder einen Chat über die Folien geben?
- `do-not-break.md` nach Phase 1 (Plan: „erst nach deiner Freigabe eintragen“). Vorschlag:
  - Zeilen 12–14 (veraltet: „Prüfen and exports are always LibreOffice“) → „Bearbeiten and Prüfen draw
    with the same SlideCompositor for everyone with view rights. Prüfen shows the LibreOffice picture
    only past `MAX_COMPOSED_PARTS` or while layers are missing. Exports stay LibreOffice.“
  - „Instant fill/stroke/move/delete“: + „also in Prüfen and for viewers, once the server has pre-drawn
    the layers.“
  - „No flicker“: + „in Prüfen and the show too; switching Bearbeiten ↔ Besprechen never drops the layer.“
  - „Slide background changes draw live“: + „in Prüfen too.“
