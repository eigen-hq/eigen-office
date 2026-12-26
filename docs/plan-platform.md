# Plan: Eigen Office als App auf eigen-platform

Stand 2026-12-10. Ziel: Office läuft als App einer Zelle (eigen-platform) und bezieht alles, was die
Plattform liefert, von ihr: Konten, Datenbank, Speicher, Modelle, Systemmail, TURN, Backups. Office
bringt nur noch sich selbst mit. Am Platform-Repo ändern wir nichts. Wo ihr etwas fehlt, geht ein
Issue an eigen-hq/eigen-platform (Marcel).

Der Vertrag ist das App-Manifest der Plattform (`docs/app-manifest.md` dort). Office meldet unter
`needs.*`, was es braucht, und die Plattform füllt die Werte über Platzhalter in die Umgebung.
Office liefert das Manifest als `cell.yaml` im Repo-Wurzelordner (E-187: ein Deploy liest es) und als
Vorlage für den Katalog.

## Entscheidung (2026-12-10)

- **Externe APIs als Produktfeature bleiben** (Linkvorschau, MCP-Verbindungen in Cloud,
  IMAP-Konten bei fremden Anbietern).
- **Alles, wofür ein Dienst oder Container läuft, kommt von der Plattform** (Postgres, Mail, TURN,
  Sprache, Freistellen, SFU, Spamfilter). Office startet in der Zelle nichts Eigenes daneben.
- **Schlüssel für Modelle und APIs verwaltet die Plattform zentral**: Modelle über ihr Gateway,
  Schlüssel externer APIs (Bildgenerierung wie Black Forest Labs) in der Konsole. In
  der Zelle trägt niemand Schlüssel in Office ein, weder Admin noch Workspace.
- **Microsoft und Google sind nur Login**, und den macht die Plattform. Office braucht in der Zelle
  keine eigene App-Registrierung; Postfächer und Kalender über Microsoft-/Google-OAuth gibt es dort
  nicht (IMAP mit Passwort und CalDAV bleiben).
- **Was die Plattform noch nicht liefert, ist in der Zelle aus**, bis ihr Issue umgesetzt ist.
  Office zeigt dann, dass es fehlt, und bietet keinen Ersatz an.

## Entscheidung (2026-12-14): Office läuft nur obendrauf

- **Eine Zelle, eine Firma, ein Workspace.** Seit 2026-12-15 gilt das überall, nicht nur auf der
  Plattform: eine Installation hat einen Workspace (`canCreateWorkspace` nur, solange keiner da
  ist; kein Umschalter, kein „Neuer Workspace“). Kleinere Gruppen sind Bereiche; wer in mehreren
  Firmen ist, wechselt zwischen ihren Adressen.
- **Kein eigenes Impressum, keine eigene Datenschutzerklärung.** Seit 2026-12-15 gibt es sie gar
  nicht mehr (kein `/legal`, keine Seiten `/impressum`, `/datenschutz`); Mails tragen keine
  Rechtslinks. Ein Link auf die Texte der Zelle fehlt noch (Plattform-Lücke).
- **Keine Instanz-Einstellungen.** Die Einrichtungsseite, `/setup` und der Setup-Token sind seit
  2026-12-15 entfernt – Eigen Office läuft nur noch auf der Plattform. Das Dashboard zeigt Personen, Präsentationen, Speicher und KI, aber keine
  Workspace-Zahlen.
- **Workspace-Einstellungen**: nur Allgemein, Dateien, Agenten. Plan & Nutzung, Domain, Firmen-Login,
  Mitglieder (die Plattform entscheidet sie) und die KI-/Sprache-/Bilder-Tabs fallen weg.
- Die Web-App erfährt den Modus aus `GET /me` → `limits.platform`. Beim Selbst-Hosting bleibt der Rest.

## Abgleich

| Bereich            | Office heute                                                                                     | Plattform liefert                                                                                                               | Office-Änderung                                                                                                                                                                                                                                                                                                                   | Lücke                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Konten             | Setup-Token, MS/Google/OIDC, Passkeys; `OIDC_MANAGED` gebaut, nie gegen echtes Keycloak getestet | `auth.mode: oidc`, Gruppen-Claim mit kurzen Namen, `backchannelLogout`, `provisioning.scim`, `firstSignIn: cell`                | nur Manifest: Redirect `/api/auth/oidc/callback`, Back-Channel `/api/auth/oidc/backchannel-logout`, SCIM `/api/scim/v2` mit Secret `scim`, `OIDC_ADMIN_GROUP=cell-admins`                                                                                                                                                         | – (Vertrag passt laut Code: SCIM-Filter `externalId eq`, Seiten, `active`; Gruppen `full.path: false`) |
| Datenbank          | PGlite oder `DATABASE_URL`                                                                       | `needs.database: postgres`, Secret mit `username`/`password`                                                                    | `DATABASE_URL` ohne Passwort im Text bauen, Passwort aus `PGPASSWORD` (Sonderzeichen) – prüfen, ob postgres-js es nimmt, sonst kleiner Zusatz in `db/client.ts`                                                                                                                                                                   | –                                                                                                      |
| Dateien            | `/data` (Blobs, Medien, `secret`, `data-key`)                                                    | `needs.volumes` (gesichert, wiederhergestellt), `needs.bucket` (S3 in der Zelle, gesichert)                                     | Volume `data` auf `/data`; Bucket für Blobs und Medien bereit (`S3_*`, `storage/stores.ts`), in `cell.yaml` aus, bis Garage der Zelle mehr als feste 20Gi für alle Apps hat                                                                                                                                                                                                                                                                                           | –                                                                                                      |
| Schlüssel          | `OFFICE_SECRET`, `OFFICE_DATA_KEY` als Dateien in `/data`                                        | `needs.secrets` (48 Hex)                                                                                                        | **keine**: generierte Secrets kommen beim Restore in eine neue Zelle nicht zurück, die Dateien im Volume schon. Beide bleiben Dateien                                                                                                                                                                                             | –                                                                                                      |
| Systemmail         | `SMTP_URL`, `MAIL_FROM`                                                                          | `needs.mail`: Port 2525 ohne TLS, AUTH LOGIN, Login = volle Adresse, Absender fest                                              | `SMTP_USER`/`SMTP_PASSWORD` neben `SMTP_URL` (das `@` im Login gehört nicht roh in eine URL); Absender immer `.mail.from`, Antworten über Reply-To                                                                                                                                                                                | Mail blockiert die Installation auf Zellen ohne eigenen Mailserver → **P1**                            |
| KI (Text)          | Schlüssel in DB (Instanz/Workspace), Anthropic-SDK ohne `baseURL`, Sonnet + Haiku                | `needs.models`: Anthropic-Messages- und OpenAI-Adresse, Key als `Authorization: Bearer`, ein Modell je App, Stundenlimit je App | neue Quelle „Plattform": `AI_GATEWAY_OPENAI_URL`, `AI_GATEWAY_KEY`, `AI_GATEWAY_MODEL`; OpenAI-kompatibel (Chat Completions, Key als Bearer), weil der Messages-Weg des Gateways das eigene llama.cpp der Zelle nicht lesen kann; in der Admin-Oberfläche fest und ohne Bearbeiten; eigene Workspace-Schlüssel aus; Tool-Search und serverseitiges `web_search` hinter dem Gateway aus; 429 → klare Meldung | ein Modell und ein Schlüssel je App → **P2**                                                           |
| Sprache            | Mistral (STT, TTS, Live über `wss` aus dem Browser), Whisper selbst gehostet                     | Sprachmodell und Stimme in der Zelle, aber nur `/v0/transcriptions`, `/v0/speech` für Leute (Admins), nicht für App-Keys        | in der Zelle aus, bis P3 da ist; dann über `AI_GATEWAY_OPENAI_URL`                                                                                                                                                                                                                                                                | **P3**                                                                                                 |
| Bilder             | Black Forest Labs, Schlüssel in der DB                                                           | –                                                                                                                               | externe API wie jede andere: Schlüssel aus der Umgebung (`BFL_API_KEY`), zentral in der Konsole; bis P8 aus                                                                                                                                                                                                                       | **P8**                                                                                                 |
| Freistellen        | rembg-Container                                                                                  | heute nur als Container im Office-Pod (`source.image.containers`)                                                               | in der Zelle aus, bis die Plattform es betreibt                                                                                                                                                                                                                                                                                   | **P9**                                                                                                 |
| Calls              | Mesh + `CALL_ICE_SERVERS`/`CALL_TURN_SECRET`, LiveKit optional                                   | `needs.turn` mit `.turn.iceServers` und Secret `secret`                                                                         | nur Manifest; LiveKit über `needs.sfu` seit 2026-12-26                                                                                                                                                                                                                                                                 | TURN blockiert die Installation auf lokalen/NAT-Zellen → **P1**; SFU → **P9**                          |
| Sender             | IMAP/SMTP je Person, MS/Google-OAuth, Rspamd                                                     | Postfächer der Leute auf Stalwart (IMAP 993, SMTP 465, App-Passwort)                                                            | IMAP-Konten mit Passwort bleiben (Produktfeature), `needs.outbound` 993/465/587; MS/Google-OAuth aus (in der Zelle nur Login, siehe Entscheidung); Rspamd aus (Stalwart filtert die Postfächer der Zelle)                                                                                                                         | Postfach der Zelle automatisch → **P5**                                                                |
| MCP                | `/api/mcp`, nur das Token der Plattform (eigenes OAuth und Tokens seit 2026-12-22 weg)                                                            | Gateway `mcp.<domain>`; gibt der App kein Token, nur einen Benutzernamen-Header                                                 | Office prüft in der Zelle Zugriffstokens des Zellen-Issuers mit Audience = Office-Client (Standard, unabhängig von Marcels Wahl). `mcp` erst ins Manifest, wenn **P4** da ist; einem Header vertraut Office nie (die öffentliche Ingress-Route nimmt ihn auch an)                                                                 | **P4**                                                                                                 |
| Kontext            | –                                                                                                | `needs.context` (E-239)                                                                                                         | später, deine Entscheidung: Office verschlüsselt Inhalte im Ruhezustand, der Index bekäme Klartext                                                                                                                                                                                                                                | –                                                                                                      |
| Launcher, Anfragen | –                                                                                                | Apps je Person, Requests-API (offen)                                                                                            | später                                                                                                                                                                                                                                                                                                                            | Office ruft die API im Namen der Person auf → **P7**                                                   |
| Betrieb            | Caddy, Docker Compose, Health `/api/health`, eine Instanz                                        | Ingress + Zertifikat, Health, Backups, Updates mit Rollback                                                                     | Manifest: `health.path: /api/health`, Ressourcen, `architectures: [amd64, arm64]`, Desktop-Downloads; in der Zelle aus: Caddy, Rspamd, Whisper, Setup-Token                                                                                                                                                                       | Office im Katalog und im Default-Set → **P6**                                                          |

## Phasen

Jede Phase wird einzeln committet, auf `main` ohne Push, nach den Regeln in `CLAUDE.md`.

1. **Manifest:** `cell.yaml` mit allen Zuordnungen oben. `mcp` und `context` fehlen mit Grund als
   Kommentar. Gate: gegen die CRD und die Go-Typen der Plattform validiert (im Scratch-Klon, nicht
   im Platform-Repo).
2. **Konfiguration:** `SMTP_USER`/`SMTP_PASSWORD` und das Datenbank-Passwort aus der Umgebung,
   Validierung in `config.ts`. Gate: die bestehenden Config- und Mailer-Tests haben neue Assertions
   (keine neuen `it`).
3. **Modell-Gateway:** Quelle „Plattform" in `integration-keys.ts`/`ai-providers.ts`, gesperrt in der
   Admin-Oberfläche, Workspace-Policy aus, Gateway-Fähigkeiten hinter Flags (Betas, `web_search`),
   429-Text. Gate: API-Test gegen einen Fake-Gateway (Bearer-Header, Basis-URL, Modellname, 429).
4. **Zellen-Modus der Oberfläche:** Was die Plattform liefert, zeigt die Einrichtungsseite als
   „von der Plattform" (bestehende `OIDC_MANAGED`-Zustände nutzen, keine neuen). Rspamd und rembg
   bleiben aus. Gate: Screenshot der Einrichtungsseite.
5. **MCP mit Zellen-Tokens:** `/api/mcp` nimmt im verwalteten Modus auch JWTs des Issuers an
   (JWKS, `aud`, `sub` → Konto). Gate: Auth-Test mit selbst signiertem JWKS.
6. **Aus, was fehlt:** In der Zelle (`OIDC_MANAGED` + Gateway) sind Sprache und Bilder
   ohne Schlüssel aus der Umgebung, Freistellen, LiveKit, MS/Google-Postfächer und -Kalender und
   Schlüssel-Eingabe in Office aus. Die
   Integrationsseite zeigt je Feature „kommt von der Plattform" oder „gibt es in dieser Zelle noch
   nicht". Gate: Screenshot und API-Test (Schlüssel anlegen wird abgelehnt).
7. **Doku:** `docs/self-hosting.md` bekam den Abschnitt „Auf eigen-platform" (seit 2026-12-18 weg: Office nur noch auf der Plattform); `docs/agent-notes.md`
   den Vertrag und was nach P1–P9 nachzuziehen ist.

Nach den Issues: mehrere Modelle (P2), Sprache aus der Zelle (P3), `mcp` ins Manifest (P4), Postfächer
automatisch verbunden (P5), Launcher (P7), Bilder mit zentralem Schlüssel (P8),
Freistellen und SFU (P9), Kontext.

## Abnahme

„Fertig" heißt: Office installiert sich aus `cell.yaml` auf einer Zelle, man meldet sich mit dem
Zellenkonto an, und KI, Systemmail und Calls laufen über die Plattform. Live prüfen geht erst mit
einem Image. Weil wir nicht pushen, gibt es dafür zwei Wege:

- **Lokal:** eigene Zelle mit `make cell-up` (k3d) im Scratch-Klon, das Office-Image lokal gebaut und
  in k3d importiert. Startet einen Cluster, darum nur nach deinem OK.
- **Ohne Zelle:** Manifest gegen CRD und Go-Typen validiert, Office-Tests grün. Im Bericht steht dann
  ehrlich „nicht live getestet".

## Stand (2026-12-10)

Issues: P1 = [#410](https://github.com/eigen-hq/eigen-platform/issues/410), P2 = #411, P3 = #412,
P4 = #413, P5 = #414, P6 = #415, P7 = #416, P8 = #417, P9 = #418, P10 = #585, P11 = #603, P12 = #604, P13 = #605, P14 = #606, P15 = #608, P16 = #684 (je
`https://github.com/eigen-hq/eigen-platform/issues/<Nummer>`).

Phasen 1 bis 7 umgesetzt und committet, nicht gepusht, **nicht live getestet** (Manifest gegen die
CRD per envtest validiert, Office-Tests grün). Abweichungen vom Plan:

- Schalter ist `EIGEN_PLATFORM=true` (setzt `cell.yaml`), nicht `OIDC_MANAGED` allein – eine
  verwaltete Installation mit eigenem Keycloak behält ihre Schlüssel.
- LiveKit kommt seit 2026-12-26 aus der Zelle (`needs.sfu`, P9 = #418).
- Phase 6 braucht kaum Code: Freistellen, LiveKit, Spamfilter, Sprache und MS/Google-Postfächer
  hängen an Umgebungsvariablen, die `cell.yaml` nicht setzt. Notizen in Anrufen gibt es
  nur mit Live-Sprache und KI.
- Phase 5 ist Vorarbeit: `mcp` steht erst nach #413 im Manifest.

## Issue-Entwürfe für eigen-hq/eigen-platform

Auf Englisch wie das Repo. Jedes beginnt mit dem Anwendungsfall, so wie es die `CLAUDE.md` der
Plattform verlangt, und nennt nur Lücken, die im Code nachgesehen sind.

- **P1 – Optional needs: mail and TURN should not block an install.** Today `ensureTurn` and
  `ensureMail` return a wait that stops the whole reconcile (`internal/controller/app_controller.go`
  ~620–641), so Eigen Office cannot run on a local cell, behind NAT or without the cell's own mail
  server. Office works without both (calls via mesh, invite links shown in the app instead of being
  mailed). Use case: an admin installs the office on a fresh cell; it should run at once and gain
  mail and TURN when the cell gets them. Proposal: `needs.mail`/`needs.turn` as `optional`, where
  the template values are empty and the status says what is missing.
- **P2 – Several models and keys per app.** An app declares one model and gets one key; that key
  gets the declared model for every name it asks for (`models.go` ~382–415, E-230). Office needs
  more than one: a strong model for the agent, a fast one for quick work (titles, sorting,
  autocomplete), later others per task. Use case: staff get answers in under a second where that
  matters, without paying for the big model everywhere; the admin sees and limits what each part of
  the office uses. Want: `needs.models` as a list (each model by name, reached under that name),
  and where useful several keys per app, each with its own budget and usage. Also to confirm on the
  Messages route: streaming, tool use, prompt caching, image and PDF input, `anthropic-beta`
  headers, the server-side `web_search` tool. Until then Office turns off what is not confirmed.
- **P3 – Speech for apps from the cell.** The cell runs a speech model and a voice, but only for
  people, at `/v0/transcriptions` and `/v0/speech`. Use case: staff dictate into Writer and Sender
  and have text read aloud, without the recording leaving the cell. Want: the same with the app's
  key, OpenAI-compatible (`/v1/audio/transcriptions`, `/v1/audio/speech`), and later live
  transcription (realtime) for words while speaking.
- **P4 – MCP gateway → apps with their own login: an identity the app can verify.** App targets
  get only a username header (`gateway.go` ~150–213, E-142). An `oidc` app is also reachable through
  its public ingress, where anyone can send that header, so Office must not trust it. Use case:
  someone asks their own assistant (via `mcp.<domain>`) to comment on a presentation or file a
  document, and Office acts as that person. Proposal: pass on a token exchanged for the app's
  client (RFC 8693, audience = app), which the app verifies against the cell's JWKS. Office will
  accept that already.
- **P5 – People's mailboxes for apps (Sender).** Use case: an employee opens Sender and their
  `<name>@<domain>` mailbox is simply there, without first creating an app password in the console
  and pasting it. Want: a way for an app with consent (`needs.mailboxes`?) to reach a person's
  mailbox (an app password issued for the app, OAUTHBEARER with the cell's tokens, or JMAP), plus
  template values for the IMAP/SMTP addresses an app pod reaches. To check: whether a pod reaches
  the cell's own 993/465 at all, since `needs.outbound` refuses the addresses of the cell's machines.
- **P6 – Eigen Office in the catalog and in the default set.** Backlog rows "Office UI as a catalog
  app" and "Default set". The manifest is `cell.yaml` in eigen-office; the catalog entry would be a
  copy with a digest per version.
- **P7 – Office calls the platform API on behalf of the signed-in person.** For the launcher (apps
  per person, "API running") and later the requests API. Office's token has Office as its audience,
  not `cell-api`. Want: token exchange or an audience so Office may call the API as that person,
  with only their rights.
- **P8 – Keys for external APIs, managed in the console.** Use case: the admin keeps every API key
  of the company in one place, the console, not in each app: in Office the image generation key
  (Black Forest Labs) for pictures; other
  apps have theirs. Today `needs.credentials` makes the install wait until each is entered (E-199).
  Want: credentials marked `optional` that do not block the install; the app starts without them
  and gets them (restart via `.credentials.version`) once the admin enters one; the console shows
  per app which keys it can use and which are set. Office reads it as env (`BFL_API_KEY`).
- **P9 – Two services the cell should run for Office: cutting out pictures and calls with many
  people.** Until now Office brought two extra programs with it: rembg, which cuts a person or object
  out of a photo with one click in Slider, and LiveKit, a call server needed once a call has more
  than about 8 people (below that browsers connect directly). By the rule "the platform runs every
  service", Office no longer starts them itself. Use case: a team of 20 meets in a call in Office; a
  marketing person cuts the product out of a photo for a slide. Want: the cell runs both (as building
  blocks, E-230) and gives the app their address and a key in the manifest, like the database
  (`needs.cutout`, `needs.sfu` or similar): rembg's HTTP API, LiveKit's server API plus the ports
  callers reach (TCP 7881, UDP 7882; TURN is already the cell's).
- **P10 – Every person who may open an app has an address** (2026-12-13, #585). Der Start-Admin
  `admin` hat keine E-Mail (`deploy/base/identity.yaml`), People erlaubt Leute ohne Adresse; Office
  lehnt deren Login ab („Keine E-Mail-Adresse erhalten“), SCIM lässt sie aus (`provision.go`).
  Entscheidung: Office bleibt bei der Adresse als Schlüssel (wie SCIM `userName`), die Plattform
  gibt jeder Person eine – die eigene aus People, sonst `<username>@<mail domain>` –, im Token und
  in SCIM. Office erfindet keine Adressen. Bis dahin: Adresse unter People, Bearbeiten.
- **P11 – Apps learn the company's name** (2026-12-14, #603). Die Zelle nennt Apps keinen
  Firmennamen; Office riet ihn aus der ersten Adresse, eine Gmail-Adresse gab den Workspace
  „Gmail“. Office: `COMPANY_NAME` benennt den Firmen-Workspace und er folgt ihm (Umbenennen dann
  abgelehnt); ohne ihn einmal aus der Domain geraten, nie aus Freemail („Firma“). `cell.yaml` setzt
  `COMPANY_NAME: '{{ .cell.company }}'`, sobald die Plattform den Platzhalter hat.
- **P12 – Aufgaben der Katalog-Apps im Aufgaben-Vertrag `tasks/1`** (2026-12-14,
  [#604](https://github.com/eigen-hq/eigen-platform/issues/604)). Von den Katalog-Apps deklariert nur
  `office` `mcp`; Vikunja (`projects`) und Forgejo (`issues`) bieten am Gateway nichts an. Wunsch: ein
  Plattform-Connector je App (wie `internal/connector` für Knowledge, E-479) bietet `tasks_list`,
  `tasks_update`, `tasks_create` in der Form aus `packages/shared/src/task-contract.ts`, als die Person.
- **P13 – `appTools` nach Aufgabe statt nach App-Name** (2026-12-14,
  [#605](https://github.com/eigen-hq/eigen-platform/issues/605)). `AppTools.App` nennt eine App; Office
  kann die Aufgaben-Apps einer Firma nicht vorab nennen. Wunsch: Grant nach Job (`projects`,
  `issues`) oder nach Vertrag, für heutige und künftige Apps. Danach trägt Office ihn in `cell.yaml`
  ein. Office liest Aufgaben anderer Apps über `appTools` schon in „Aufgaben“
  (`services/app-tasks.ts`); es fehlen nur Apps, die den Vertrag sprechen, und der Grant.
- **P14 – appTools placeholders always defined** (2026-12-14, #606). Office nutzt Tools anderer
  Apps der Zelle als die Person (`services/app-tools.ts`, `APP_TOOLS_URL`): Access-Token aus der
  Session (ein Refresh-Weg, gesperrt pro Session), Token-Exchange mit `cell-app-tools` ohne
  Audience, MCP ans Gateway; für Agenten als `cell:<app>` unter den Verbindungen, vorerst nur
  lesend. `{{ .auth.appTools.* }}` gibt es erst mit einer Freigabe, die nur die Zelle kennt –
  `cell.yaml` kann die Adresse erst setzen, wenn die Plattform sie immer nennt.
- **P15 – appTools: no app granted its own tools** (2026-12-14, #608). Heute nimmt die Plattform
  eine Freigabe einer App für sich selbst an, und das Gateway listet ihr dann ihre eigenen Tools.
  Wunsch: Selbst-Freigabe ablehnen, das Gateway lässt sie weg. Office lässt eigene Aufgaben, die
  so zurückkommen, schon weg (an der Adresse ihrer Links, `services/app-tasks.ts`).
- **P16 – Object storage that holds a company's files** (2026-12-15,
  [#684](https://github.com/eigen-hq/eigen-platform/issues/684)). Office ist bereit für `needs.bucket` (`S3_*`, `storage/stores.ts`), lässt ihn aber aus
  `cell.yaml`, bis die Zelle Platz dafür hat. Text:

  > **Use case.** A company runs Eigen Office in its cell as its file cloud: each employee gets
  > about a terabyte for files, their versions, recordings and presentations. The office keeps
  > them in its bucket (`needs.bucket`), not in a volume: a volume has a fixed size an admin grows
  > by approval, and every snapshot before a change and every restore test copies it whole. Office
  > is ready (S3, sealed before upload, moves its old volume over in the background) but keeps
  > `needs.bucket` out of its manifest until the cell's object storage can hold it.
  >
  > **Today** (looked up in the code):
  >
  > 1. One Garage for the whole cell, `--single-node`, `replication_factor = 1`, on one PVC
  >    `cell-s3` of `20Gi` (`deploy/base/bucket.yaml` lines 18 and 39, `internal/controller/bucket.go`
  >    364–420). Every app's bucket shares those 20 GiB and nothing grows the claim (E-383 grows
  >    `needs.volumes` and `needs.database` only). A full Garage fails every write of every app
  >    with a bucket.
  > 2. A backup stages the whole bucket on the node's disk: rclone syncs it into an emptyDir before
  >    restic runs (`withBucket`, `bucket.go` 427–434, its own ponytail). A 1 TB bucket needs 1 TB
  >    free on the machine the job runs on; a restore the same.
  > 3. The Storage page counts the apps' Longhorn volumes and databases (E-564), not buckets;
  >    "Storage by kind" in the backlog is open. Nobody sees what a bucket holds or how full Garage
  >    is.
  > 4. An app learns nothing about its room: no size in `needs.bucket`, no free space, no limit.
  >
  > **Wanted**
  >
  > - Garage's room grows like an app volume: an admin gives it more (or it follows the sizes the
  >   apps declare), and the disk warnings watch it. Later Garage on more than one machine
  >   (replication 2–3), on disks of its own, or an outside S3 (Hetzner Object Storage) as the
  >   cell's object storage, so terabytes do not sit on the machines' system disks.
  > - `needs.bucket` with an expected size (`bucket: {size: 1Ti}`), so the cell reserves and checks
  >   room as for volumes (capacity, E-357) and the install says when it lacks it.
  > - Backups of a bucket streamed (rclone straight into restic, or restic reading from S3)
  >   instead of staged on the node's disk; restore and restore test alike.
  > - The Storage page and the app's page show each bucket's size and growth, and Garage's fill.
  > - Nice to have: the bucket's size and limit as template values or through the API, so an app
  >   can show "x of y used".
  >
  > **Office side** (eigen-office): `S3_*` → `apps/api/src/storage/stores.ts`; the manifest lines
  > that turn it on are noted in `cell.yaml`. Nothing else is needed from Office.
- **P17 – Calendars and contacts of people's mailboxes for apps** (2026-12-25,
  [#1108](https://github.com/eigen-hq/eigen-platform/issues/1108); Office [#2](https://github.com/eigen-hq/eigen-office/issues/2),
  [#3](https://github.com/eigen-hq/eigen-office/issues/3)). Bis dahin baut Office nichts, das in
  einer Zelle laufen könnte. Text:

  > **Use case.** A company moves from Microsoft 365 or Google Workspace into its cell. People's
  > old events and contacts land in their mailbox on the cell's mail server. They open Eigen Office
  > and see them: the mailbox's calendars in Kalender, its address book under Kontakte and while
  > typing an address. An event or contact made in Office is on the phone, and the other way round.
  > No password, no setup, as with mail today (`needs.mailboxes`, E-446).
  >
  > **Today** (read in the code, main `6a3f21d`, Stalwart `9944df8`; not tried on a cell):
  >
  > 1. No address: `.mailboxes` gives `imapHost imapPort smtpHost smtpPort domain scope`
  >    (`api/v1alpha1/values.go`), nothing for CalDAV and CardDAV.
  > 2. No way there: the mail server's NetworkPolicy (`deploy/base/mail.yaml`) lets apps reach
  >    2525, 465 and 993. DAV is on 8080, which only the platform's own parts reach – rightly, as
  >    the management API is on it too.
  > 3. No right: Stalwart takes the person's token as `Authorization: Bearer` over HTTP, but holds
  >    it to its scopes. Tokens carry `urn:ietf:params:oauth:scope:mail` alone
  >    (`internal/keycloak/mailboxes.go`), and that one allows no DAV request; calendars and
  >    contacts have scopes of their own (`crates/common/src/auth/oauth/scope.rs`).
  > 4. No way for phones either: from outside, the mail server answers on 25, 465 and 993 only, and
  >    nothing in `deploy/` leads to its DAV. So a phone gets the mailbox's mail, not its calendars
  >    and contacts.
  >
  > **Wanted**
  >
  > - `.mailboxes.davUrl` (or one value each for CalDAV and CardDAV): the address inside the cell.
  > - A port or proxy apps may reach that serves `/dav/` and `/.well-known/caldav|carddav` only,
  >   never the management API.
  > - `urn:ietf:params:oauth:scope:calendars` and `urn:ietf:params:oauth:scope:contacts` in the
  >   tokens of people with a mailbox, beside the mail scope, for apps that declare the need.
  > - The same DAV paths from outside, over HTTPS at the mail server's name and with the mailbox's
  >   app password, so a phone's own calendar and contacts apps sync with the mailbox.
  > - Good to know for Office: whether the calendars and address books of shared mailboxes (E-573)
  >   appear under the person's own login as their mail does.
  >
  > **Office side** (eigen-office): it speaks CalDAV already (`services/calendar/remote.ts`, with a
  > password); with the address it signs in with the person's token instead. CardDAV is built then.
