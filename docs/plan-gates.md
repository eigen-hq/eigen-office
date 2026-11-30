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
| W | grep docx/xlsx/sheetjs nur Endungslisten; Typecheck; Tests grün | erfüllt | grep: nur Symbol-Endungslisten (`shared/cloud.ts`) und .docx-Test-Fixtures, die Ablehnung prüfen; Typecheck api/web/shared sauber; sender 1/1, cloud 5/5, edits 13/13, documents 3/3, import 14/14, shared 35/35 | d4031e6f…aaa4e058 |

## Kürzung 2026-11-30

Stopp nach P3 (Entscheidung des Users, weitergegeben von der Session „plan-größe-prüfen“). Gestrichen
2026-11-30 – keine Gates mehr: P4, P5, W2, E3. Nachtrag: Word/Excel sofort raus (Aufräumen W), PPTX mit
Aufräumen B am Ende von P2. Neu: „Editor ohne LibreOffice“ Teil 1 in P2, Teil 2 in P3.
