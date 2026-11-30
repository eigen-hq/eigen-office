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
| 0 | Firefox ≥ 99 % gleich umbrochen | offen | macOS-Firefox startet nicht; Messung unter Linux (Docker) läuft | – |
| 0 | Goldbilder eingefroren | erfüllt | 939 Dateien in `~/.slider-golden/` | 78aae913 |
| A | Typecheck api/web/shared | erfüllt | sauber auf HEAD | 46d4a894 |
| A | `bun run test` grün | offen | Volllauf unter Last mit Timeouts; Einzelläufe laufen | – |
| A | `bun run e2e` grün | offen | 17/2 skip/1 fail (`16-pages`, fremde Arbeit) | – |
| A | Material-Bezeichner weg | erfüllt | kein deckMaterials/materialChunks/MATERIAL_TOOLS | 67cc51e0 |
| A | Präsentation mit Datei per MCP erstellt und angesehen | offen | – | – |
