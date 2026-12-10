# Plan: Eigen Office als App auf eigen-platform

Stand 2026-12-10. Ziel: Office läuft als App einer Zelle (eigen-platform) und bezieht alles, was die
Plattform liefert, von ihr: Konten, Datenbank, Speicher, Modelle, Systemmail, TURN, Backups. Office
bringt nur noch sich selbst mit. Am Platform-Repo ändern wir nichts. Wo ihr etwas fehlt, geht ein
Issue an eigen-hq/eigen-platform (Marcel).

Der Vertrag ist das App-Manifest der Plattform (`docs/app-manifest.md` dort). Office meldet unter
`needs.*`, was es braucht, und die Plattform füllt die Werte über Platzhalter in die Umgebung.
Office liefert das Manifest als `cell.yaml` im Repo-Wurzelordner (E-187: ein Deploy liest es) und als
Vorlage für den Katalog.

## Offene Frage zuerst

Für fünf Dinge hat die Plattform heute noch nichts: Sprache (Diktat, Vorlesen, Live-Transkript),
Bildgenerierung, Stockfotos (Unsplash/Pexels), Freistellen (rembg) und Zugriff auf die Postfächer
der Leute (Sender). Wie soll Office sich in der Zelle verhalten, bis es sie gibt?

- **A (Empfehlung):** Brücke. Der Admin kann wie heute eigene Schlüssel in Office eintragen (unter
  Einrichtung → Integrationen). Modelle für Text kommen immer vom Gateway, der Admin kann sie nicht
  ändern. Sobald die Plattform ein Feature liefert, übernimmt sie es, und das Feld verschwindet.
- **B:** streng. Was die Plattform nicht liefert, gibt es in der Zelle nicht, bis ihr Issue umgesetzt ist.

## Abgleich

| Bereich | Office heute | Plattform liefert | Office-Änderung | Lücke |
| --- | --- | --- | --- | --- |
| Konten | Setup-Token, MS/Google/OIDC, Passkeys; `OIDC_MANAGED` gebaut, nie gegen echtes Keycloak getestet | `auth.mode: oidc`, Gruppen-Claim mit kurzen Namen, `backchannelLogout`, `provisioning.scim`, `firstSignIn: cell` | nur Manifest: Redirect `/api/auth/oidc/callback`, Back-Channel `/api/auth/oidc/backchannel-logout`, SCIM `/api/scim/v2` mit Secret `scim`, `OIDC_ADMIN_GROUP=cell-admins` | – (Vertrag passt laut Code: SCIM-Filter `externalId eq`, Seiten, `active`; Gruppen `full.path: false`) |
| Datenbank | PGlite oder `DATABASE_URL` | `needs.database: postgres`, Secret mit `username`/`password` | `DATABASE_URL` ohne Passwort im Text bauen, Passwort aus `PGPASSWORD` (Sonderzeichen) – prüfen, ob postgres-js es nimmt, sonst kleiner Zusatz in `db/client.ts` | – |
| Dateien | `/data` (Blobs, Medien, `secret`, `data-key`) | `needs.volumes` (gesichert, wiederhergestellt) | nur Manifest: Volume `data` auf `/data` | – |
| Schlüssel | `OFFICE_SECRET`, `OFFICE_DATA_KEY` als Dateien in `/data` | `needs.secrets` (48 Hex) | **keine**: generierte Secrets kommen beim Restore in eine neue Zelle nicht zurück, die Dateien im Volume schon. Beide bleiben Dateien | – |
| Systemmail | `SMTP_URL`, `MAIL_FROM` | `needs.mail`: Port 2525 ohne TLS, AUTH LOGIN, Login = volle Adresse, Absender fest | `SMTP_USER`/`SMTP_PASSWORD` neben `SMTP_URL` (das `@` im Login gehört nicht roh in eine URL); Absender immer `.mail.from`, Antworten über Reply-To | Mail blockiert die Installation auf Zellen ohne eigenen Mailserver → **P1** |
| KI (Text) | Schlüssel in DB (Instanz/Workspace), Anthropic-SDK ohne `baseURL`, Sonnet + Haiku | `needs.models`: Anthropic-Messages- und OpenAI-Adresse, Key als `Authorization: Bearer`, ein Modell je App, Stundenlimit je App | neue Quelle „Plattform": `AI_GATEWAY_URL`, `AI_GATEWAY_OPENAI_URL`, `AI_GATEWAY_KEY`, `AI_GATEWAY_MODEL`; Anthropic-Client mit `baseURL` + `authToken`; in der Admin-Oberfläche fest und ohne Bearbeiten; eigene Workspace-Schlüssel aus; Tool-Search und serverseitiges `web_search` hinter dem Gateway aus; 429 → klare Meldung | ein Modell für jeden Namen → **P2** |
| Sprache | Mistral (STT, TTS, Live über `wss` aus dem Browser), Whisper selbst gehostet | Sprachmodell und Stimme in der Zelle, aber nur `/v0/transcriptions`, `/v0/speech` für Leute (Admins), nicht für App-Keys | je nach Antwort A/B | **P3** |
| Bilder | Black Forest Labs | – | je nach Antwort A/B | **P4** |
| Stockfotos | Unsplash/Pexels-Schlüssel | – (`needs.credentials` blockiert die Installation, bis jemand einträgt) | bleiben Office-Einstellung (Inhaltsquelle, keine Infrastruktur) | – |
| Freistellen | rembg-Container | `source.image.containers` | später als zweiter Container im Pod, falls gewollt | – |
| Calls | Mesh + `CALL_ICE_SERVERS`/`CALL_TURN_SECRET`, LiveKit optional | `needs.turn` mit `.turn.iceServers` und Secret `secret` | nur Manifest; LiveKit erst später (Container + `access.ports` + `access.hosts`) | TURN blockiert die Installation auf lokalen/NAT-Zellen → **P1** |
| Sender | IMAP/SMTP je Person, MS/Google-OAuth, Rspamd | Postfächer der Leute auf Stalwart (IMAP 993, SMTP 465, App-Passwort) | `needs.outbound` 993/465/587 für fremde Anbieter; Rspamd in der Zelle aus (Stalwart filtert); Brücke je nach Antwort: Firmenpostfach-Vorlage aus der Umgebung, die Person trägt ein App-Passwort ein | App-Zugriff auf Postfächer der Leute → **P6** |
| MCP | `/api/mcp`, eigenes OAuth, nur Bearer | Gateway `mcp.<domain>`; gibt der App kein Token, nur einen Benutzernamen-Header | Office prüft in der Zelle Zugriffstokens des Zellen-Issuers mit Audience = Office-Client (Standard, unabhängig von Marcels Wahl). `mcp` erst ins Manifest, wenn **P5** da ist; einem Header vertraut Office nie (die öffentliche Ingress-Route nimmt ihn auch an) | **P5** |
| Kontext | – | `needs.context` (E-239) | später, deine Entscheidung: Office verschlüsselt Inhalte im Ruhezustand, der Index bekäme Klartext | – |
| Launcher, Anfragen | – | Apps je Person, Requests-API (offen) | später | Office ruft die API im Namen der Person auf → **P8** |
| Betrieb | Caddy, Docker Compose, Health `/api/health`, eine Instanz | Ingress + Zertifikat, Health, Backups, Updates mit Rollback | Manifest: `health.path: /api/health`, Ressourcen, `architectures: [amd64, arm64]`, Desktop-Downloads; in der Zelle aus: Caddy, Rspamd, Whisper, Stripe/Demo, Setup-Token | Office im Katalog und im Default-Set → **P7** |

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
   „von der Plattform" (bestehende `OIDC_MANAGED`-Zustände nutzen, keine neuen). Rspamd, rembg,
   Stripe und Demo bleiben aus. Gate: Screenshot der Einrichtungsseite.
5. **MCP mit Zellen-Tokens:** `/api/mcp` nimmt im verwalteten Modus auch JWTs des Issuers an
   (JWKS, `aud`, `sub` → Konto). Gate: Auth-Test mit selbst signiertem JWKS.
6. **Brücken (nur bei A):** Sprache, Bilder und Firmenpostfach-Vorlage. Danach `MailHostBlocked`
   für die Postfach-Adresse der Zelle prüfen.
7. **Doku:** `docs/self-hosting.md` bekommt den Abschnitt „Auf eigen-platform"; `docs/agent-notes.md`
   den Vertrag und was nach P1–P8 nachzuziehen ist.

Nach den Issues: `mcp` ins Manifest (P5), Haiku als zweites Modell (P2), Sprache und Bilder über das
Gateway (P3/P4), Postfächer automatisch verbunden (P6), Launcher (P8), LiveKit, Kontext.

## Abnahme

„Fertig" heißt: Office installiert sich aus `cell.yaml` auf einer Zelle, man meldet sich mit dem
Zellenkonto an, und KI, Systemmail und Calls laufen über die Plattform. Live prüfen geht erst mit
einem Image. Weil wir nicht pushen, gibt es dafür zwei Wege:

- **Lokal:** eigene Zelle mit `make cell-up` (k3d) im Scratch-Klon, das Office-Image lokal gebaut und
  in k3d importiert. Startet einen Cluster, darum nur nach deinem OK.
- **Ohne Zelle:** Manifest gegen CRD und Go-Typen validiert, Office-Tests grün. Im Bericht steht dann
  ehrlich „nicht live getestet".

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
- **P2 – More than one model per app.** An app key gets the declared model for every name it asks
  for (`models.go` ~382–415, E-230). Office uses a strong model for the agent and a fast one for
  quick work (titles, sorting, autocomplete). Use case: staff get answers in under a second where
  that matters, without paying for the big model. Also to confirm on the Messages route: streaming,
  tool use, prompt caching, image and PDF input, `anthropic-beta` headers, the server-side
  `web_search` tool. Until then Office turns off what is not confirmed.
- **P3 – Speech for apps through the model gateway.** The cell's speech model and voice are only at
  `/v0/transcriptions` and `/v0/speech`, for people. Use case: staff dictate into Writer and Sender
  and have text read aloud, without the recording leaving the cell. Want:
  `/v1/audio/transcriptions` and `/v1/audio/speech` (OpenAI-compatible) with the app key, and later
  live transcription (realtime) for words while speaking.
- **P4 – Image generation for apps.** Use case: in Slider people ask for a picture for a slide.
  Want: `/v1/images/generations` (and `edits`) through the gateway, provider set by the admin.
- **P5 – MCP gateway → apps with their own login: an identity the app can verify.** App targets
  get only a username header (`gateway.go` ~150–213, E-142). An `oidc` app is also reachable through
  its public ingress, where anyone can send that header, so Office must not trust it. Use case:
  someone asks their own assistant (via `mcp.<domain>`) to comment on a presentation or file a
  document, and Office acts as that person. Proposal: pass on a token exchanged for the app's
  client (RFC 8693, audience = app), which the app verifies against the cell's JWKS. Office will
  accept that already.
- **P6 – People's mailboxes for apps (Sender).** Use case: an employee opens Sender and their
  `<name>@<domain>` mailbox is simply there, without first creating an app password in the console
  and pasting it. Want: a way for an app with consent (`needs.mailboxes`?) to reach a person's
  mailbox (an app password issued for the app, OAUTHBEARER with the cell's tokens, or JMAP), plus
  template values for the IMAP/SMTP addresses an app pod reaches. To check: whether a pod reaches
  the cell's own 993/465 at all, since `needs.outbound` refuses the addresses of the cell's machines.
- **P7 – Eigen Office in the catalog and in the default set.** Backlog rows "Office UI as a catalog
  app" and "Default set". The manifest is `cell.yaml` in eigen-office; the catalog entry would be a
  copy with a digest per version.
- **P8 – Office calls the platform API on behalf of the signed-in person.** For the launcher (apps
  per person, "API running") and later the requests API. Office's token has Office as its audience,
  not `cell-api`. Want: token exchange or an audience so Office may call the API as that person,
  with only their rights.
