# Agent notes – tested facts the code does not show

Each fact was measured (macOS); don't build around it without a new measurement.
Rules: [`CLAUDE.md`](../CLAUDE.md); invariants: [`do-not-break.md`](do-not-break.md).

## Migrations

- No users yet (2026-11-30): all data is test data. Schema changes need not keep old rows,
  history or versions – drop or reset instead of writing data migrations. Plan:
  `docs/plan-eigenes-format.md` (E8).
- Drizzle applies only migrations whose journal `when` is greater than the last applied one.
  Hand-written entries use future day steps (0130 = 1796040000000, +86400000 each); a generated
  entry gets the real clock and lands _before_ them – tests (fresh DB) pass, existing databases
  silently skip it (0132/0133 did). After `drizzle-kit generate`, set `when` = previous + 86400000.
  0126/0160/0171/0172 slipped so too; `0173_repair_skipped` adds what they missed where it is
  missing (a DO block / IF NOT EXISTS). Check: `python3` over the journal, each `when` > the last.
- The dev API (`bun --watch`) does not restart on `touch`; change a file's content. Check what an
  existing DB has: copy `apps/api/.data/db` to scratch, open the copy with PGlite (never the live one).
- The demo mailbox „Demo“ (247 mails, `.invalid` servers, nothing syncs) is in the repo:
  `apps/api/seed/demo-mailbox/` (`mails.json`, attachments in `files/`), put in by
  `bun run --cwd apps/api seed:mail [-- --workspace <id|name>]` – API stopped, again on a filled one adds
  nothing. Failed sends are left out. New test mails: add them to `mails.json`, not only to the DB.
- Demo to-dos (area „Website-Relaunch“ – sub-tasks, two in the „Eingang“ from Lena and Max,
  comments, history, days for the timeline – and a few of one's own, dates from today):
  `bun run --cwd apps/api seed:todos [-- --workspace <id|name>]` – API stopped, joins the demo
  people it needs, again adds nothing (by title in its place; titles are sealed, so it compares
  what `listTodos` reads, not the column).
- Demo conversations (the colleagues' chats, a group, the areas' own – and who is in which area):
  `bun run --cwd apps/api seed:chats [-- --workspace <id|name>]` – API stopped, again adds nothing. Written
  straight into the tables (`postMessage` would send Web Push), in the past, a conversation numbered anew by time.
- Writing the live DB (test data, e.g. the demo mailbox, whose `.invalid` server has no IMAP): stop
  the API and wait until no `src/server.ts` process is left – port 8787 frees before PGlite has
  closed, and a write in that gap was half lost (a thread row without its mails, a broken index on
  `mail_messages`; `reindex table` repaired it). Then write, then start it again. The desktop app's
  `preview_stop` may end only the shell and leave the API running (2026-12-23: `preview_start` then
  put a second one on 8788 beside it, on the same data – a broken index on `pg_attribute`, the next
  migration refused): look with `pgrep -fl src/server.ts` after it, before any start.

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

- An installation is one organisation with one workspace, the company workspace
  (`instance_settings.managed_workspace_id`); smaller groups are areas. Someone in several
  organisations switches between their addresses (a switcher across installations is a later
  feature), never between workspaces of one installation.
- Nobody founds, joins or leaves it: the platform's first login makes it, every login puts the
  person in (`services/managed-accounts.ts` `joinCompany`); under `AUTH_DEV_LOGIN` the owner lands
  there too (`devOwnerCompany`). `instance-gate.ts` refuses deleting it and leaving or removing
  members (`managed_login`). `withoutWorkspace` (`test/helpers.ts`) has no caller left.
- Gone in the web app: the header's workspace switcher, „Neuer Workspace“, „Workspace
  wechseln“ in the command panel, workspace selects (Nutzung), the dashboard's workspace figures. The data
  model stays keyed by `workspaceId` (`/w/:id`, desktop cloud-sync, the macOS drive) – an older
  install's extra workspaces stay readable.
- No plans, limits or payment (2026-12-15, the user's call): the hosted demo's free/paid plans,
  Stripe, the paying admin, downgrade grace, `OFFICE_DEMO`/`PLAN_FREE_*`/`STRIPE_*` and the
  „Sperrmodus“ are gone – every installation is unlimited. `Workspace.usage` holds plain numbers
  (`services/workspaces/usage.ts`). Their columns and
  `stripe_events` went with 0240.

## Accounts run by the platform – `OIDC_MANAGED` (2026-12-08, the user's call)

- Office runs server-side only behind eigen-platform (2026-12-18, the user's call): no standalone
  server, self-hosting means self-hosting the platform. Dev may move onto a local cell later
  (the user: dev as close to the real thing as possible); until then localhost runs on
  `AUTH_DEV_LOGIN`. Gone with it: login by mail link, passkeys, registration, Microsoft/Google
  sign-in and every Microsoft/Google connection (mailboxes, calendars, OneDrive), workspace SSO,
  founding workspaces, invites and joining (link, domain), more accounts per browser, deleting or
  blocking accounts, data requests, the sweep of unused accounts; env `SIGNUP`, `SIGNUP_DOMAINS`,
  `DELETE_UNUSED`, `INVITE_RATE_LIMIT`, `MS_*`, `GOOGLE_*`, `GOOGLE_MAILBOXES`; `docs/self-hosting.md`,
  `deploy/proxy`, `docker-compose.shared-proxy.yml` and `docker-compose.image.yml`; then the whole
  server chain of our own (deploy.yml, `deploy/`: compose, Caddy, LiveKit, Rspamd, Whisper, website –
  in git history before its deletion). Stays: IMAP/SMTP
  with password, the cell's mailboxes (`CELL_MAIL_*`), CalDAV/ICS, the desktop app.
- Accounts, admins, how long a sign-in lasts and who exists belong to the platform's OIDC
  provider (Keycloak realm `cell`, admin group `cell-admins`); what the platform brings is not
  rebuilt here. Env, all or none: `OIDC_MANAGED=true`, `OIDC_ISSUER`, `OIDC_CLIENT_ID`,
  `OIDC_CLIENT_SECRET`, `OIDC_ADMIN_GROUP` (optional `OIDC_LABEL`, `OIDC_SCOPES`, `SCIM_TOKEN` ≥ 32,
  `COMPANY_NAME`). Without them `config.ts` throws at start unless the dev login is on (not in
  production, except the desktop app); with them the dev login is off by default.
- Platform contract (what eigen-platform's manifest has to give the client): redirect
  `/api/auth/oidc/callback`, post-logout `/login?abgemeldet=1`, back-channel logout
  `/api/auth/oidc/backchannel-logout` (signed `logout_token`, `sid` or `sub`), the `groups` claim
  in the ID token (short names; a leading `/` is stripped), plain refresh tokens bound to the SSO
  session – never `offline_access` (an offline token outlives a logout there, so the 5-minute
  check would never hear `invalid_grant`). SCIM
  base `/api/scim/v2` (Users only, Bearer `SCIM_TOKEN`, `externalId` = the provider's `sub`, an
  e-mail required; `active:false`/`DELETE` retire, data stays). The same `externalId` is the same
  person, another one always another person, though the address is the same: `DELETE` keeps the
  subject (`user_identities` `oidc_gone`) and frees the address (`…@removed.invalid`, shown as
  none); only that subject gets the account back, by SCIM. SCIM carries no groups – admin
  comes from the token alone.
- Refusals server-side: `instance-gate.ts` (above), `assertCompanyRoleChange` (nobody made or
  unmade admin by hand), `assertCompanyRename`, `assertOwnName` (`PATCH /me` name), code
  `managed_login`. The routes of the removed features are gone, not refused.
- Left for a later migration with the API stopped – no feature behind them any more, but code still
  touches most, so that goes first: `passkeys`, `google_connections`, `microsoft_connections`,
  `nextcloud_connections` (export, retention, `retired-connections.ts`); `workspace_invites`
  (export, retention, `members.ts` revokes a leaver's open ones); `mail_accounts`'
  `auth` values `microsoft`/`google` (`retireMailOAuth` marks such mailboxes signed out
  once at start, their mails stay, never read again);
  `workspaces.join_domain` (nothing writes it; `mail-logos.ts` still
  reads it) and `audience_pending`;
  `users.inactivity_notices`/`inactivity_notice_at`;
  `users.is_instance_admin` (the admin API went 2026-12-26: logins still set it, only the export
  reads it);
  with the „Hintergrundbild“ (the old page covers, Unsplash/Pexels, gone 2026-12-18; a page's „Bild“
  now is something else, below) also left: `cover:` lines in pages' front matter (read as front matter, shown
  nowhere, `write_page` keeps them), the own pictures uploaded for it (`app: 'pages'`, `of` a
  page or `head:<key>`, never among the files) and `integration_keys` rows of kind `photos`
  (nothing reads them; `platform-photos` goes at the next `syncPlatformKeys`).
- With the integrations settings (gone 2026-12-19, below) also left: `integration_keys` rows of a
  workspace (`workspace_id` set – nothing reads them), `instance_settings` `INTEGRATION_POLICY`.
- `groupsOf` returns `null` for a token without `groups` – never „in no group“: a client without
  the mapper would demote every admin. Roles change only on a token that has the claim.
- Keycloak marks accounts it created `email_verified: false`; managed trusts the provider's address
  anyway (`signInWithIdentity`) and attaches to an existing account of that address – only one the
  provider never knew: with another `sub` on it the login is refused (`account_blocked`).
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

- A release: raise the version in `cell.yaml` **before** the tag – v0.1.25 was tagged without and has no image. `bun run release` (docs/testing.md) checks it.

Office is an app of eigen-platform: `cell.yaml` (an `App` of `cell.internal/v1alpha1`) declares
what it needs, the platform gives it as environment. Plan and the issue texts:
`docs/plan-platform.md`. Not tested live on a cell – validated against the CRD (envtest dry run in
a scratch clone) plus Office's tests.

- **The rule:** whatever needs a running service (Postgres, mail, TURN, speech, SFU, spam
  filter) and every key (models and external APIs) comes from the platform. External APIs as
  product features (link previews, MCP connections, IMAP at other providers)
  stay in Office. What the platform does not give yet is off in a cell – no fallback in Office.
- **Keys:** with `EIGEN_PLATFORM` the instance's keys are `platform-<kind>` rows, written at each
  start by `syncPlatformKeys` (`services/platform-keys.ts`) from the environment; every other key
  is set inactive, kept. `effectiveKey` reads only those.
- **No integrations settings (2026-12-19, the user's call):** Office runs only behind the
  platform, which keeps every key and picks the models – nothing in Office adds, changes, removes
  or picks a key, a model or a rule (the tabs „KI“/„Sprache“/„Bilder“, `/instance/integrations*`,
  `/workspaces/:id/integrations*` are gone). `effectiveKey(deps, kind)` (`integration-keys.ts`) is
  the same for every workspace: on the platform its key, off it (dev) the instance's active key,
  which `importEnvKeys` takes over from `.env` (`ANTHROPIC_API_KEY`, `MISTRAL_API_KEY` → speech,
  voice and the adopted live key, `BFL_API_KEY`, `SPEECH_URL`). A workspace's own keys are never
  read. A missing kind is a plain statement („In diesem Workspace gibt es keine KI.“). What stays
  the workspace's: how its agents look, the section „KI“ of its settings (`AiSection.tsx`, admins
  change it). The AI has no name of its own – „KI“ everywhere (`AI_NAME`; the user, 2026-12-23:
  `/workspaces/:id/ai` is gone, `workspaces.ai_name` no longer read).
  Tests put an AI key in with `addInstanceAiKey` (`test/helpers.ts`) – not via
  `config.anthropicApiKey`: `importedEnvKeys` is per process, a value repeated in a later test's
  database is never taken over.
  `markKeyRefused` never marks a platform key – nothing in Office could clear it. Started off the platform, its `platform-*` rows are deleted; own keys stay inactive until an
  admin turns one on again.
- **AI features are built anew, one by one** (the user, 2026-12-25; no switch, no variable for it). The
  first (2026-12-28): „Als Aufgabe festlegen“ in a message's menu (`services/message-todo.ts`,
  `useMessageTodo`) – a to-do in the „Eingang“ of who chose it, their own, its author the message's
  sender (`createTodo`'s `by.from`), `source` `{ kind: 'message' }` linking the message. It is there at
  once under the message's words; the quick model then gives title and sub-tasks (only for several
  things asked), nothing where there is no AI. Declined, one's own is dropped, never given back
  (`declinedTo`). Not in chats with agents. A test's AI goes in with `createTestContext({ aiFetch })`:
  set on `ctx.deps` later it does nothing and the real service is asked.
  What went with the old ones: answers and work of the agents,
  the AI in chats, mail, calendar, to-dos, pages, files, calls, videos and pictures, and every job of
  theirs in the background. The last commit with all of it is `9f985ce21` (`git show
9f985ce21:apps/api/src/services/tool-chat.ts`). What stays: `integration-keys.ts` – `workspaceAiConnection(deps, workspaceId, role)`
  (`default`, `create`, `quick`), `workspaceSpeechConnection`, `workspaceVoiceConnection`,
  `workspaceLiveConnection`, `workspaceImageConnection` – and `ai-providers.ts`, which asks with them
  (`runTurn`, `runToolCall`, `transcribe`, `generateImage` …); mostly without a caller until something
  new comes. The tables and what is in them stay too; old messages of agents and the AI are shown.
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
  for a burst (`forgetSigningKeys`) – anyone can send one. It is the only way in (the user,
  2026-12-22): Office's own OAuth, tokens, `/verbinden` and „KI-Apps“ in the account are gone.
- **After the issues** (eigen-platform):
  - #410 optional needs → nothing in Office; mail and TURN stop blocking installs.
  - #411 several models → done (PR #425): three names in `cell.yaml`, one per role (above).
  - #412 speech → done (PR #425): `needs.speech` in `cell.yaml`, `AI_GATEWAY_SPEECH_MODEL`
    (`.speech.transcriptionModel`) → `platform-speech` and `platform-voice` keys on the gateway's
    address and key (`gateway: true`). No `live` (the cell
    has no realtime transcription), so no call notes and no agent voice in calls; its text to speech
    (`/audio/speech`, WAV, Thorsten) stays unused until calls can speak without `live`.
  - #683 realtime transcription, streaming speech, image and video generation → a `live` key from
    the gateway (voice mode and call agents on the cell), an `images` key instead of
    `BFL_API_KEY`; video the first feature on it.
  - #413 MCP identity → done: `mcp: {path: /api/mcp}` and `MCP_TOKEN_CLIENT` (the gateway's
    client) are in `cell.yaml`.
  - #414 mailboxes → done: `needs.mailboxes` in `cell.yaml`, `CELL_MAIL_*` → `config.cellMailboxes`.
    `ensureCellMailbox` (on listing mailboxes) adds `<preferred_username>@<domain>` with `auth: 'cell'`
    once the person's access token (`personAccessToken`, no exchange) carries the scope
    `urn:ietf:params:oauth:scope:mail` and audience `cell-mail`; `loginFor` signs in with that token
    (XOAUTH2) on the configured host, `internal` past the public-address guard. No browser sign-in →
    `MailSignInNeeded` with `CELL_MAIL_AWAY`, quiet. Cannot be removed, no calendars. On a
    cell without its own mail server the office runs without (`needs.optional`, E-987; every
    `CELL_MAIL_*` empty → `cellMailboxes: null`). Works on the real cell (2026-12-16, 0.1.9): `robert` signed in in the browser, Sender
    had `robert@eigen-platform.com` by itself. Only people an admin made a mailbox for (console →
    Mail → Mailboxes; the platform's role `cell-mailbox`) get the scope: the start admin `admin`
    has none, so nothing appears for them, silently. The address „known to apps“ on a person's
    console card is not a mailbox. Shared mailboxes (eigen-platform E-573, #686): an admin lets a
    person read `contact@…`; the server lists it in the IMAP shared namespace of the person's own
    login (`Shared Folders/contact@…/INBOX`). `ensureSharedMailboxes` asks `sharedOf` (namespace
    prefixes, addresses right below) and adds each as its own `auth: 'cell'` row with `address`
    the shared one and `username` the person's; `loginFor` then sets `shared`, `scopedFolders`
    reads only its folders (roles by name, the namespace has no special use) and puts sent mail
    into its Gesendet; archiving makes its „Archiv“ under its root where it has none
    (`newFolderPath`; Stalwart allows that to members, else the refusal is shown), „Später“ is not
    made there; one's own mailbox skips the shared namespaces. Access gone → the row goes.
    Testing: `ensureCellMailbox` looks once per person and
    workspace per 10 minutes (`CELL_LOOK_MS`, in memory, set before the token check), so a
    re-sign-in shows only after that. A person without an outside address is invited with a
    one-time password the console shows the admin once (Team → person → „Send again“).
  - #415 catalog, #416 API on behalf of the person → manifest/launcher only.
  - #417 optional external API keys → declare BFL in `cell.yaml` (`needs.credentials`), it
    arrives as `BFL_API_KEY`.
  - #418 LiveKit → `needs.sfu` (E-448): the cell runs one for the office, `LIVEKIT_*` from `.sfu.*`
    and its Secret (`apiKey`, `apiSecret`), webhook at `needs.sfu.webhookPath`. It cannot be optional,
    and it runs on a cell without an address too, where nobody reaches its media – so `sfuFrom` wants
    `CELL_ADDRESS` (`.cell.address`) with `EIGEN_PLATFORM`, else the mesh. Behind a router the cell's
    TURN has to carry callers, or its two media ports are forwarded. Adding the need waits for an
    admin's approval (it opens ports). A copy of the app gets every value empty: the mesh.
- **Malware scan (2026-12-25, eigen-office#4, eigen-platform E-470):** `needs.malwareScan` →
  `MALWARE_SCAN_URL` (`icap://…:1344/scan`, `config.malwareScanUrl`; unset: nothing is checked).
  `services/malware-scan.ts` sends every file from people past the scanner before it is encrypted
  and kept: `scanned` inside `storeUpload` (whole, tus, new versions, a mail's file put into Cloud,
  an assistant's file) – the stream ends only once the answer is „clean“, so a refused file leaves
  no blob and no row; `assertClean` for a message's files, a mail's uploads and the logo. New way
  in for files → through one of the two. Not checked: what Office draws or writes itself (pictures
  of people, page text as it is typed), copies of files already in (`checked: true`), mails as an
  outside mailbox brings them. A find: 422 `malware_found`; scanner away or 500: 503, not taken –
  a tus upload stays for another „finish“, the Mac's drive tries again. The quarantine names the
  file from the request's path and the person from `X-Client-Username` (`providerUsername`: the
  latest sign-in's ID token, else the address). Only the first 100 MiB go over, as the scanner
  looks at no more. Our own ICAP client: npm has none that is kept up. **Bun 1.3.14:** a peer that
  hangs up is told by `end` alone – no `close`, no `error`, no callback of the pending `write`; a
  client that waits for those hangs for good, and vitest (Node) does not show it. Tested against
  `test/fake-scanner.ts`, not against the platform's scanner.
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
    share the volume. Below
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
    (`MEDIA_DIR` may hold other things). Done →
    `instance_settings` `__blobs_in_bucket` = `v1`; a file that failed is tried on the next start.
    The folder's files are never deleted: a rolled-back update starts on them and the volume
    cannot shrink. The fallback read stays for good – but a key the old version rewrote after a
    rollback (`page.yjs`) reads as the bucket's older copy.
  - A range read decrypts from byte 0 (`EncryptedBlobStorage`), so seeking in a large file pulls
    the object from its start – from the bucket over the network.
  - Still on the volume: uploads in progress (`/data/tmp/cloud-uploads`, tus) – a file larger than
    the volume's free room cannot be uploaded.

## The web app's build – what a page loads (2026-12-25)

- `sideEffects` in `apps/web`, `packages/shared` and `packages/mail-parts` (`package.json`) lets the build leave out what a
  page does not use of a feature's `index.ts`; without it whoever took one name from `@/features/chat` got all of it. A module
  that only does something as it is imported (`import './x'`, a registration at its top) must be listed there, else it is
  gone in the built app only – neither the dev server nor vitest shows it, `bun run e2e:bundle` does.
- The start file's size says little: smaller, the pages fetched the same code in 70 pieces and came no sooner. Measure
  what a page loads and when it stands, in the built app, with the network and the CPU held back.
- `codeSplitting` (`vite.config.ts`): what 12 pages or more share lies in `framework`, `libraries`, `common`.
- Code fetched ahead waits for the page (`lib/when-idle.ts`): a page waiting for its own code counts as idle.
- The heads' pictures come ahead too and are **held** (`useCoversAhead`): one no one holds is asked about again, and the page
  stood without it meanwhile. Built app, WebKit, 80 ms a picture: a page change asks for none (before: 2, up to 270 ms). A new
  kind of cover: add it there. `decoding="sync"` changed no painted frame. `/covers` go out with `stale-while-revalidate`
  (`http/static.ts`): a redrawn one shows the time after next.
- The code of Cloud's pages comes ahead, one after the other, once Cloud stands (`loadPagesAhead`, `app/router.tsx`).
- `/assets` go out as the build's `.br` (`http/static.ts`), else gzip per request.
- Measured at 9 Mbit/s, 60 ms, CPU ÷ 4, largest paint before → after: Aufgaben 2.74 → 2.11 s, Team 2.43 → 2.10 s, Post 2.74 → 2.5 s.
- Left alone: Phosphor's weights we do not use (45 kB gzip) – cut out, one used later would be missing in the built app only.

## Without a connection (2026-12-28)

Five parts, all per account and gone with a sign-out (`forgetOffline`; a session that merely ended keeps
what was not sent):

- **The app itself**: the service worker (`public/sw.js`, not in dev) – shell, code, `/me`, members.
  First visit after installing the worker: opens offline only from the second load on.
- **Pages** (`lib/kept-pages.ts`, `features/pages/lib/{page-store,collab}.ts`): each opened page's Yjs
  document in an IndexedDB of its own (`y-indexeddb`), the name carries the lineage, so two lineages never
  mix. Read first, the server is asked for the rest; out of reach (stream error, failed sync, 3 s) the copy is
  shown and typed on. Updates whose origin is an `IndexeddbPersistence` are no typing – counted as such,
  every opened page would be sent back. `unsent` in `localStorage` says something waits; without the page
  open `sendKeptPages` sends it. The browser writes a few ms late: a reload in the same moment loses the
  last keys.
- **What was seen** (`lib/kept-reads.ts`, `app/query-client.ts` `keptForOffline`): each answer of the queries in
  `KEPT_READS`, a second after its last change (live events too, so not in the worker). Only shown when the
  server is out of reach (0, 408, 502–504) and nothing is held; asked again at the first real answer. A new
  query root is not kept until it is named there. 30 days.
- **What was sent** (`lib/api/unsent.ts`, `lib/kept-unsent.ts`): everything one changes, but for „Only online“ below. TanStack
  mutations in one `scope` per conversation / workspace, each beside it in `localStorage` until answered. A tab
  sends its own, holding a Web Lock; whoever gets the lock takes over a closed tab's. Lists come from the
  server with what waits laid over them (`withUnsent`). The app makes the ids (`chatSendSchema`,
  `todoCreateSchema`), so one sent twice is there once. New kinds: `unsentKind`, and the server must take a repeat.
  - Edits, reactions, pins and deletions of messages go in the conversation's scope, after the message itself.
    One still waiting is changed or taken back before it goes (`changeUnsent`, `withdrawUnsent`; not while its
    request is on its way, `flying`).
  - `tried` on an entry: sent before, its answer lost – the server may have it. Changing it here alone does nothing
    then: an edit goes behind it (`maybeSent`), a deletion is sent as well, a mail is taken out of the server's outbox
    first (`takeBackUnsent`; without a connection that is refused, never guessed).
  - A file refused (`keepsRefused` with `fileOf`) keeps its bytes; what names it is not sent without it, and sent
    again takes it along (`refusedFiles`). A 503 without the API's JSON is the proxy's (`ApiError.fromProxy`): out of reach.
  - Mails (`mail-reply`, `mail-new` in `lib/api/mail.ts`; `newMailId` in the schemas) stand in „Postausgang“,
    „Rückgängig“ gives them back as a draft. Two sends of one at once: the second gets 429 and tries again.
  - Kinds with `unsentChange` (`show` lays the change over what is held, again over every answer read under
    `over`, so it must be repeatable; `settle` asks anew once the line is through): about 65, named by their area
    (`cloud-*`, `mail-*`, `chat-*`, `agent-*`, `event-*`, `todo-*` …) in `lib/api/*.ts`. A 429 (agents take 10
    messages a minute) waits and tries again, however long.
  - Files put somewhere (uploads, attachments, pictures; `lib/kept-files.ts`): the bytes in IndexedDB, under the
    entry's id. From 32 MiB (`CLOUD_UPLOAD_IN_PARTS_FROM`) they need the server (said at once); no room in the browser: said, nothing kept.
  - One's own files' top has two keys: „Dateien“ asks by „Mein Bereich“'s id, a change names it by neither folder
    nor area. Lists of files are found with `keptUnder`/`listAt` (`cloud.ts`), never by `areaId ?? ''` alone.
  - Taken back while it waits: `withdrawUnsent` **and** the deletion sent – the server may have it, only its
    answer lost; `goneIsDone` takes the 404. What is given a new thing at once needs the app's own id in the
    same `scope`.
  - Not `mutateAsync().then(…)` for what follows on the page: without a connection it answers after hours, after a
    reload never. And not `onlineManager.isOnline()`: a page loaded without a connection says `true`
    (`navigator.onLine`, or the query's error – `heldList`).
  - A time that passed while it waited: a planned message goes at once (`sendTime`), a mail put off comes back.
  - Seen only once online: a new series' later dates, a series' new time on its other dates, „Papierkorb“, the
    counts of Post.
- **New pages** (`features/pages/lib/make-page.ts`, `lib/api/waiting-pages.ts`): the server out of reach,
  `useCreatePage` keeps the page as `KeptPage` with `make` (place, title). Lists, the page's own reads,
  rename, move and delete go by that (`versionId: null` tells one). Back online: the file made under the app's
  id (`id` in `cloudUploadQuerySchema`, repeatable), then `page/adopt`, then the usual sync. Its place gone, or a
  Startseite there by now: into „Notizen“ with a toast, never dropped.
- **A page gone meanwhile** (404, or 403: no right any more) with something unsent (`keepAsNote`): all that
  stands on it, drawings too, becomes such a new page in one's own „Notizen“, with a toast; the old one is let
  go only then. One note however many tabs (Web Lock per page). Deleted in this browser: no note. Kept entries
  from before `KeptPage.page` have no workspace: not made a note unless the page is open. Not covered: another
  lineage on the server (its kept state lost) still drops what is unsent. The server must refuse
  typing into a deleted page (`PageLive.update` asks for the file; the right to write is believed for 30 s).

Only online (2026-12-31): shares, members and roles (people of a group too), the account's sign-in, mail accounts
connected, the workspace's name and logo, agents' pictures there, calls, searching and older mails on the mail
server, a mailbox's calendars, a calendar's link, an agent for a to-do, „Übernehmen“ on an agent's desk, whatever
the AI answers. These fail at once and say so: mutations are `networkMode: 'always'` by default
(`query-client.ts`) – TanStack's `'online'` would hold them in the tab's memory, looking done and gone with a
reload. Only the outbox sets `'online'` itself. Not known offline: a folder or a conversation never opened in this
browser; a new area has its files, its chat comes with the server.

Check: `bun run e2e:bundle` (`08-bundle`) – under Vite there is no worker. A Playwright route that answers itself does so offline too: let it abort meanwhile.

## Language – German or English (2026-12-28, the user's call)

- The German text is the key: `t('Seite {{value}} von {{number}}', { value, number })`
  (`apps/web/src/lib/i18n.ts`, i18next), its English in `locales/en.json`. **New text in the UI goes
  through `t()` and gets its English there** – `i18n.test.ts` names what is missing. One German word for
  two things: `{ context: 'stroke' }`, kept as `Breit_stroke`. Dates and numbers: `locale`, never `'de-DE'`.
- German by default. Chosen at the side bar's foot (`shell/LanguageButton.tsx`) or in „Darstellung“, kept in
  this browser (`slider.language`); the page loads anew, since a module's constants are translated once –
  not while a call or a recording goes on (`lib/choose-language.ts`, `reloadHeld`).
- The server and the schemas of `@slider/shared` speak German; the web puts it into English
  (`said()`, `locales/en-server.json`, `{{v1}}` for what is put in) as an error comes in
  (`api-client.ts`) and where a stored reason shows. A text not in there stays German.
- German stays: what the server writes itself (push messages, mails, the export, what an agent is told),
  and what people named or wrote.
- The emoji picker's words: `public/emoji/18/{de,en}`, one cut of emojibase-data for both.

## What made movements stutter (measured 2026-12-27, production build, 4× slowed CPU)

- **A number that changes in every frame goes on the parts that read it**, never on `body` or `html`: a custom
  property is handed down, so each step styled the whole page anew (the side panel under a finger: 7 of 18 frames,
  now all). Registered with `inherits: false` (`--panel-away`), and written on each part.
- **No `body:has([data-cloud-panel])` around something rare**: the browser looks again whenever a panel comes or
  goes. The one rule for the phone's bar under a sheet cost every opening sheet 40 ms – an attribute set at the
  moment it is needed (`data-under-sheet`, `page-moves.ts`) costs none.
- **Long lists rest** (`restingRowClass`: `content-visibility: auto`): what is out of sight is neither styled nor
  painted as a view slides in.
- **Post's rows are measured once, not at a new width** (`MailRowsLayout`): their height does not go by it. Asked in
  every frame of the gliding side bar, 1140 layouts instead of 20. Turned to two lines they are measured again.
- **An SVG face in a moving row is painted anew in each frame** unless it has a layer of its own (`AgentAvatar`).
- **Measure old and new by turns, twice.** A number of the harness alone misled more than once (a wheel’s
  first step, a row already gone): look at the places frame by frame before believing it.

## Naming of the environment

- Environment variables are `OFFICE_…` (the product is Eigen Office) – never add a new `SLIDER_…`
  one, in code, compose, Caddy, scripts, workflows or GitHub variables. The names up to 0.1.3
  (`SLIDER_X`) still count as `OFFICE_X`: `apps/api/src/env-names.ts` (server and supervisor,
  first thing). „Slider“ stays only in old code names and stored ids (`SLIDER_TEMPLATE_PREFIX`,
  `slider:` ids, `slider.*` browser keys).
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
  during an e2e spec's drags (the slide editor's, since removed), in 4 of the 5 full `bun run e2e`
  runs that got there (2026-12-01, Bun 1.3.14). The churn came from Vite's proxy: with no `agent`
  http-proxy-3 opens a new connection per request and sends `Connection: close` (~100 a second while
  something is dragged, up to ~950 sockets in TIME_WAIT on the API port). Fix:
  `apps/web/vite.config.ts` proxies with `new http.Agent({ keepAlive: true })` (about 12 kept
  connections, at most ~40 in TIME_WAIT, 2 full runs green since). Safe because Bun's server never
  closes an idle connection (`Bun.serve({ idleTimeout: 0 })`, `keepAliveTimeout` ignored; reused
  after 15, 60 and 120 s idle without an error), so nothing races the agent reusing a socket. Not
  reproduced outside the suite (a toy server held under `Connection: close` bursts, gzip, slow empty
  POSTs and a blocked loop), so the Bun bug itself is unfiled. Ruled out: keep-alive/idle timeouts,
  Hono's unread-body drain (`drainIncoming` never called `destroy`), the client aborting. A
  reverse proxy in front of the API that opens a connection per request could meet the same
  drop – not looked at.

## AI (`ai-providers.ts`)

- Tool search: a tool marked `defer_loading` is only named; `toolsFor` adds
  `tool_search_tool_bm25_20251119` only on Anthropic's own API (`findsTools`: provider anthropic,
  `baseUrl` null) and only while at least one tool stays loaded – else it strips the flag (gateways,
  OpenAI-style providers get every tool whole). `server_tool_use`/`tool_search_tool_result` blocks go
  back unchanged with the assistant turn; a `pause_turn` stop is continued.
- Provider capabilities are asked, never listed: the context window comes from Anthropic's Models
  API (`contextWindow`, `max_input_tokens`), `null` elsewhere. Context editing
  (`clear_tool_uses_20250919`) and tool search are Anthropic-only.
- Anthropic 400s many-image requests if any side > 3000 px → `fitPictures` shrinks to ≤ 2560 px
  once (same bytes every turn for the prompt cache).
- `ANTHROPIC_API_KEY` is taken over on the first AI request (`effectiveKey`): AI shows as not
  available until then. Removed from `integration_keys` by hand, the same value is not taken over
  again – only a new one is (no settings page to bring it back).
- Speed: read the `AI <id> turn n: …` / `done in …` logs before guessing. Fast mode doubles price;
  429/refusal → standard. Per-turn effort message needs a user turn (`TURN_EFFORT_MODELS`).
- Quick model: „Schnelle Aufträge“ (`quickModelOf`; unset: Haiku on Anthropic, else the key's
  model). Re-test prompt changes against the real model with a scratch script – fakes prove
  nothing about quality.
- Black Forest Labs (`generateImage`): `get_result` answers `Pending`, `Reasoning`, `Generating`
  before `Ready` (FLUX 3; enum in `api.bfl.ai/openapi.json`) – only `Error`, `Task not found`, `No
Card Generated` and the two moderated ones end a task. Our own 502s show to the person as „X ist
  gerade überlastet“ (`failureMessage`), so the real cause is hidden: probe the poll and the
  `delivery.*.bfl.ai` fetch yourself (both free; the POST costs). Polls are pinned to the IP.

## Agents – what they are (`cloud-agents.ts`, `agent-place.ts`, `agent-memory.ts`)

- They do nothing (the user, 2026-12-25): no answer, no work, nothing made, asked or run by
  itself. They are a page, a list, and something one gives things to: name, picture, „Anweisungen“,
  memory, sharing, areas, conversations, to-dos. A message or an order to one is kept
  (`write()` in `cloud-agents.ts`) – the place where an answer would start.
- Memory (`agent_memories`): files under `/memories`, ≤ 50 of ≤ 20 000 chars. Path and content are
  sealed (encryptedText), so rows are matched in JS and updated by id. A shared agent has one memory
  its members see and edit (`PUT /cloud/agents/:id/memories`; bad path/too long = 400 in German).
  Sharing empties it (`forgetMemory`; the share menu asks first when `memoryFiles > 0`), unsharing
  deletes what others wrote (`updatedBy` ≠ owner).
- Few agents that stay, many orders (the user, 2026-12-22: no new agent per job): one's own, one per
  area, the workspace's (its root area's) – `CloudAgentStanding`. An order („Auftrag“) is a further
  chat of such an agent (`chat_channels.order_from`, `orderCloudAgent`); `?auftrag=<chat>` opens it.
  `GET /cloud/agents/:id` sends messages only for the first chat and the one in `?chat=`.
- Shared agents (the user, 2026-12-22: „das darf nicht irgendwie missbraucht werden können“): what is
  told in a shared chat all its people read, so once an agent reads anything it must reach only
  what **all** of them may see, whoever writes. `amongAll(people)` (AsyncLocalStorage,
  `cloud/context.ts`) is kept for that, without a caller: inside it `accessOf`/`cloudContext` give the
  least access among them. New ways to files must go through these – one that reads `cloudNodes`
  itself leaks.
- A group's or direct chat's own agent (`agent-place.ts`): `chat_channels.agent_id`, made by „Agent
  hinzufügen“ (a bare `@Agent` makes none). Its row stays `shared: false` with no area – code that forgets
  `placeAgent(s)` shows it to its owner at most, not to more; placed, it is shared with the members of
  now. Whoever leaves loses it, the owner too; the last one out takes it along
  (`releaseConversationAgent`).
- „Mit“ on „Agenten“ (`others`, `userWords`): who else can use an agent, never where it stands.
- Standing agents are made when first wanted, but their ids are known before (`agent-ids.ts`,
  `CloudHome.agentIds`): the picture is drawn by the id, so „Agenten“ shows a face for each from
  the start. An area agent made earlier, or while another holds that id, has a random one –
  ask the list first, `agentIds` only where there is none.
- Sharing an agent: one transaction – `shared` set first, memory emptied.
- What the workspace's AI wrote in conversations before (`chat_messages.ai`, no `userId`, no
  `agentId`; DTO `ai: true`) shows as „KI“ (`AI_NAME`), in pushes, news and `read_conversation` too.

## Nextcloud – removed (2026-12-02, the user's call)

- No Nextcloud any more – neither as a login („Weiter mit Nextcloud“, its setup card, the
  `NEXTCLOUD_*` env, `/konto-bestaetigen`) nor as a file source (connect, picker, Konto's
  storage section, share links `…/s/<token>`, sync). Like Google Drive
  and OneDrive before: `retireFileConnections` (`services/retired-connections.ts`, at start, in
  the background) deletes each app password at its Nextcloud (`DELETE
/ocs/v2.php/core/apppassword` with the stored server URL, 401 = gone already; unreachable or
  5xx/429 stays for the next start), then the rows. Nextcloud identities and the
  saved `NEXTCLOUD_URL/_CLIENT_ID/_CLIENT_SECRET` settings are deleted too; who signed in only
  with Nextcloud comes back by mail code (needs SMTP) or another provider.
- Stays on purpose: the table `nextcloud_connections`, `'nextcloud'` in `IdentityProvider` (old rows still parse), the domains guard. Leftover
  `NEXTCLOUD_*` env is stripped by the config schema and ignored on the setup page. Sync errors
  carry no `loginUrl` any more (only Nextcloud ever made one).

## Word and Excel – removed (2026-11-30, „Aufräumen W“)

- No Word or Excel support any more: no import, no Cloud preview, no `read_file` text, no text
  from Sender/mail attachments. SheetJS is gone too.
- In Cloud such files stay plain files: icon by type (`TYPE_BY_EXTENSION` in shared `cloud.ts`
  still knows the extensions – „Dokument“/„Tabelle“), download works, „Öffnen“ greyed, no page
  strip (no thumbnail is made).
- Sheets are written only as `.ods`: the CSV becomes an ODS by `services/ods.ts` (own writer,
  numbers as floats, formulas stay text). `.ods` has no `read_file` text.
- Outboxes (`lib/outbox.ts`): a 503 is tried again at most `BUSY_TRIES` (8) times with the usual
  back-off, then taken as a refusal (toasts why).

## MCP (`routes/mcp.ts`, `services/mcp.ts`, `services/mcp-cloud.ts`)

- What apps may do: `APP_TOOLS` (`mcp-cloud.ts`: Cloud's, pages, to-dos, and `PERSON_TOOLS` – Sender's
  conversations posted under the person's name, their mail as `MAIL_TOOLS` (send, delete and
  unsubscribe too – `destructiveHint`, the app's client asks), their agents to read (`list_agents`,
  `read_agent`), their settings – read only). Keep it level when a feature comes.
- Task contract `tasks/1` (`shared/task-contract.ts`, user's call 2026-12-14): the one shape in
  which any app of a cell offers tasks – `tasks_list` (required), `tasks_update`, `tasks_create`,
  each with `outputSchema`, answering in `structuredContent` (MCP 2025-06-18), fields after
  JSCalendar's Task (RFC 8984: `progress`, `priority` 0–9, `updated`) plus the app's own
  `nativeStatus`; `ifUpdated` refuses a change made elsewhere since. Behind the cell's gateway the
  names come as `<app>_tasks_list` (`taskToolsOf`). Office offers its to-dos in it too
  (`services/task-contract-tools.ts`, in `APP_TOOLS`); ids are to-do ids, a list is `<workspace>:<area id | own>`. Other apps' tasks
  are read by `services/app-tasks.ts` (`GET /app-tasks`, `PATCH /app-tasks/:app/:id` with the
  progress and `ifUpdated`) through `services/app-tools.ts` (`access.appTools`, E-529): live,
  kept nowhere, browser sign-in only; an app that fails is named with its error; Office's own
  (granted to itself) are left out by the origin their links point to, not by the app's name. No page
  shows them (the groups in „Aufgaben“ went with the old list, 2026-12-22); `cell.yaml`
  hands over `APP_TOOLS_URL` (empty until an admin grants an app); nothing comes until an app speaks
  the contract (#604).
- Agent titles on to-dos: only who sees the agent (`seesAgent`) reads its title, others „Agent“
  – a private agent's title comes from its private order. `todoByRef` keeps to the caller's
  workspace (an id from another is „No to-do“); a to-do's `source` is the writer's own mail
  thread, its url https only – or a chat's message, which only the server sets.
- To-do milestones (`todo_milestones`, migration 0169): a place's (one's own or an area's), a
  to-do only takes one of its own place's and drops it when moved. Agents/apps name them
  (`milestone`, found or made). The timeline („Zeitplan“, `TodoTimeline.tsx`) draws a bar from
  `startOn` to `dueOn` (either alone is one day); a drag counts from where it was grabbed
  (`Drag.origin`) – from the moved span it ran away.
  Drawn straight on the page like list and board (2026-12-21): two panes, names and days, a 16px gap
  with `BarHandle` between them (width kept), only the
  days scroll sideways and carry the head's `scrollLeft`; lines on the 36px grid (`ROW`, `LINE`,
  `GROUP_GAP` – `middles` counts the links' heights by them, change both together). On a phone the days
  alone (2026-12-23): milestone names stand in their lines, to-dos without dates are left out.
- To-do projects (`todo_projects`, migrations 0181/0182, user's call 2026-11-24): a place's plans
  beside its „Standard“ (`DEFAULT_PROJECT_NAME`, `project_id` null – what every place had
  before) – an area's (`area_id`) or one's own (`owner_id`, oneself alone). A to-do and a
  milestone take only their own place's project, another project (or place) drops the milestone;
  deleted, the FKs set `project_id` null (back to „Standard“). Web: tabs over the list
  (`ProjectTabs`, `?projekt=`, a stale id falls back) on the area page, the overview's area tabs
  and „Meine“; „Neues Projekt“ (`NewProject`) sits in the tool row between the new to-do and the
  search; „Alle“ groups „Bereich | Projekt“. Agents/apps: `project` by name (found or made; „Standard“, „Default“ or the former „Allgemein“ = null).
- A project's page, „Übersicht“ (`todo_projects.page_id`, migration 0229, user's call 2026-12-22):
  what the project is about, written like an area's Startseite (`PlaceHome`, shared), the first of
  the project's views in „Aufgaben“ – only with a project picked. An ordinary page of the place
  (area's top, one's own „Notizen“) found by id, not by name; „Notizen“ and `{{unterseiten}}` leave it
  out. Made by the first typing (`POST /todo-projects/:id/page`, 409 if there is one), renamed with
  the project while its name is still the project's, into „Papierkorb“ with it
  (`services/project-page.ts`). In „Papierkorb“ or moved to another area it is not the project's
  (`projectPages`). `read_todo` names its id.
- To-do dependencies (`todo_dependencies`, migration 0184, user's call 2026-11-24): „Wartet auf“
  (`blockedBy`, set as it should stand) – to-dos of the same place (area + project / own) only, no
  self, no loop (`checkBlockers`); moved to another place its links go both ways, FKs cascade on
  delete. Web: `BlockedByPicker` in the panel (under it „#n wartet darauf“); the Zeitplan marks
  what the dragged/open one holds up (`heldUpBy`, blue) and red what starts on or before an open
  blocker's due day (`startingTooEarly`, also after the drop) – marked, never moved. The Zeitplan
  is `data-own-drag` (no page selection box). Agents/apps: `update_todo`'s `blocked_by` (the whole
  list, ids or numbers, `blockersByRef`); lines say „waits on #n“, `read_todo` „Waiting on it“.
- To-do threads (migration 0219, user's call 2026-12-21, Linear's core): sub-tasks (`todos.parent_id`,
  four levels in all – epic, story, task, sub-task, `MAX_TODO_LEVELS`, the user, 2026-12-31 –, same area or
  same owner – `checkParent`; what goes along goes all the way down, `todosUnder`; moved, a sub-task leaves its parent, a to-do
  takes its sub-tasks along; parent deleted: `set null`; person, priority, dates, project and
  milestone are the to-do's unless set on the sub-task, and go along as that changes: what is empty or
  still as the to-do had it, `followsParent`, no column says which – the user, 2026-12-26; in the
  list they stand folded under it, `useOpenSubtasks`, while searched each hit alone), „Eingang“ (`todos.triage`: made by an agent or
  for another person, not by an app over MCP for oneself – a sub-task takes its to-do's state, and
  goes with it when that one is taken in or declined). One's own only (`waitsFor`: given to one – alone
  or with others – or to no one: „Aufgaben“'s count, taking in, declining, dragging out of it). List and
  board show in it what waits for another too, below one's own (`inInbox`, the user, 2026-12-28: every violet
  mark stands there) – while open: done or dropped before it was taken in, another's stands by its status, its mark not violet. The user, 2026-12-24: taken in it goes to the
  backlog (`TAKEN_IN`); declined (`POST /todos/:id/decline`, `declinedTo`) what a person wrote goes back
  into their „Eingang“ with a reason (event `returned`, the reason the comment after it), what an
  agent wrote or is one's own is „Verworfen“ (undone: `PATCH {triage:true}`). Web: `useTodoTriage` for
  the swipe (`SwipeRow`, by touch), the menu, the panel, several picked. Several people do a to-do
  (the user, 2026-12-27; migration 0245, `todos.assignee_ids`, a jsonb list in the order they came;
  `assigneeIds` is always the whole list, apps' `assignees` too; `saysSame` compares in any order): made for
  others it waits unless its maker does it too, taken in by one it is so for all, declined by one it stays the
  others' (`staysWithOthers`, no reason asked), the last one's goes back as ever. The history has a line for each
  who came or went (`assigneeSteps`); in the picker and for several picked a press adds one or takes them away;
  comments (`todo_comments`, body sealed, anyone who sees the to-do writes, own deleted) and history
  (`todo_events`, written in `updateTodo`: field + from/to as status, priority number, day or the
  id of a person/project/area/parent – named when read, never words of the to-do). Web: the
  thread in the panel's tab „Aktivität“ (`TodoThread.tsx`, query key `todo-activity`, not under
  `todos` – `updateLists` would map it as to-dos), sub-tasks under the words (`TodoPanel.tsx`,
  „1/3“ via `SubtaskProgress` on rows/cards), the „Eingang“ group on top of the overview list.
  Several picked: `useTodoPicks` sets status/priority/assignee/due/project/triage for each one
  may change; `SelectionBar` opens an action's `submenu` under its button (`ActionMenuButton`).
  Apps (`mcp-cloud.ts`): `read_todo` adds the sub-tasks
  and the thread (`todoThreadText`), `create_todo`/`update_todo` take `parent`, `update_todo`
  `inbox: accept | decline` (`threadChange`), `comment_todo` writes one under the person's name (`author_agent_id`: an agent's from before). Over MCP (the user,
  2026-12-24: „alles machbar“) a new one goes into the backlog unless `status` says otherwise
  (`tasks_create` too), a `status` takes one out of the person's „Eingang“, `files` go on it, `inbox: put_back`; `delete_todo`, `delete_todo_comment` and
  list/create/update/delete for projects and milestones are there; an app gives
  a to-do to an agent (`agent`), which starts nothing.
- A to-do is given to an agent (`assigneeAgentId`, `givable` in `services/todos.ts`): one's own to-do
  only to one's own private agent, an area's also to one shared there. It starts nothing, there is
  no „Losschicken“, and `@` in a thread offers and calls no agents.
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
  stays shown, empty, where one may add.
- The to-dos' filter starts by view (`TodoInbox.tsx`, `usual`; the user, 2026-12-28): the board with „Zu tun“, „In Arbeit“,
  „Erledigt“ (`ON_BOARD`), list and timeline with the open ones; `?status=` only says what differs from it.
- „Archiv“ of the to-dos (the user, 2026-12-28): done or dropped 14 days ago or longer (`isArchivedTodo`, from
  `completedAt`) – no status, nothing moves it: opened again it is out. The days (7, 14, 30) are picked in
  „Darstellung“ (`lib/preferences/archive-days.ts`, this browser's). An entry of the filter, off (`?archiv=an`), a group in
  the list, a column on the board nothing is dropped into. A search goes only through what the filter shows, the „Archiv“ too
  only when it is on; a search over the whole workspace, once there is one, is to find everything. `listTodos` sends
  every open to-do and the 2000 finished ones changed last.
- Settings (`services/agent-settings.ts`): only what the server keeps – name, colour (comments
  follow), call voice, mail check interval; mailbox settings are `update_mailbox`, an area's
  `update_area`. Look, notifications, how things open live in the browser – the tool says so.
- `/api/mcp`: `@modelcontextprotocol/sdk` 1.32.1 (apps/api), low-level `Server` +
  `WebStandardStreamableHTTPServerTransport`, stateless with JSON answers, a new server per request
  (no `initialize` needed before `tools/call`). The platform's token only (`personOfAccessToken`,
  above) – the session cookie is never read there, `sameOriginWrites` skips it; no open CORS, no
  discovery (`/.well-known/*`). Off the platform (dev, desktop) every call is a 401;
  `mcp.test.ts` signs a token of its own.
- The connector's icon: `serverInfo.icons` (`favicon.svg`, `icon-192.png`, absolute on
  `webOrigin`); `index.html` names the same icons. `/favicon.ico` (`scripts/logo-png.ts`) is for
  fetchers that only have the site.
- Files over MCP (`mcp-cloud.ts`, what the route serves: `APP_TOOLS`/`runAppTool`): the files'
  tools (`cloud-tools.ts` `runTool`) under app names (`move_files` =
  `move`, `rename_file`, `delete_files`) plus `write_file` (text only, `keepBoth`); `workspace`
  picks one. `MCP_TOOLS` in `mcp.ts` holds only
  `list_workspaces`. No `search`/`fetch` pair and no presentation, Writer or diagram tools any more
  (`test/mcp.test.ts` checks they stay gone).
- An area in „Archiv“ (`cloud_areas.archived_at`, for everyone, by who manages it; the areas under it go along:
  `CloudArea.archived`, itself: `archivedItself`) stays in `CloudHome.areas` – a lookup by id must still name
  its to-dos, chats and notes. Whatever lists or offers areas leaves it out (`useAreaChoices`, `scopeTabs`,
  `areasUnder`, `DestinationDialog`). Rights, chat, to-dos and calendar in it go on as before.
- Areas, sharing, „Gelöscht“, versions and pages over MCP (`mcp-cloud.ts` `MORE_TOOLS` /
  `runMore`): these call the services straight (`createArea`, `createShare`, `restoreNodes`,
  `restoreVersion`, `documents.ts`), so the route's follow-ups are theirs to do too. Ids
  come from the app: every tool checks the thing's workspace against the connection's (`within`)
  before it acts. `edit_document` goes by `planChanges` → `editDocument` `apart` and
  needs the one `DocumentLive` of `app.ts`, handed to both `documentsRoutes` and
  `mcpRoutes` – a second instance writes, but open editors hear nothing.

## Voice (model access in `services/ai-providers.ts`; calls use none of it since 2026-12-25)

- Keys: kind `voice` separate from `speech` (falls back to it); user wants memos on self-hosted
  Whisper, live voice on Mistral – keep separate. Kind `live`: Mistral realtime
  (`voxtral-mini-transcribe-realtime-3`, `target_streaming_delay_ms` 240; 80 gives wrong words),
  token as subprotocol `['realtime', token]`.
- CSP needs connect-src `wss://api.mistral.ai` (the live stream goes from the browser).
- Local Whisper costs ~5–10 s per call regardless of length → pieces are merged. Speed complaints:
  check the speech key first.
- Mistral `context_bias` takes single words only (a space or comma → 400 for the whole request):
  `transcribe` splits terms into words.
- A new value in `.env` (e.g. `MISTRAL_API_KEY`) replaces the instance key the environment named
  before, active where it was; the `live` key taken over from it follows (`importEnvKeys`).
- Safari has no `autoGainControl` (iOS 27.3: not in `getSupportedConstraints`): with `echoCancellation: false` it
  hands over the bare microphone (WebKit takes `RemoteIO` for `VoiceProcessingIO`), far too quiet – memos and the live
  meter with it. `voiceConstraints` turns the echo filter off only where the browser levels by itself.
- Fake mic in scratch e2e: Chrome `--use-file-for-fake-audio-capture=<wav>`; make it with
  `say -v Anna … [[slnc 2000]]` → `afconvert -f WAVE -d LEI16@48000`.
- Media with sound plays in e2e only with `--disable-audio-output` (null sink): on the speakers a
  locked Mac's CoreAudio output stalls after a while – `play()` resolves, `currentTime` stays 0
  (`afplay` of 1 s silence hangs too), video without sound runs on.

## AI usage metering

- Every AI request is a row in `ai_usage` (never content; nothing shows them since the admin API
  went, 2026-12-26), metered in the `ai-providers.ts` funnels
  via `connection.meter`. A new AI call must go through a funnel with a workspace connection and
  set its `feature`. Mistral realtime streams from the browser → the server times it itself.
- No money anywhere (user's call): no prices, costs or budgets.

## Local services (dev)

- Whisper: any OpenAI-compatible one at `SPEECH_URL` (our own `deploy/stt` FastAPI server went
  with the server chain, 2026-12-18; in git history). No Docker on the dev Mac. Transcripts stuck
  „pending“ → check the address listens.
- `SPEECH_URL`/`SPEECH_MODEL` are taken over once as an instance key (provider `self-hosted`);
  instance self-hosted keys may use internal addresses without `AI_ALLOW_INTERNAL_URLS`.
- Never print values from `.env`. Scratch scripts take keys from the main checkout's `.env`.
- Secret scan: `bun run security:secrets`; a new checkout needs Gitleaks, and `bun install`
  (`prepare`) sets `core.hooksPath .githooks` – without it the pre-push hook never ran here and a
  test's fake TURN secret reached GitHub before the Secrets workflow flagged it (blocks without Gitleaks).

## One app: Sender is gone (2026-12-23, the user's call)

„ergibt das überhaupt Sinn, Sender und Workspace zu trennen?“ – messages, mail and calls are pages
of Workspace (`/w/:id/dateien/…`), there is no second app, no `/nachrichten`, no switcher in the
bar, no second name. Nothing of it had users, so no address of it leads on. Where the two differed,
Workspace's way stayed: an area opens with all its tabs (on its chat, „Team“, since 2026-12-24).
The code and the tables are called
`chat` (`features/chat`, `services/chat.ts`, `/chat/…`, `chat_messages`; migration 0231). Two old
names stay because stored data hangs on them: the label the tables' content is sealed with
(`encryptedText('sender_messages', …)`) and the browser's `slider.sender.drafts` and
`sender:notify-muted`. „sender“ elsewhere is a mail's. Older notes below that say „Sender“ mean
the messages part of Workspace.

- „Bereiche“ (`…/bereiche`, `AreasPage`, `AreasColumn`) and „Team“ (`…/team`, `TeamPage`,
  `TeamColumn`: people and groups, `useTeam`; a chat two rows of the grid high (`twoRowsClass`), in them as one:
  the small picture beside the name, level with the grid's first row, under both over the whole width the last message,
  up to two lines of `text-xs` – `ChatChannel.last`, `ChatLines` (the user, 2026-12-24). The open one in the column is
  lit as any open row (`openRowClass`), no picture behind it (the user, 2026-12-26: tried, taken out). No line
  between two chats (the user, 2026-12-23: tried, taken out); their menu held or
  by a right click, no „…“ – as in the mail list. Names of people, mails' senders,
  to-dos, agents and notes in lists are `font-medium`, never semibold; a mail's subject plain – the user, 2026-12-23). Below 1024px `AreasPage` shows the column's own `AreasList`: pictures, Unterbereiche folding (all open at first there, `openFirst`), the held menu) are two rows of the bar – one page
  with tabs, „Gemeinschaft“, until 2026-12-22 (the user: „Team“ a page of its own). They share the
  column's frame, width and place (`ColumnFrame`, `CommunityLayout`); which one stands there says the
  address (`useCommunityOpen().list`), and wide each passes on to where one was last in it. „Team“'s
  count is the unread messages, muted chats aside; folded to icons the bar shows no counts.
- Each place of the bar opens where one was last in it – chat, area with its tab, mailbox, folder,
  note (the user, 2026-12-22): `useLastPages.ts`, per place and workspace in localStorage
  (`slider.cloud.lastPages`), without the panel beside the page. The place one is on leads to its
  start. A page's tab or filter is kept only if it stands in the address.
- Motion and hover: only the catalog's named classes (`motion-panel`,
  `motion-morph`, `motion-fold`, `motion-follow`, `motion-pop`, design-system.md §7
  „Catalog“). `styles/motion-catalog.test.ts` fails on any other `transition-*`/`duration-*`/
  `ease-*`/`animate-*`/`.animate(` or hover form in
  `features/{cloud,chat,calls,attachments,pages,workspaces,account}`, `shell`,
  `components`, `hooks`, `lib`. A new effect: catalog first (and the Office page
  „Animationen und Hover“), then code.

## A person's „Profil“ and the side bars' places (2026-11-30, the user's call)

- `users.phone` / `users.birthday` (migration 0203, `YYYY-MM-DD`): the person's own, set in Konto ›
  Profil (`PATCH /me`, empty or `null` clears), in the export's `konto.json`. A direct chat shows
  the other person at the top of its right column (`PersonProfile` above „Agenten“, the head's
  „Profil und KI“ toggle; no tab – the user, 2026-12-01): picture as wide as the column, role and
  joined date, the person's areas the caller sees (not the root), mail, phone, birthday – no name.
  It reads `GET /workspaces/:id/people/:userId`. Guests (`reviewer`, `viewer`) get the masked
  address and no phone/birthday, as `listMembers` masks. The birthday shows without its year.
- „Kontakte“ (`usePeopleDirectory`, `features/chat/components/PeopleDirectory.tsx`;
  `/dateien/kontakte`): everyone incl.
  oneself from `GET /workspaces/:id/people` (`workspacePeople` – the one-person route is the
  same function, so list and profile never differ). Laid out as „Dateien“ (the user, 2026-12-24): `ListToolbar`
  with its own `filters` (one area, in the funnel's menu) and `sorts` (a ghost button's menu, over tiles only), rows as every
  page's (`pageRowClass`) under heads that sort (name, birthday, since when) and search, or tiles as a file's
  (`PictureTile`: the name alone, the rest only in the list; the user, 2026-12-25); `slider.contacts.view`/`.sort`/`.sort-turn`. A person's areas in
  their row are an avatar group of the marks, up to four, each naming itself on hover. Tabs Alle | Neu (≤ 90
  days) | Geburtstag bald (≤ 30 days) | Intern (the workspace's people, guests too) | Extern (one's own mail contacts, the same rows and tiles); Alle is both, contacts without area, birthday and since when. The page's search is client-side over name,
  mail, role, areas and titles, birthday and joined date as written, and a phone's digits (≥ 3
  typed digits). A click opens their profile beside the page, oneself too – never the chat, which is
  a button there (the user, 2026-12-28).
- The places at the top of the bar are `SideBarPlaces` (`shell/`): right click
  anywhere on the bar (pins and chats keep their own menu; folded, the bar opens for it) or long
  press on a place › „Anpassen“ switches each on or off and reorders them: the rows stay as they are
  (same place, icon, picked one), only a switch and, right of it, the handle glide in at their end,
  those off unfold (`useGlideOpen`, `Fold`; the user, 2026-12-22) – kept per account under
  `side-bar-places:cloud` (`/me/kept`). A new place gets an `id` that never changes.
  Every place is on at first, in the order of `CloudSidebar`'s list (the user, 2026-12-24). An account that once saved its order keeps
  what it saved. „Geteilt“ and pins are
  not part of it.
- „Schnellwechsel“ (the user, 2026-12-25): up to three profiles of those places (`useSideBarProfiles`, `SideBarProfiles.tsx`).
  The app's name at the bar's top leads nowhere any more: a press goes on to the next profile (with one alone it
  does nothing, never the menu), held – with the mouse too (`useRowMenu().holdProps`) – or right-clicked it opens the menu, the
  same as a right click anywhere on the bar: the profiles, „Neues Profil“ while there are fewer than three, „Anpassen“, „Umbenennen“,
  „Löschen“ (not the first). The first keeps its places under `side-bar-places:cloud` as before, its name and the
  other two are `side-bar-profiles:cloud`; which one is on is this browser's (`slider.sideBarProfile.cloud`), as a
  phone has no name to press. With several, the shown one's name stands in the free row under the app's; under „Anpassen“
  it is typed there.
  Folded to its icons a place shows a dot on the icon's corner wherever its open row has a number, as
  Slack does (`IconDot`; the user, 2026-12-24), under the pointer and where one is the number, which reaches out of the
  bar: at rest the folded bar cuts nothing (`sideBarFoldedRow`, `sideBarFoldedList`). The dot is in one's own colour
  („Meine Farbe“), unread or merely open, the number too – hovered and picked as well. It grows
  in as something comes and shrinks away with the last (`shown`). „Aufgaben“ counts what waits in one's „Eingang“
  (`waitsFor`; the user, 2026-12-24), not all that is open. A phone's bar has the same dots, on the open place the number, also folded to its
  circle (the user, 2026-12-27: „ist ja bei desktop genauso“). A number elsewhere is `CountBadge`: a circle. Over 9 every count is a sign, not „9+“ (`CountSign`; the user, 2026-12-26).

## Own picture – Konto › Profil (`services/user-pictures.ts`, `routes/user-pictures.ts`)

- `users.picture` (migration 0186) is a blob key, new per picture (`users/<id>/pictures/<uuid>.jpg`);
  the server redraws every upload as a 1024 px square JPEG (no EXIF, nothing foreign kept). Served
  as signed `/files/…` links; account deletion drops `users/<id>/`, the export has `profilbild.jpg`.
- Comments keep their author as a snapshot, so the picture is never in `Author`: `GET
/people/pictures` (who shares a workspace with one, and oneself) fills a module store
  (`lib/people-pictures.ts`, by `PeoplePicturesSync` at the router root, hourly – links run out
  after 6–12 h); `Avatar` and `LiveCursor` look the author's id up there (type `owner` only). No
  router hook or query in `Avatar`: it stands inside `CallProvider`.
- The picture over the chat with someone is theirs (`head_covers` „person“, one per workspace): shown and set
  at the top of „Profil“ (`ProfileCover`) and in the chat with oneself, both through `useOwnCover`.
- Pictures in the settings are changed on the picture itself (`PictureChange`: „Ändern“ on hover or focus,
  always there on touch), no buttons beside them (the user, 2026-12-28).
- An agent's own picture (its owner's to set: „Bild“ in its ⋯ menu, or in its profile;
  `services/agent-pictures.ts`): a `head_covers` row `agent:<id>` without `userId`, the file under
  `workspaces/<id>/agents/` – gone with the agent (an area's next one may get the same id) or the
  workspace. It comes with `GET /people/pictures` into the same store; only `useAgentAvatars`
  and `agentIcon` choose between it and the one drawn by the id. `CropPanel` must be
  mounted before it opens (`useAgentPicture`): mounted open beside `?profil=`, it closes at once.

## No command panel

- ⌘K and its command panel (`features/commands/`, `components/command-palette.tsx`,
  `components/ui/command.tsx`) are gone (the user, 2026-12-19: „komplett raus“). Actions are
  in the menus.
- The workspace-wide search (its page, ⇧⌘F, „Suchen“ on a phone) is out for now (the user,
  2026-12-23) – taken out in one commit of its own, „Workspace-weite Suche herausgenommen“: revert it
  to have it back. The API's routes (`/cloud/search`, `/chat/search`, mail) stay, agents use them.
  Each page keeps its own search (`ViewSearch`, ⌘F).

## Liste / Kacheln on every page (`lib/view-choice.ts`)

Every page with a rows/tiles switch keeps its own choice in this browser (localStorage, never the
account – user 2026-11-26: each device its own) through `useViewChoice(key, options,
fallback)`: Cloud's files (one
`slider.cloud.view` for every folder, area, „Alle“, „Geteilt“, „Gelöscht“ – user 2026-12-16:
stepping through folders keeps the view, no flip to what a folder had last), Entwürfe,
Aufgaben, Agenten. „Einstellungen“ → Darstellung „Seiten öffnen als“
(`slider.view.default`, also per browser): „Wie zuletzt“ (default) opens each page as it was
there last; „Liste“/„Kacheln“ open every page so, and a switch holds only until the page is left
(it is still written, so „Wie zuletzt“ finds it again). „Kacheln“ maps to the page's own word
(`tiles`); a page without rows/tiles (Bereiche' Ordner/Personen, Kalender) keeps its own.
Cloud's own „Darstellung“ row is gone – one setting for all. How large tiles are is one too
(„Kachelgröße“, `slider.tileSize`, `lib/preferences/tile-size.ts`): `data-tiles` on `<html>`,
the sizes in index.css.

## Icons – Phosphor regular (2026-12-20, the user: „stell eigen office auch auf phosphor um“, as the console of eigen-platform)

- `@phosphor-icons/react` 2.1, weight regular (the default; never mixed with fill – Phosphor Fill was
  tried in the side bar twice, last 2026-12-26, and the user went back to regular both times). `components.json` `iconLibrary`
  `phosphor`. Names with the `Icon` suffix (`TrashIcon`, `XIcon`); the bare names are deprecated.
  The type for data holding an icon: `import { type Icon as PhosphorIcon }` (`Icon` alone clashes with
  the `icon: Icon` destructuring in many files).
- Moved from Tabler by a table (codemod, all 161 names). Not by name: `IconMail` → `EnvelopeSimpleIcon`,
  `IconSparkles` → `SparkleIcon` (the AI), `IconSearch` → `MagnifyingGlassIcon`, `IconList` →
  `ListBulletsIcon` (Phosphor's `ListIcon` is the menu, from `IconMenu`), `IconChevron*` → `Caret*Icon`,
  `IconArrowBackUp` → `ArrowUUpLeftIcon`, `IconSettings` → `GearSixIcon`, `IconAlertTriangle` →
  `WarningIcon`, `IconBoxMultiple` (areas) → `UsersFourIcon` (the user's pick), „Ungelesen“ and „Als ungelesen markieren“ → `EnvelopeIcon`, the Posteingang `TrayIcon`, Archiv `ArchiveIcon` (the user's picks),
  `IconLetterH`/`IconTextSize` → `TextHOneIcon`/`TextHTwoIcon`, `IconLetterA` → `TextAUnderlineIcon`,
  `IconSquareLetterA(Filled)` → `HighlighterIcon`, `IconLoader2` → `SpinnerGapIcon`, `IconPointFilled`
  → `DotIcon`, `IconMessageChatbot` → `ChatCircleDotsIcon`, `IconScreenShareOff` → `ScreencastIcon`
  (Phosphor has no slashed one), `IconFolderUp` → `FolderSimplePlusIcon`, `IconUserX` → `UserMinusIcon`.
- Phosphor draws `1em` (Tabler drew 24 px): inside a shadcn part the part sizes it; outside give
  `size-4 shrink-0`. No `stroke` prop – thickness is `weight`.

## Icons – Tabler, before Phosphor (2026-12-19, the user: „nimm mal überall tabler icons“)

- shadcn's icon library set to `tabler` (`components.json`), `@tabler/icons-react` imported
  directly per file (`IconTrash`, `IconX` …); lucide is gone (it came before, the Material Symbols
  `Icon` before that). Tried in the side bar first: Phosphor Fill (too angular for the user).
  The AI's sign `IconSparkles`, the agents' place `IconMessageChatbot` (now `PersonSimpleTaiChiIcon`, the user's pick), the side bar's fold
  `IconLayoutSidebar`, Post `IconMailbox`.
- Moved by a table lucide → Tabler (most by name: `XIcon` → `IconX`; the rest by hand, e.g.
  `EllipsisVerticalIcon` → `IconDotsVertical`, `MoreHorizontalIcon` → `IconDots`,
  `TriangleAlertIcon` → `IconAlertTriangle`, `ReplyIcon`/`Undo2Icon` → `IconArrowBackUp`,
  `RefreshCwIcon` → `IconRefresh`, `ImageIcon` → `IconPhoto`, `InfoIcon` → `IconInfoCircle`).
- Data with an icon holds the component (`TablerIcon`: `FILE_KINDS`, `Segment.icon`, `Empty`,
  `ConfirmDialog.confirmIcon`, `ActionMenu.triggerIcon`); `MenuAction.icon` is a
  `ReactNode` (`<IconTrash />`), so files building menu actions are `.tsx`. A string where an
  icon belongs type-checks as a `ReactNode` and shows as text – pass the element.
- Tabler draws 24 px unless a shadcn part sizes it; outside one give `size-4 shrink-0`. Its
  stroke is the `stroke` prop (2), not `strokeWidth`. Filled variants (`…Filled`) exist for about
  1,400 of its ~7,000 icons only – lines everywhere, not mixed.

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
  anmelden“, „dein Konto“ (never „Slider-Konto“), the privacy template,
  the OAuth client name towards foreign MCP servers,
  and since 2026-11-25 (the user: „slider ist ja nicht mehr die hauptbrand“) our own MCP connector –
  „… mit Office verbinden?“, `serverInfo` `office`/„Office“, `resource_name`, the 401 text, the
  instructions' opening, „Search Office“, `claude mcp add … office`; its icons are Cloud's (Office
  has no mark). The sweep of 2026-11-26 (the user: „Das Produkt heißt nicht mehr Slider … einfach
  Office“) took the rest: „wer Office betreibt“, Cloud's „Office kann diese Datei nicht öffnen“ (no
  app opens it), the upload hint „Office erkennt, was es
  ist“, the AI's „Office adds the sign-in“/„Office then checks both servers“, MCP „signed in to
  Office“, the desktop guard's and the shared desktop service's errors; a `docTitle`'s „| Slider“
  is `appTitle`'s placeholder for the current app and stays. The
  OAuth scope `slider` and the token prefixes stay (protocol, connections made); code identifiers, env vars, packages and docker
  keep „Slider“ as the project's name. System mails (`mail/mailer.ts`): without
  `app` the head is the words „Eigen Office“ alone (no picture) and the text ends „– Eigen Office“; with `app` the
  app's mark travels inline (`cid:<app>-logo`, PNGs 72 px wide in `mail/logo.ts`, drawn from
  `features/cloud/assets/<app>-mark.svg`) beside its name. The From display name is the
  operator's `MAIL_FROM`. The start is the bare domain (the user,
  2026-12-23), and every address that is none leads there (`router.tsx`, `*`; no „not found“ page) – so do
  the starts before, `/workspace`, `/cloud` (the desktop app opens it) and `/office`;
  the usage feature is still `office` (rows in the database).
  Since 2026-11-27 (the user: „eigen office ist jetzt der name also office von eigen. eigen ist das
  unternehmen“) the family's name is „Eigen Office“ – Eigen is the company. Every use above that
  means the software, the instance or the account now says „Eigen Office“, compounds with hyphens
  („Eigen-Office-Instanz“, „Eigen-Office-Server“, „Eigen-Office-Adresse“, „Eigen-Office-App“):
  setup, sign-in, system mails (head and „– Eigen Office“), the privacy template, the OAuth
  `client_name` and `clientInfo`
  towards foreign MCP servers, our connector's `serverInfo` title, `resource_name`, the 401, the
  instructions and „Search Eigen Office“, the AI's prompts, the calendar feed's `PRODID`, the
  desktop guard's and desktop service's errors. Still „Office“: Microsoft Office, office files, the Linux desktop category, and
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
- Mirrors (2026-12-21, the user): `packages/mail-labels` and `packages/mail-parts` stand alone (own
  devDependencies, `bun run test`/`typecheck` in the package, MIT) and are mirrored by
  `scripts/mirror-packages.sh` from `.githooks/pre-push` on every push of main that changes them –
  `git subtree split`, pushed without force to `eigen-hq/mail-labels`/`eigen-hq/mail-parts` with the
  pusher's own Git access (eigen-hq allows no deploy keys, so no Action; the user's call: local).
  A failed mirror never blocks the push; `sh scripts/mirror-packages.sh all` catches up by hand.
  Change them only here, never in a mirror; keep them free of imports from the apps.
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
- Cloud's file lists (rows, tiles, columns, the search's files, Notizen) are React Aria GridLists
  picked as in the Finder (`useFileList` in `FileBrowser.tsx` on `useGridSelection`, `hooks/use-grid-selection.tsx`): a
  click only picks (the user, 2026-12-24), ⌘/⇧-click adds, a double click or Enter opens – folders,
  areas among them (picked one at a time: `alone`) and notes too; the details panel opens by the menu's
  „Info“ and by a double click on a file the app has no page for (never a download), and, once beside, follows what is picked; the whole row or tile drags (`useDragAndDrop`, one drag item carrying
  `NODES_DRAG`), folders and the list's empty part take drops (React Aria stops drag events at
  the list: `onRootDrop` puts them into the page's place). The selection box starts only on
  empty space beside the items (an item is its list's to pick and drag).
- Every other list of things picks the same, as a kit GridList (`gridSelectionProps`, items with
  `SELECT_ID`, controls inside wrapped in `itemControlProps`, a field in `itemFieldProps`): agents,
  to-dos (each status group its own GridList, one pick over all), Entwürfe, Post. A click picks,
  a double click or Enter opens (`onAction`); where one picked is shown beside (a mail, a to-do –
  as a file's details) a single pick opens it there. The bar (`SelectionBar`) floats at the page's
  foot and only from two picked on (the user, 2026-12-25), one has its right click's menu; lists end
  above it (`--picked-foot`, in `LIST_FOOT_ROOM`). With something open beside the list (Notizen,
  Agenten, Post) it stands under the list's column alone (`SelectionBarPlace` in it). One
  Esc ends pick and the to-do's panel together (`CloudPage`). Without a page that picks
  (`usePagePicks` null: Sender's „Neuer Agent“), a click opens. The list registers its picks with
  the page: `usePagePicks({ ids, label, actions, remove })` (`CloudPage.tsx`) – box,
  ⌘/⇧-click, ⌘A, Esc, ⌫, the bar, a right click on the picked. A page picking files (`nodes`)
  keeps its files. Seen in: Aufgaben, Entwürfe, Post (Agenten pass `picks` to the page instead).
- Views of a place (`CLOUD_VIEWS`, one choice kept for all lists): list – folders are rows too;
  tiles – folders as cards above; columns (`ColumnBrowser`, only on `FilesPage`) – a click on a
  folder shows its content beside (`trail`, lists via `cloudListQuery` + `useQueries`), a double
  click goes there. Lists across folders show „columns“ as the list.
- Toasts are shadcn's sonner: one `<Toaster>` at the root (`App.tsx`), `showToast` (`lib/toast.ts`)
  calls it, only for what did not work (the user, 2026-12-25). Its region is a
  manual popover that moves into the topmost open modal `<dialog>` and back (`placeToastRegion`):
  beside one it would be inert – seen, but its button not clickable. A confirm dialog shows its
  own failure (`error`).
- A move takes the rows out of the folder lists at once (`useMoveCloudNodes`, only keys of scope
  `folder` – „Zuletzt“ keeps its rows); the side bar's „Mein Bereich“, „Gelöscht“, pins and
  areas take drops through one hook (`useRowDrop`). Chats' rows take none (since
  2026-12-22): files go onto the open chat.
- Looking at the app from an agent: the desktop app's window stops `requestAnimationFrame` when
  hidden (the selection box then never draws). A headless Chrome with the session cookie copied
  over CDP sees the app.
- Cloud lives under `/w/:id/dateien…` below `WorkspaceLayout`, without a header: wide its things stand in the side bar, on a phone in the bar at the lower edge (`PlacesBar`).
  Figma: file „Workspace“ (`30AIOgC5Q3JZo8pEBYQLra`), rebuilt from the app 2026-12-22 (pages as in Sender's
  file, see there; the old „Prototyp“ C01–C21 is only in its version history). Built of that: Zuletzt,
  Bereich, Details, Teilen, Suche, App-Wechsler, Aktivität, Geteilt, Gelöscht, Speicher,
  Bereiche. Not built (kept in mind): Umzug from another cloud, mobile, notifications („Für dich“). Cloud is the
  workspace's, rights come from role and area alone: `viewer`/`reviewer` look everywhere and have
  no own files (`looksOnly`, `home.ownFiles`), sharing by hand is off unless `CLOUD_SHARING=true`
  (`cloudSharing`, `home.sharing`). No page „Geteilt“ any more (2026-12-04 the user's call: what is shared is shared through
  areas, the workspace or chats – no route, side bar row or command; a shared folder's path starts
  at itself, and stepping into it or opening its file marks the share seen, `seeShare`). No guests, and links for people
  outside are off unless `CLOUD_PUBLIC_LINKS=true`
  (`cloudPublicLinks`; `home.links` tells the web, which then shows the link part of „Teilen“).
  A presentation's file from before points at Slider's key (`decks/…`, `isDeckKey`) and follows
  it only when read (`followDeckFile`).
- The files' tools for connected apps (`services/cloud-tools.ts`, over `/api/mcp`): `list_folder`,
  `search_files`, `read_file`, `rename`, `create_folder`, `move`, `delete` … call the same
  `services/cloud` functions as the buttons with the person's id – so rights are those functions' –
  and refuse ids of another workspace. Search is by name only. Tested inside the access test of
  `cloud.test.ts`.
- A big new order in Cloud is two calls, not forty turns (`cloud-tools.ts`): `list_tree` names
  everything below a folder or an area in one answer (`descendantsOf` under a listing that has
  the rights; cut level by level at `MAX_TREE`, `files: false` = folders with counts), and
  `apply_plan` takes the whole order – folders with keys of the model's choosing, `new: <key>`
  puts a later folder or a move into one, then renames – and runs each step through `runTool`
  itself, so every refusal is the single tool's. Checked whole before anything is done; a step
  refused is left out and named, the rest is done (not atomic, as moves by hand are not). Apps
  have both (`list_tree`, `reorganize_files`). No undo of a whole plan yet.
- An agent stands in an area (`cloud_agents.area_id`, migration 0121 written by hand) or in none,
  and is its owner's alone or shared (`cloud_agents.shared`): shared in an area means that
  area's people, in none the workspace. `PATCH /cloud/agents/:id` `{shared, areaId?}`, owner
  only, into an area only with `edit` there; `POST …/cloud/agents` takes `areaId` and `shared`
  (an order written in an area or the workspace is theirs from the start – `AreaAgents`,
  „Agenten“'s Workspace/area tab; under „Alle“/„Meine“ and elsewhere its owner's alone; user's
  call 2026-11-23). `seesAgent`/`agentFor`: owner always, a shared one by who sees its area (in
  none: the workspace) – 404 to everyone else, admins too. `deleteArea` sets its agents'
  `shared` false first (the FK only nulls `area_id`; left `shared` they would be the
  workspace's). One list from the server (`CloudAgentSummary.areaId`), split in the pages.
  „Agenten“ and „Aufgaben“ (their own section atop the side bar) are overviews whose title is
  the place open, a click lists the others (`PlaceTitle`, `lib/scopes.ts`, `?von=`; none given „Alle“ – Dateien
  too until 2026-12-24: see „Dateien is one file system“ below; „Mein Bereich“ links say `?von=meine`): „Alle“, „Meine“ (agents:
  all one's own, in an area named by its dot – `showArea`; to-dos: those in no area),
  „Workspace“ (agents shared in no area; to-dos of the workspace's own area) and every other
  area; the root area's „Agenten“ tab opens „Workspace“. Under the title „Liste“ / „Kacheln“,
  search and „Neuer Agent“, which opens the order's field over the agents (`AgentOrder`; open by
  itself while a draft waits in it, Esc closes it empty); an area's are its second view beside its files under the same
  title – „TestBereich Agenten“ (`AreaViews` →
  `AreaTabs`; `/dateien/bereich/:id/agenten`,
  `AreaAgentsPage` with `AreaAgents`). **All of this about tabs by place and an area's own agents is
  history since 2026-12-22** – see „Agents belong to no area“ below.
  `AgentShare` is the menu that picks who sees it: „Nur ich“ (it stays where it stands – a private
  one still works in its area, only its owner sees it),
  „Workspace“, the areas one may change – „…“ on a tile, a named button on the agent's page. An agent out of an area and its owner's alone: no way in the menu
  yet. Each has its own picture: our own DiceBear style „Glaze
  Flowers“ (CC0), seeded by its id (`AgentAvatar`, `generatedAgentAvatar`).
- Agents belong to no area (the user, 2026-12-22) – „Agenten“ and an area's tab list the same ones
  (`keptAgents` in `features/cloud/lib/agents.ts`: one's own, those of the areas' channels, those a
  person named; the rest folded under „Weitere Agenten“). „Neuer Agent“ is `POST
…/cloud/agents/named` (private, `areaId` null). The server still has `areaId`/`shared`/`standing`:
  the areas' own agents stand on them. Not in the side bar's chats nor in „Team“ (the user took a tab for them back the same day).
- „Agenten“ is laid out as Post: the list, wide (`SPLIT_QUERY`) the open agent's chat in the right
  half (`ListSplit`, also Post's „Einstellungen“; route `agenten` with the child `:agentId`), narrow
  the chat alone. The search over the list `yields` ⌘F to the open chat's. It has no tabs („Workflows“ went with what
  agents did by themselves, 2026-12-25).
- `mail-agent-run.ts` lies in a ring (`mail.ts` → chat → `cloud-agents` → `mail-agent-run` →
  `mail.ts`): what it imports at the top must not call into `mail.ts` while it loads, or the API
  does not start.
- An agent is a shared space with **one chat** (its id is the agent's id, its title the agent's).
  Since 2026-11-25 (migration 0185, user: „fass wirklich beides zusammen“) a chat with an agent
  is a Sender conversation: `chat_channels` kind `agent` (`agent_id`, `title`), its messages
  `chat_messages` (the agent's answer: `agent_id` set, `state`/`error`; a person's: `user_id`),
  numbered per chat; who read how far is `chat_members.read_seq` (no own read table). Read and
  written through `services/agent-chats.ts`. Sender's message routes serve its
  messages too – react, edit (own words), delete, quote (`replyTo` on `POST …/agents/:id/messages`) – via `seen(…, agentChats = true)`; writing still goes
  through the agent's route, so `checkPost`/`postMessage` 404 on kind `agent`.
  The web shows both with one `MessageList` (`AgentChat` passes `body` for an old
  answer's markdown); the agent detail serves `CloudAgentMessage` (`agentChatDtos`). Opening the
  agent reads its chats and tells one's own side bars (`readAgentHere`). `chat_channels.agent_id`
  is `set null`, so whatever deletes an agent drops its chats first (`dropAgentChats`:
  `dropAgent`, account deletion). Encrypted columns bind `table.column`: moved to another one, a text is sealed
  anew. Several chats side by side („Neuer Chat“) are gone
  since 2026-11-23 (user: a new topic is a new agent). Members and admins who see the agent write (`canWrite`), others read;
  taking the desk over stays the owner's. Who is there (`here`) and who types (`typing` per chat)
  is in memory only: reading the agent counts as being there (12 s), `POST …/typing` lasts 5 s.
- What agents did in the files lies on their desk („Schreibtisch“, `cloud_agent_files`; nothing new
  comes on it): rows `taken` with `undo` (jsonb): `{}` for a new file/folder or a delete, `{from,to}`
  version ids of a changed file, `{parentId,areaId}` where a moved thing lay; a rename's old
  name is the row's `content`. `undo: null` = no way back. „Zurücknehmen“ = `PATCH …/files/:id
{aside:true}` (`takeBack`, owner only), then `discarded`: trash / restore / rename / move back /
  `restoreVersion` – refused when someone wrote a later version (theirs is not thrown away). No redo. Rows `open`
  are from before and keep „Übernehmen“/„Verwerfen“ (`carryOut`).
- The Cloud app's tabs go by place (`tabOf` in `desktop/cloud/main.mjs`): a page that is no
  place closes its tab and loads in the home tab. A second view of a place needs its address in
  that pattern – an area's agents (`…/bereich/<id>/agenten`) are the area's tab; left out, every
  switch between the two closed the tab and drew the page anew (seen as flicker). The installed
  app carries its own `main.mjs` (app.asar): a fix there needs it built and put in again –
  `CLOUD_OUT=<scratch> sh desktop/cloud/pack.sh` (ad hoc, as the installed one), quit the app,
  keep the old one (zip in `desktop/dist`), `ditto` the new to `/Applications`, `open` it; done
  so on 2026-11-18, the drive stayed registered. That the tab now stays no agent has seen (no
  way to look into the app's window); the pattern is checked by hand.
- An agent's profile panel (`AgentBody` → `AgentWays`) has the tab „Schreibtisch“ once something lies on it – what it did,
  latest first (`DeskItem`, its name opens the thing itself), then what its answers named and
  is not there already (`FoundItem`, „Gefunden“). Tiles or rows. Both open in a new tab
  (`target="_blank"`, the chat stays; a file where Cloud opens it – `fileHref` in
  `features/cloud/lib/named.ts`: a Markdown file as its page, else its details over the files' start).
  The desk is `components/AgentDesk.tsx`; in the desktop apps `setWindowOpenHandler` in `desktop/tabs.mjs` makes that a tab of
  the app where the page has one; in Cloud's app (`app.newTab`) every other page
  gets a free tab as „+“ makes them (`openFree`) – never a window. A `popup` and
  `/api/…` stay a window.
- Agents' cards are the notes' (muted `Item`, four rows of the grid): under the
  title the sheets of what it made – or, with none, how its last answer begins
  (`CloudAgentSummary.summary`, `summaryOf`: links by their names, no Markdown marks, one line).
- An agent's card shows what lies open on its desk as sheets peeking out, like a folder's files:
  `desk` on `CloudAgentSummary` (the first 3, `summaries`), the rest as „+N“. „Agenten“ and the desk each have tiles and rows
  (`slider.cloud.agents-view`, `slider.cloud.desk-view`); the desk's things are drawn as files
  are (`DeskItem`, `components/DeskPicture.tsx`), taking over and putting aside are icon buttons.
- A desk thing's picture is named by the server (`thumbnailUrl` on the desk and on a card's
  `desk`): the small picture of the file it is about once drawn (`picturesOf`: `cloud_nodes.thumbnail` `ready`, pictures and
  PDFs on asking) – a file the agent made too. The page asks for nothing else (`DeskPicture`),
  so a text file not drawn shows its symbol and no 404 – but what an answer only
  names („Gefunden“, `FoundItem`) has no such word from the server: the page asks for its
  picture itself. A person's message has the copy button an answer has (`ChatMessage` in
  `ChatPanel`, in every chat). A chat's `[[file:…|Name]]`
  also ends as `]}` (`NAMED` in `AgentPage`): the model slipped there and the id showed bare.
- Agents are happy flowers: `generatedAgentAvatar` renders „Glaze Flowers“
  (`packages/shared/src/glaze-flowers.json`, every mouth in it smiles) with the style's own grounds and scenes. The
  file is generated in github.com/Root-Bert/glaze-flowers (`npm run build` there) and copied over –
  never edited here. Its brush and glaze look are SVG filters; they render in `<img>` data URIs.
  Admins pick the style in the workspace's settings („Agenten“: „Blumen“ = Glaze Flowers, „Köpfe“
  = DiceBear's „Cameo“, CC0, from the bundled `@dicebear/styles`; `workspaces.agent_avatars`,
  `PUT /workspaces/:id/agent-avatars`). Every agent picture goes through `useAgentAvatars`
  (`AgentAvatar`, calls, menus) – never `generatedAgentAvatar` alone, or it ignores the choice.
- „Bereiche“ › „Personen“ fills the page (`CloudPage fill`), so the page does not scroll, and has
  a full window button (Esc leaves).
- `SidePanel` lives in `components/side-panel.tsx`, always on the right. Cloud's
  file details and, on a phone, its places (`PlacesBar`) are that panel. The account,
  the workspace and „Einstellungen“ from the side bar are one too (`components/menu-panel.tsx`, 2026-12-22:
  the page beside them stays in use): open is the button's own state, not the address – one takes the
  place of a panel in the address (`SIDE_PANEL_PARAMS`, a new one goes in there) and gives way to the next;
  ✕, Esc or the button again close it, not a press beside it. Cutting a picture (`CropPanel`) is one as
  well, but a press beside it or another panel taking its place applies the crop as it stands (`onLeave`);
  ✕, Esc and „Abbrechen“ drop it. ✕ (`SidePanelClose`) stands right in every panel's head, the thing's name left
  (`PanelHead`, `components/panel.tsx`; the user, 2026-12-27). There is no `Sheet` any more (2026-12-22): a panel is a `SidePanel`.
  Deleting (the user, 2026-12-22): what goes into the „Papierkorb“ – files, folders, pages, nothing else has
  one – goes at once, unasked (`ui.trash`), and comes back from there; no toast (the user, 2026-12-25). All else asks first
  (`ConfirmDialog`), and so do „verlassen?“, „entfernen?“, „abmelden?“: in a popover right where it was
  asked for – in the menu's own place (not under its item, the user, 2026-12-25), the button, the row of a ⌫ (`lib/asked-at.ts`) –, never at the window's
  edge. A mail's „Löschen“ asks: Post's „Papierkorb“ is the mail server's folder, ours is gone for good.
  Settings are one side panel only (the user, 2026-12-22: „Einstellungen Fullscreen … komplett gelöscht“),
  „Einstellungen“ (`shell/PreferencesPanel.tsx`; tabs Profil – one's account, signing out, the version –, Workspace – all of it
  in one tab, no panel of its own any more (`useWorkspaceTab`) –, Darstellung, Benachrichtigungen, Post, Dateien; the user, 2026-12-27).
  The workspace's logo in the side bar's foot says which one is open and leads to its tab. `/einstellungen`, `/konto`,
  `/w/:id/einstellungen` are gone; the one page of settings is Post's (`/mail/postfaecher`). From anywhere:
  `openSettings(tab?)` (`lib/settings-panel.ts`), never an address; without a tab, and by the gear, it opens on Profil.
  A new setting goes into the tab it belongs to. It is `shell/layouts/SettingPanel.tsx` with the parts in
  `components/settings.tsx`, on the rows of every side panel (`components/panel.tsx`): each tab a `SettingView`, a group
  under a line that names it (`SettingGroup`; `named={false}` where the tab says it), every value at one right edge without
  a frame (`SettingSelect`, `SettingTextField` with a pencil), a whole row pressed where it does one thing
  (`SettingAction`). No cards, no folding, no ⓘ. A row is 32px, 4px apart; with a hint under its name (`hint`, only where
  name and choices do not say what follows) two rows, the hint close under the name; things one sets are two rows each anyway (`SettingGroup spaced`). The search in the head (`ViewSearch first`) goes over all tabs: a
  `SettingRow` shows where its name, hint or group's name match (`words` where the name is not plain text, or was another
  once), a group without a hit goes. On a phone the sheet hides the head, the tabs stay and scroll sideways, and the search
  floats at the sheet's foot in the look of the pages' (`MenuPanel` › `panel-search`, a `SearchRowProvider`; the user,
  2026-12-27) – over the keyboard as that comes, gone while another field is typed in.
  The side bar's state is both apps' („Darstellung“).
  Made for who sets them (the user, 2026-12-22): a choice shows what it does – an icon before its
  name (`ValueChoice`), else a sample (`MotionSample` in the row under it, a file's name with or without
  its ending as the hint, „Ausprobieren“ → `tryNotify`, „Anhören“); a single voice is said, not offered in a select.
  Profil and workspace open with who it is (`SettingHero`: picture, name, one line, its buttons), each fact said
  once; a text is kept as its field is left (no „Speichern“); a role is picked in the member's row; the storage's
  rows are `CloudOverview.storage` (its parts add up), one bar in its parts; the areas are a group of their own. The overview's sums
  count different things (dev data, 2026-12-22: `byArea` 24 MB = the nodes' own
  `size_bytes`, `storage.usedBytes` 3.3 GB = all blobs, former presentations included): never beside each other as one.
  Tabs keep their names however narrow the row and scroll sideways (the user, 2026-12-23); only the
  page's one action drops its name (`ListToolbar`, `CalendarToolbar`). List/tiles/columns stand at the row's right
  end, after everything else, and tiles start right under the row, none left free (the user, 2026-12-24).
  On a phone there are only list and tiles (`useCloudView`), and „Ansicht“ in the dock opens no menu: every tap goes
  on to the next (the user, 2026-12-27). Files have no filter by kind (the same day: „unnötig“).
- What a click did is said at the click where there is room, never in a toast.
- „Agenten“ (`/w/:id/dateien/agenten[/:agentId]`, side bar row under „Zuletzt“): `services/cloud-agents.ts` +
  `routes/cloud-agents.ts`, tables `cloud_agents`, `cloud_agent_files` (chats: Sender's). Who looks or
  comments (`viewer`, `reviewer`) makes and writes to none. Its owner renames it („Umbenennen“,
  `PATCH /cloud/agents/:id/title`, `cloud_agents.named`). A desk file's original is shown only to who may see that file.
  Old answers name things as `[[file|folder|area:<id>|Name]]` (`presentation:` from before opens as a file's
  details): links in the text, listed beside the chat („Gefunden“) – read from the answers, kept nowhere.
- Side panels in Cloud (details, AI) take the whole height and carry `data-cloud-panel`. The path
  (`CloudPage` crumbs) sits absolutely in the gap under the header, so every title is at 104 px.
- The page stays where it is under such a panel (the user, 2026-12-22): picture, lists and content lie on
  under its glass (`panel-glass`, index.css: glass – 50 %, blur 12px: pictures can be made out, words not be read –, a plain border and
  a shadow); only the head's rows give way by a margin (`useGiveWayToPanel`, from `lg`), as long as
  the panel slides (`useStepAside`). Sideways the page scrolls out from under it (`useRoomBesidePanel`: empty
  room right of `CloudPage`'s content, out of the flow – nothing gets narrower), from over any scroller in it;
  `CalendarStrip` takes the wheel itself and moves the page first, then turns the days.
  The panel's width is `w-panel`: 30% of the window, 32–64rem. No opacity
  transition on what a panel stands in: under a fading parent `backdrop-filter` only shows at the end. It
  stands flush with the window's right edge and its whole height, `rounded-3xl` only at the left (the user,
  2026-12-22), its first row 8px down (`pt-2`), level with the page's.
  A panel mounts only once all it shows is loaded (`Preview` as `TodoPanel`): no skeleton swapped in.
  „Einstellungen“ too (`PreferencesPanel`): code and answers are fetched as the side bar comes, and it waits for
  them (`MenuPanel loading`). No `React.lazy` in a panel: it shows nothing at first even once fetched, so the panel
  slid in empty and its rows popped in.
- A `SidePanel` slides in and out (`usePanelSlide`, components/motion.tsx): from out of the
  window, no fade, as far and in the same frames as the head's buttons (`beside-panel:`, index.css) – 8px
  between them all the way. Never move it by `translate` or `transform` themselves: the compositor draws
  those a frame ahead of the buttons' margin (seen in screenshots only, not in `getBoundingClientRect`).
  Its place renders
  `<PanelPresence>` always, with or without the panel in it – never `return null`, or it is gone at once.
  Going, it is `inert`, `data-exiting` and no `data-cloud-panel` any more, so the head's buttons come back
  along with it. Another kind of panel opened for it (to-do → event) takes its place without a slide
  (`usePanelStay`); while that one loads (`<PanelPresence loading>`), the old one stays.
- Swiped sideways (trackpad, finger) a `SidePanel` follows to and fro (`usePanelSwipe`, 2026-12-22), the
  head's buttons with it: both read one number (`--panel-out` on the panel, `--panel-away` on each part that gives way),
  `--panel-ms: 0ms` holds their transitions meanwhile. All the way out it stays mounted
  till the swipe is over – a trackpad runs on for up to a second: counted from arriving out, the time was
  up before one could swipe back – and `oneFaster(ms)` more (150 ms at the default 300). Till then any
  swipe sideways, wherever the pointer is, brings it back; only then `onClose`, which every `SidePanel` needs. A swipe begun over the panel is the panel's to its end, the trackpad's
  running on too – else the page or `CalendarStrip` under it moves.
- The phone's sheet follows the finger down by the same `usePanelSwipe` (the user, 2026-12-23): from its
  handle (`ui/drawer-handle.tsx`, in the caret's and a `MenuPanel` title's place; a press closes), or
  from anywhere once what is under the finger is scrolled to its top. The button the swipe began on moves along
  under the finger, so React Aria would press it: the swipe sends it a `pointercancel`. Not shadcn's
  Drawer (Vaul): a modal dialog of its own beside `SidePanel`. Tried in the simulator with `touch_path`.
  Its `touchmove` listener, not passive, is on the panel from the start (2026-12-26): one added only in `touchstart`
  Safari often noticed too late – no move could be prevented (`cancelable: false`), the whole page came along down.
  Up where nothing under the finger scrolls (`scrollsIn`) the sheet holds the finger too: `overscroll-contain` does
  nothing on a list too short to scroll, the page behind moved.
- The phone's sheet is opaque (`panel-sheet`, index.css), not glass (2026-12-25). The keyboard lies over its foot
  (`pb` = `--keyboard`) and it is marked `WITH_KEYBOARD`: its head stays in the window, and it glides along. Going down
  its lower edge would be seen, so it goes on below the window as shadows of its own colour. A panel's head
  on the phone: title left, no room above it but the handle's.
- Let go, sideways or down, a panel moves as Apple's sheets: where the kick would run on to decides out or in, a critically damped
  spring (Motion's) takes over at the swipe's speed. A trackpad does not say when the fingers lift: `runsOn`
  tells it by the smoothed speed fading – by single steps it fails, Chrome bundles them unevenly. Waiting for
  the wheel to go quiet instead looked like a stop and a start anew.
- Esc gives the focus back to the button that opened a panel, dialog or menu; clicked open, it shows no
  ring (`watchEscapeFocus`, `lib/dom.ts`: `data-ring-off`, which index.css' `focus-visible:` and
  `data-focus-visible:` variants skip) – nor does a card or row that kept the focus beside its panel.
- Side bar open and folded are the same bar (the user, 2026-12-16: „exakt gleich“): every row and
  button 36 px high, folded 36 × 36; each icon on the same pixel in both (rows `pl-[9px]`, as a
  36 px square centres an 18 px icon); no lines between its parts, a free row. Under its head it
  is one list that scrolls as a whole – no parts to drag or scroll on their own (they were, with
  handles, till 2026-12-16). Opening only adds the words to the right – change both or neither. „Aktuell“ is a row as
  every other; the picked row, whichever, stands on the ink (`bg-primary`: black, white in the dark,
  its words and counts in `on-ink`), as the open row of a list (`openRowClass`) – no row has a look of
  its own (2026-12-17). Tried in shadcn's grey accent on 2026-12-24 and taken back the same day: the
  user wants the strong contrast.
- The side bar folding (256 ⇄ 36 px, `sideBarNav`) moves the page, it does not resize it: the
  column takes its new width at once and its margin eases with the bar (`--bar-at`/`--bar-to`,
  `side-bar-folded`, index.css), so it reaches past the screen (`#root` clips) or short of it for
  300 ms. `useSideBarMoves` fits the toolbar in that frame with `--morph-duration: 0s`
  (`data-bar-moves`): labels morphing at the new width wrapped the row. Before, the bar's width
  transition resized the page every frame – tiles grew and shrank on the way (2026-12-16).
- No „Entwürfe“ (the user, 2026-11-19: „es soll doch kein entwürfe geben. datein landen erstmal
  in Meine datein. außer natürlich die werden direkt aus einem Bereich/Ordner heraus
  erstellt“). The area `cloud_areas.home` went with migration 0129 (its files, events, agents
  and channel moved to the workspace's own area; its area channel became a channel „Entwürfe“
  there when that had one). A new file lies in its maker's own files, so only they see it – made
  from a folder or an area it lies there.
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
  area's crumbs start at its topmost area, never at „Bereiche“, and end with the tab one is on
  („Local › L-Unterbereich › Dateien“, `areaTrail`/`areaTabTrail` in `lib/areas.ts`; the user,
  2026-12-25): the areas in it lead to the same tab of theirs, a page to its „Seite“, a folder to
  „Dateien“. Every Cloud page has a path, and it starts at the
  side bar's row that is lit: the places of their own (Zuletzt, Dateien, Agenten, Aufgaben,
  Kalender, Post, Entwürfe, Verbindungen, Übersicht) their name alone – never „<Workspace> ›
  Agenten“, which read as the workspace area's agents (the user, 2026-11-23). An agent or folder
  follows the way one came (the user, 2026-11-24, after trying home-only paths – „springt hin und
  her“): opened from „Agenten“ „Agenten › <Agent>“ with „Agenten“ lit; from „Dateien“ (any tab)
  „Dateien › <Bereich> › … › <Ordner>“ with „Dateien“ lit; from anywhere else (its area, a link, the search)
  through its home – (agents, since 2026-12-22, always „Agenten › <Agent>“) – an area's folder its area, one's own „Dateien“, a shared one
  „Geteilt“. How: `useOpenedFrom` (the page before, from `CloudLayout`'s `PageBefore`; kept in the
  history entry's state, so reload and „Zurück“ keep it; passed on to an agent's call and a
  folder's folder) and `CloudPage`'s `barRow` → `useCloud().barRow` → `NavRow`/`AreaRow` light
  that row alone (rows of the thing itself – its chat, a pin – by address).
- „Dateien“ is one file system (the user, 2026-12-24): its top called „Dateien“ (`FILES_NAME`; not as
  the workspace, whose own area is a folder in it – „Firma › Firma“, the user, 2026-12-25), no choice of areas
  over it. At its top (`/dateien/meine`) lie every area under no other as a folder – the root area
  and one's own too, an Unterbereich in its area's folder alone (`areasUnder`) – and the files in no
  area; `?von=<id>` / `?von=meine` opens an area as such a folder, the path (`filesTrail`) leads back
  up. The files in no area have a place of their own: a row of `cloud_areas` with `top` (migration
  0235, one per workspace, made by `cloudContext`, `home.top`, called „Ohne Bereich“ where a place is
  named), open to the workspace. So rights, „Papierkorb“, search and sync treat it as any area, but
  it is none: left out of `placeAreas`/`listAreas`, refused by `requireArea` (files ask
  `requirePlace`) – no chat, calendar, to-dos, agents, people or areas under it. What is added or
  dropped at the top – on the side bar's „Dateien“ too – goes there, seen by the whole workspace. Files are dropped onto an area's folder
  as onto any (`useFileList`'s `areas`). „Verschieben“/„Kopieren“/„Ablegen“
  (`DestinationDialog`) is the same in small: its top is a place to put things too, path and marks as there, and its three
  views – drawn with the page's own parts (`FolderTile`, `Columns`), the view kept apart from „Dateien“'s. The query waits for that place's id: asked without an
  area the server lists one's own files. „Notizen“ and „Aufgaben“ keep „Alle“ and their choice.
- Cloud's pages do not scroll the window: `CloudPage` is as high as the window leaves, header
  and tabs stay, the content scrolls in its own box (the selection box's `scroller`). `fill`
  (the start page) gives the content that height, so its list and „Aktivität“ scroll each in
  itself from `2xl` on. An agent's page
  drops `fill` there: its chat keeps a fixed height (`100svh-20rem`)
  and the cards follow when the page scrolls – squeezed, its first line lay in `roll-away`.
- What is `absolute` or `sr-only` in a list that scrolls needs a `relative` parent in there, else it counts to the
  page's height and the page scrolls too: the hidden drag buttons (`GridListItem dragLabel`) did so on the board
  (2026-12-28). Seen only by touch – with a mouse `restingRowClass` (`content-visibility`) holds them.
- A phone (`NARROW_QUERY`) has no header, a bar at the lower edge instead (`PlacesBar`, the user,
  2026-12-23): Mail, Team, Aufgaben, Agenten, Bereiche. Swiped sideways it shows all the other places
  (the user, 2026-12-26; before: a sheet, the bar held) – those the side bar's profile has on, in its order (`arrangePlaces`) – and last
  „Einstellungen“ (the user, 2026-12-27; before: „Profil“, now its first tab), the sheet of the side bar's gear, the workspace a tab in it.
  Five are seen, as before there were more: at its start it looks no different (the user, 2026-12-26; four and a half with a fade was tried). It stops with
  whole places only (`snap-mandatory`), each one a finger brings by is felt on Android (`stepTick`; an iPhone lets no web page vibrate). An open place out of
  sight comes into it by as little as it takes (`showPlace` in motion.tsx). Folded the row does not scroll and forgets where it stood: `BarFoldMove` puts it back before it measures.
  A swipe is no lifted finger (`pointercancel` comes as it begins): the wait to fold goes by `touchend`, and anew while the row glides on.
  Pinned folders and mails with colleagues only, rows of the side bar, have no place in it: on a phone the former are in „Dateien“, the latter in
  „Gesendet“, the chat with the colleague and the search. „Anpassen“ and „Schnellwechsel“ are the side bar's alone. A press on the open one
  leads to its start. While the bar is there
  `--app-foot` (index.css) is the room it takes: whatever is as high as the window, or stands at its foot,
  leaves it (`100dvh - --app-foot`). It floats, and lists roll on under it: they reach
  down over it (`LIST_AT_FOOT`) and end above it (`LIST_FOOT_ROOM`, or `pb-(--app-foot)`); a field at the
  foot stands above it. It looks the same on every phone (the user, 2026-12-24; before: imitated Liquid Glass
  on an iPhone, Material 3 elsewhere – Safari cannot bend what lies under it, the drawn light looked false):
  the ground of shadcn's popover on a soft shadow all round, no line, the open place black as in the side bar. The screen's corner
  radius is not told to the web (looked up 2026-12-24: css-env-1 and Chromium have only insets, w3c/csswg-drafts#6259
  is open), so the bar is a pill with the same gap at the sides and below (`--bottom-nav-gap`). The sliding mark (`SharedElement`) stands beside the
  link, not in it: made anew with it, StrictMode's second run leaves it where it slid from, over
  another place, whose taps it takes. It fades while the keyboard is on the screen
  (`useScreenKeyboard`). The page's search floats over it (`searchRow`): `PlacesBar` holds an empty box beside the `nav`
  (`BottomNav fieldRef`), `CloudLayout` hands it down (`useBarField`), `ViewSearch` fills it by portal; filled, its row
  counts in `--app-foot` (`--bottom-nav-field`). Over the keyboard the box stays, the same element – made anew it would
  lose the focus and close the keyboard – and `--app-foot` is `--keyboard` and that row; typing in another field hides it.
  The box glides there and back (the user, 2026-12-24). iOS tells of the keyboard only when it is halfway up, so a tap makes the
  room at once by the last one's height (`expectKeyboard`; the first after a load comes out from behind it), and the field is
  focused with `preventScroll` (`typeInto` in `ViewSearch`): else iOS pushes the whole page up, and taken back it drops and slides.
  A page chosen, bar and search take one row (`useFoldOnScroll`; the user, 2026-12-24), ten times
  „Animationsdauer“ later (`WAIT_TIMES`), so one can go through the places first – or with the first step a finger scrolls: the bar a circle with the open
  place's icon, a press on it opens it (it does not lead anywhere), and from then on it goes by the scrolling – down folds,
  up opens – till the next page. Loaded, or opened by hand, it waits the same and folds. Loaded on a page deeper than a place (`deeper`, `usePlaces`) it starts folded; on a
  place itself open. `--app-foot` stays the same folded or not: another height would scroll the lists.
  On a page deeper than a place the circle is a button back instead, to where `PageBack` says (`useBarBack`; `BottomNav foldedLink`; the user, 2026-12-25): the places open again from the place itself.
  Folding moves only `transform` and `opacity` (`BarFoldMove`, 2026-12-25): as `width`, `left`, `flex-grow` it was laid out
  and painted in each frame. Measured in Chromium: the main thread held for 200 ms on the way, it goes on. Looked up, not tried
  on a device: WebKit draws pages at 60 a second at most, in an installed web app whatever its flag says (webkit.org/b/272226).
  Keep layout properties out of it.
  Opening, a place is pressed where it will stand from the first moment on: only its icon, word and mark move, not the link, and
  the search's box takes no taps till then (the user, 2026-12-25: with the links moving too, a quick tap met nothing or another place).
  The dock's buttons go along (the user, 2026-12-25: they had just appeared): with a search its field narrows to the whole dock
  and they come out of its icon; without one the bar parts in two. Going, they and the search's words are pictures (`bottom-nav-leaving`, `-words`).
  To measure, build with `NODE_ENV=production`: `e2e:bundle` holds React's development build, whose render is about four times as slow.
- What stands alone beside that circle is a circle too, at the right, not as wide as what is left (the user, 2026-12-24):
  the search till one taps it (`data-wanted` on `ViewSearch`; the unseen field itself takes the tap, so iOS brings the
  keyboard), and a single action, its icon alone (Entwürfe has only „Suchen“). A file picker (`FileTrigger`) there needs a box around it:
  its hidden input counts as a second button (`LibraryPage` `whole`).
  What is made on a place with its search there stands left of the search's circle, both one dock (`BarMake`,
  `useBarMake`; the user, 2026-12-25): the actions' box reaches under that circle, which gives up its shadow. Gone while
  one searches and faded in once the search has its place; with the bar open it is not seen.
  „Suchen“ is the last at the right in every dock (the user, 2026-12-25): `order-last` in `ViewSearch`, nothing else has it there.
  Post and Notizen have their filter there, between „Neu“ and „Suchen“ (the user, 2026-12-25 and 27), Dateien, Kontakte and Bibliothek
  „Ansicht“ (`ListToolbar`); sorting stays in the head (`SortMenu`).
  A menu opened from the dock stands over all of it, level with its right end, 8px off (`useBarMenu`, spread on `DropdownMenu`;
  the user, 2026-12-25). A menu of one part has no heading; from two parts on each has its own.
  Agenten makes two things there, „Agent“ and „Auftrag“ under their icons – then the magnifier has „Suchen“ under it too
  (`ViewSearch`; the user, 2026-12-25). What is drawn in that circle takes no taps: they are the unseen field's.
- Beside that circle, where no search stands, is a bar with what one does on the page (the user, 2026-12-24): at the
  right, as wide as its buttons, from four on (five with the circle) all that is left (the user, 2026-12-25), looking
  like the places' own – icon over word, no filled button. `BottomNav actionsRef` is the box;
  `useBarActions` hands it on, `PageTools` and `BarActions` fill it by portal. With the bar open the box is hidden, and
  its buttons are not in the head either (the user, 2026-12-25; before they stood there meanwhile) – so the bar must
  always fold by itself, on a short page too: loaded or opened by hand it waits as with a page chosen. A button there is a `PageAction` (or `HeadButton`, `ActionMenu`): `useInBar` tells
  them, each has a short `word` – five side by side leave about 50px each. A plain `Button` or `SegmentedControl` does
  not belong there (`PageTools inHead` keeps one at the top); a place's settings stay in the head. So does the
  menu of a chat and of an agent („Mehr“), at the right end of „Chat | Dateien“ (`TabsEnd`; the user, 2026-12-24), and that
  of a mail and a note, at the right end of the first row (`PathEnd`, `PageBackRow`; the user, 2026-12-25). Search, call and menu are the
  chat's in both tabs: `ChatPage` shows `Conversation files` in „Dateien“ too, which then marks nothing read. The faces of
  a group stand on a phone only behind „Personen …“. The search opens in
  the search's box; over the keyboard the bar is only hidden, not emptied: moved, its open menus would go. A mail
  written on a page of its own (no list beside it) has „Senden“ in its head (`SendMailButton`) – there was none. A new mail on a
  phone has it in the bar with the clip, „Löschen“ in its head (the user, 2026-12-26) – and „Senden“ up there too while the keyboard
  hides that bar (`useScreenKeyboard`).
- Holding is felt and never mixes with scrolling (the user, 2026-12-24): `useRowMenu` starts `holdDown`
  (`components/motion.tsx`) – nothing for 100 ms, then a ground and the thing going down until the menu opens
  (`holdMs`: one choice slower than the „Animationsdauer“, 500 ms at 300; the user, 2026-12-25), a tick of
  `navigator.vibrate` on Android (`tick`, `lib/press.ts`; a timeline's line lifted has it too). Set longer than 500 ms,
  React Aria's own long press would come first and pick the row: it is ended at 500; Android's `contextmenu` waits for ours.
  An iPhone has no vibration for web pages: a script's click on a hidden `<input switch>` (`web-haptics`) ticks no
  more since iOS 26.5. What is left (`ios-haptics` 3.4 `hapticDrag`, read in WebKit's `CheckboxSwitch.cpp`, not tried on a
  device) needs a real switch under the finger, which takes the touch – the list would not scroll – and ticks only as
  the finger moves. The menu hangs right under what is held, so no option lies under the finger (it was „Löschen“
  now and then), never over it, however little room is left at the window's foot – no least height (the user): it is cut to
  the room, and the list scrolled for more. What stands over the veil is a picture of what is held (`twinOf`): a hole in the
  veil shook around the row, which the browser scrolls a frame ahead of any script (seen only in a screencast of a touch
  scroll, never in rects read by script). The list behind it scrolls meanwhile, on what is held too, and takes both
  along (`useHeldMenu`; the popover is `isNonModal`, so nothing of React Aria's locks the page – a tap beside is
  caught at the window and only closes); at its end the list gets room for that (`makeRoom`, read by `roomOf`: the chat,
  which keeps to its end, must not take the room for it). Scrolled out of its list, the menu closes.
  A sub menu opens under its row on a phone, over the rest of the menu (above it without room below), its chevron
  down: beside it, it ran off the screen (`…SubContent` in both menu parts, `NARROW_QUERY`). Its options
  are as high as a row for a finger (`pointer-coarse:min-h-(--row-height)` in shadcn's menu, select and list box parts;
  all the user, 2026-12-25). What ends a press is heard at the
  window (`pointercancel`, a second finger, a finger's scroll of a box around the row – not the app's own, messages
  moving up while an agent writes: `scrolledByFinger`): heard only at the row, a menu
  opened now and then in the middle of a fling, and the next touch picked „Als Spam“ in it. A touch that stops a
  list gliding (`stopsGliding`, `lib/press.ts`) is no press at all, as in Android's `ScrollView`: no menu,
  nothing opened – React Aria's own long press ended too (`dropPress`), else it opened the mail. React Aria's
  Virtualizer has its rows' `pointer-events` off till 300 ms after the list stands: a mail held right then did
  nothing, so they stay on for a finger (`MailInbox`). Measured with Chrome's `Input.dispatchTouchEvent` and the simulator (`touch_path`). Trying
  such things on the dev data: block every request but GET first.
- „useCloud must be used below <CloudProvider>“ on an open page right after a file was saved (by `touch`
  alone, 2026-12-24) is Vite's swapping in the dev server, not the app: reload. Its safe area needs `viewport-fit=cover` (`index.html`): without it iOS says 0;
  with it `#root` keeps the sides clear of the camera when turned.
- Safari paints no `::highlight` on text with `user-select: none`, and where a selectable part stands in one that is
  not it paints that whole part (iOS 27.3 in the simulator, 2026-12-31): the chat's search marked nothing on a phone.
  While words are marked (`MessageList`, `marked`) a message is selectable but for the finger on it (`:active`): held, iOS
  selects nothing and the menu opens; `selectstart` cannot be prevented there, iOS does not send it.
- A chat's field lies over its messages (the user, 2026-12-23): `MessageList foot`, sticky in the list's own
  scroller, the messages rolling on under it down to the window's foot; who writes stands under the last
  message (`after`), no line is kept free for it. In a side panel (`ThreadPanel`) `--app-foot` is 0; in the phone's sheet the room under its field.
- A phone's keyboard lies over the page (`useRoomOverKeyboard`, called in `CloudLayout`): `--app-foot` becomes its
  height, `data-keyboard` stands on `html`, and iOS' push of the whole page is taken back where the field is seen without
  it – a field in a list's row under it: the list scrolls the row over it first (`scrollRowOverKeyboard`; the user,
  2026-12-26). Counted by `html`'s `offsetHeight`: in an iPhone's installed app `clientHeight` is a status bar short.
  Another height scrolls a list by itself and that scroll event comes before the ResizeObserver: `MessageList`
  compares heights (`seen`) before it takes one for a finger's. The bar with arrows and a tick over an iPhone's
  keyboard is WebKit's, for every field of a web page; only a native app can take it away. The codes and
  passwords iOS offers over the keyboard are its own too: nothing can be set for a `contenteditable`.
  Android's Chrome as a tab counts what is seen 24px too high (the gesture bar); installed it is right.
- The page goes over the keyboard and back as one movement (`glideWithKeyboard`; the user, 2026-12-25): laid out at
  once at its goal, then what is marked `data-with-keyboard` glides there by `transform`. A tap into a chat's field makes the room itself
  (`tapOverKeyboard`), by the last keyboard's height (kept in the browser; the very first on a device comes with iOS' push). iOS asks
  where the caret is all the while the keyboard comes, a `transform` on its way counted in, and pushes the whole page where
  that is under it: so the real field stands at its goal, not seen, and a copy goes the way (`fieldAhead`). Seen only in
  a recording of the simulator (`simctl io … recordVideo`), not in a screenshot; the first tap after a load of the dev server jumps (cold).
- What scrolls sideways (tabs) needs `overflow-y-hidden` too: `overflow-x-auto` alone makes the other way `auto`,
  and the tabs' underline reaches out a pixel, by which a finger moved the row up and down.
- iOS' bar over the keyboard (arrows and a tick) cannot be turned off from a web page, installed or not – no CSS, no
  attribute; only a native shell can (Capacitor's `setAccessoryBarVisible(false)`). Looked up 2026-12-24.
- Post's list on a phone (`PHONE_QUERY`; the user, 2026-12-23): a mail takes two rows of the grid (`twoRowsClass`) – sender,
  date and the tick, under them subject and, below the tick, the label, its coloured icon and name (`MAIL_LABELS` › `ink`) without a pill (`MailLabel` `plain`; the user,
  2026-12-24) – so every second line starts with its subject. „Inhalt“ and „Anhang“ are
  not there. Its height is told to the Virtualizer too (`mailRowSize`). The same on a tablet while its list is
  narrower than 40rem – upright, or a mail open beside it (`useNarrowList`; the user, 2026-12-24) –, there under a
  head of sender, subject and date. The picture is `sm` in the first line, the second starts at the row's left (the
  user, 2026-12-24). A computer keeps its columns however narrow. Turning between one line and two (the side bar
  folded, a mail opened) is „Umbrechen“ (`useReflow` in `components/motion.tsx`): parts are matched by `data-part` –
  the same name in both layouts and on the column heads' `ColumnLabel` –, `MailRowsLayout.turning` says which rows
  are drawn meanwhile, and the open or topmost mail keeps its place. `useReflow` sets min/max-height, never
  `height`: Motion writes that again. Growing in, Motion leaves a mail's
  row at `height: auto`: what it holds must be a whole row high – measure with movements on.
- Post's rows swiped by a finger, as Apple's Mail (`SwipeRow`; the user, 2026-12-24): to the right „Erledigt“ and
  „Später“ (in the archive „Posteingang“, in Spam „Kein Spam“), to the left „Löschen“ and „Spam“ – the row's
  menu actions themselves, so „Löschen“ asks there too. `touch-action: pan-y` leaves scrolling to the browser, which then
  does not end React Aria's press: `cancelPress` (`lib/press.ts`) does, or letting go opened the mail. A
  Virtualizer's row is what `fixed` in it counts from: a menu's point goes into `body` (`ActionContextMenu`).
- Between two, several messages in one minute: only the last says when (`timeBelow` in `MessageList`; the user, 2026-12-28).
- A chat's messages the same (`SWIPES` in `MessageList`; the user, 2026-12-25): to the right „Antworten“ and „Thread“, to
  the left „Löschen“ (one's own, or who manages) and „Weiterleiten“ – what its menu has not, is not there. What scrolls or is dragged
  sideways in a row (code; a voice message's line, only read) keeps the finger (`takesSwipe`). A message stands in `SwipeRow`,
  which is `relative`: no `offsetTop` of it; by touch always, its menu there or not, else it is built anew. Held, name and time come out with the bubble (`data-lift-room`, `atRest`).
- Page heads on a phone (`PHONE_QUERY`, below 640px; the user, 2026-12-23): what stands right in a
  page's toolbar – search, filter, „Hinzufügen“ – goes into `PageTools`, which puts it at the end of the
  path's row at the top (`usePathEnd`), so the tabs have their row to themselves and scroll; the search
  is folded there too, and open the row is its alone (X closes it) – but what has its place beside the bar at the lower
  edge stands only there (the user, 2026-12-25). Every place – not Aufgaben, nor a folder or an area, whose bar never opens – (`CloudPage` ›
  `searchRow`; the user, 2026-12-24: Post, Team, Bereiche, Agenten, 2026-12-27 the others) has it at the lower edge instead, always open, floating over the bar in its
  look. Never `max-sm:flex-wrap` a toolbar again. No path there and no button back but the bar's
  (`PageBack barOnly`, drawn all the same: it tells the bar where to): to the nearest page over this one in `crumbs`, else to its place
  – so a deeper page needs its `crumbs` right; a place itself has none.
  The head on a phone (`CloudPage` › `phoneHead`; the user, 2026-12-26): the page's buttons at the right of its first row, the
  title in the third, on the picture – up beside the buttons as the list is scrolled, px by px with the finger, so one
  sees where one is. A chat opens at its end, the title up, and so does a day scrolled to its hour; a list that does not
  scroll leaves the head open. Another tab changes nothing about it (the user, 2026-12-27): open it stays open, up it stays
  up – the next list begins scrolled as far as the head was out (`kept`), once it is long enough (it may still be fetched:
  `TAB_ARRIVES`), else at its start. Measured with a tap: Playwright's `click()` scrolls a sticky tab's list back first.
  The head stands in the list itself and is `sticky` (`useHeadRide`, `[data-head-host]` in
  index.css), so the browser moves both as one: the page draws it into one element (`createPortal`), which the hook hangs
  into the list to be seen, and takes out again where there is none and while a tab slides (`TAB_LEAVES`: before its
  picture is taken). The list reaches up behind the head to the screen's edges and begins with as much room. A new list on
  such a page: `head-list head-room` on what scrolls, `head-wide` on a box around it that cuts off sideways, and in
  `UnderHead` (`lib/head-row.tsx`) what stands between head and list (column names, pinned messages, a search). The
  board's and the columns' lists stand side by side: the head stays open there. A calendar's pages are swiped sideways, the
  head must not go along: there it is moved by a view timeline of a mark in the list (`data-head-mark`).
  Tried before, each worse on an iPhone (frames of a video, how far the head was off its list): folded by a class – the
  list got higher under the finger and stopped; put by `scrollTop` in JS – 27 of 74 frames off, up to 43px; a scroll
  timeline – Safari 27 keeps the length the list had at first; a view timeline – 5 of 74, up to 5px; sticky – none, also
  with the page's scripts blocked. `getComputedStyle` and `getBoundingClientRect` show none of that: record a video, in the
  installed app. Pulled down past its start the list shows the colour of the picture's upper edge (`StatusBarGround`) – read
  after `decode()`: at `load` an iPhone still draws nothing, which reads as black. An area's
  pages (`/bereich/:id…`) stay as they are, their title is in the second row: the head keeps its height from tab to tab. An opened mail is
  such a page too (`MailThreadPage`; the user, 2026-12-26), without the picture's row (`neverCover`): its subject goes from the
  second row to the first; its reply and „Später“ stand in `UnderHead`. A new mail and „Neu“ scroll under no head: they start in
  the first row, `PageBackRow` only tells the bar where back leads. The page starts at the top without a gap (`--page-top`, 8px wide; an iPhone's
  installed app: the status bar's height, behind it only the picture's ground, drawn out of its first pixels
  (`COVER_GROUND`), so what it shows stays below the clock – `black-translucent`, index.html) and its
  picture goes to the screen's edges; what stands on it keeps 8px at the sides. What is made there is
  `HeadButton`: without room for its word shadcn's square icon button, not the word hidden in a wide one.
- „Bewegung reduzieren“ in Safari's engine (2026-12-27): `transition-duration: 0.01ms` on `*` gave every element a transition
  for everything, and a height set by a variable kept its old value in it – the phone's head stood 40–50px off after 6–9
  of 23 tab changes. It is `0s` now: none starts.
- Behind an iPhone's status bar (2026-12-23, iOS 26.5 in the simulator): iOS takes the style over as
  the app is put on the home screen – an older icon keeps the white bar till added anew. The clock is
  black in light, white in dark, whatever older guides say. Started cold, iOS counts the window a
  status bar too short (the bottom bar floats too high): `html`'s height in the installed
  app (index.css) puts it right. A page outside `CloudLayout` needs `pt-[env(safe-area-inset-top)]`.
- Under an iPad's status bar the installed app does not lie (2026-12-24): iPadOS blurs what is near the
  bar, on a real iPad down into the page's head. `theme-init.js` sets the style to `default` there (an iPad
  calls itself a Mac with a touch screen) and `data-ipad` on `html`; `.ipad-bar-ground` (index.html,
  index.css), a fixed strip 12px high that paints nothing, gives the bar the page's colour. Measured in the
  simulator (27.3) with a page scrolled under the bar: `black-translucent` blurs with or without the strip,
  `default` blurs without it, only both together are clean. In our own pages the simulator never showed the
  blur, the user's iPad did. An icon added before keeps `black-translucent` and the blur: remove and add it anew.
- No chat focuses its field as it opens on a touch screen (`Composer` `focusOnOpen`, 2026-12-24; a mail's
  „Antworten“ does, `asked`): the
  tap has to be what focuses it. Focused by script before, an iPad on which the Pencil was used last
  seems to keep the Pencil's small keyboard for the finger too (the user's iPad; no Pencil in the simulator to
  prove it). Which keyboard comes is iPadOS' choice, a web page has no switch for it.
- Tabs switch by `TabSlide` (`components/motion.tsx`; the user, 2026-12-24), on a phone too. What goes out is a copy of
  the last page's nodes (`data-tab-left`, inert, gone after the slide), taken in `getSnapshotBeforeUpdate` or as the
  page unmounts – so it works between an area's tabs, which are routes of their own. The copy is kept per row of tabs
  (`TabPlace.of`): a `TabSlide` lies in another one („Notizen“ in an area), and with one copy for all the inner one
  took the outer one's – every way to and from „Notizen“ stood still (2026-12-31). Both start in one frame, once
  the next page is drawn (two quick frames, at most one movement's time; while it is fetched the last one stands, 2 s at most), by `element.animate`: Motion's `x` runs in
  script, and Post's old list was gone 250 ms before the new one came. No view transition: with one, Safari showed
  the glass sharp for a moment (2026-12-16). Measure it in a headless Chrome, a hidden pane draws one frame a second.
- A phone's pages move as in its own apps (the user, 2026-12-23): `app/page-moves.ts` wraps
  `router.navigate`, so every way there passes it, and decides by what lies in what – deeper from the right,
  back to the right, a new mail from below (a new group from the right as a mail, on into its chat; the user, 2026-12-26), the bar's places and an area's tabs at once. The movement is a view
  transition in index.css („Seiten schieben“), as long as „Animationsdauer“ says. A button that leads back says
  so (`pressedBack`), a place in the bar too (`pressedTab`): by the address alone both look like a step forward.
  A head's picture does not fade over there (`FadeSwitch`). A phone's own back gesture that moved the page already
  (`popstate.hasUAVisualTransition`) moves nothing twice. Android's keyboard resizes the window, which
  drops a running view transition: focus waits for its end. To look at it: `--page-move-ms: 5000ms !important`. The router's own
  `viewTransition` option is not used: it replays a move on every way back, also after the phone's gesture (the page
  left flashed up on an iPhone); `page-moves.ts` sets `viewTransitionOpts` in `router.subscribe` instead – what
  `RouterProvider` reads, not documented: look again after a React Router update. Going back, a page stands as far
  down as it was left. „useAccount must be used below <AccountGate>“ after editing these files is the dev server's
  hot swap: reload the page.
  On every device a call goes from its place in the head (a phone's card) to its page and back the same way (the
  user, 2026-12-31): `callMoves`, `data-page-move='call'`; what carries `movingPart(name)` goes along, each name once
  on a page. Pictures of a view transition are not cut to their box by themselves: `overflow: clip`.
  Two things broke it unseen (2026-12-27): a page that writes itself into its own history entry as it comes
  (`useOpenedFrom`, a `replace` to the same address) set the direction back to none before the movement began – the
  next page then stood still as a picture for its whole time; such a `replace` leaves the direction alone now. And
  Safari takes the pictures of the pages without `backdrop-filter`: glass in a page is clear on the way and jumps to
  frosted at the end. A folder's flap draws its glass on a phone instead (`FolderBack`: its sheets once more, blurred).
  An area in „Dateien“ is only another `?von=`, a page of its own all the same (`areaIn`).
- What lies in the folders shown is fetched ahead on a touch screen, with its first pictures, those **held** like the
  heads' (`useFoldersAhead`; the user, 2026-12-27): there is no hover to fetch at, and thumbnails are `no-cache` on
  purpose (access is checked each time). Measured in WebKit at 80 ms a request: before, a skeleton, then three empty
  tiles for 100 ms; after, all there in the first frame.
- Android's status bar over a page's picture (2026-12-23, Chrome 159, installed): Chrome keeps the bar to
  itself – no page behind it, `env(safe-area-inset-top)` 0 – but paints it in `theme-color`. `StatusBarGround`
  sets that to the picture's upper edge and runs it into the picture; without a picture it is the canvas
  (`setChromeColor`, lib/theme.ts). The picture has no round corners at the top there.
- Everything is one step larger on a phone (the user, 2026-12-23) and a tablet (2026-12-24): only the root font size
  (index.css, 112.5%), so rem sizes follow; px ones don't.
- A phone's and a tablet's rows are a step higher than a computer's (the user, 2026-12-23 and 24): `rowHeightClass`
  (`h-8 pointer-coarse:h-9`, `lib/page-row.ts`) is 40.5px there, 45 with the gap – a finger's 44. A plain
  `h-*` after `pageRowClass` does not undo the `pointer-coarse:` one: two rows are `twoRowsClass`. Two heights in
  all, a computer's and a finger's: nothing of a phone's or a tablet's own (the user, 2026-12-24) – what stands in
  rows beside the lists (heads, tab rows, a mail's lines, tiles) says `h-8 pointer-coarse:h-9` too, shadcn's
  buttons, tabs and fields `h-(--row-height)` (index.css) – so a caller's own `h-*` still wins over it. Icon buttons in a row take about 44px unseen (`ROW_TOUCH`). No „…“ in the rows of files, to-dos,
  agents and notes there (`rowDotsClass`): holding the row opens the menu (`useRowMenu`'s
  `captureProps`), so files are not dragged on a phone – Android started a drag instead.
  Also what stands between rows (heads, „Weitere Personen“, settings: `rowMinHeightClass`). A mail there is laid
  out as a chat in „Team“ (`ChatLines`), its content with a height of its own: the Virtualizer measures that.
- Sizes go by the finger (`pointer-coarse:`), the layout by the width (`bar-over:` a phone, `bar-beside:` a tablet
  and a computer). An iPad with a trackpad
  still says `pointer: coarse` (WebKit, `WebPageIOS.mm`): it keeps the high rows. Counted in px: `rowSizes()`,
  never 32 and 4. Post's rows are cut to a whole row in `MailRowsLayout`: the buttons' unseen touch room is measured
  with them. The app's Browser pane says `pointer: fine` from 768px up – measure a tablet with Playwright
  (`hasTouch`, `isMobile`) or the simulator.
- Opening a file (`ui.open`): it is handed to the computer as a download – there is no big in-page view any more. `?datei=<id>` is only the
  „Details“ panel beside the list (facts, activity, versions). An area's colour is an accent or
  any `#rrggbb` (`cloudAreaColorSchema`) – paint it with `areaColor()`, never a class per colour.
- The app's name, start and tab titles: `lib/app.ts` („Workspace“, `/`); logo `AppLogo` in
  `LogoHeader`, tab title
  (`appTitle`). One web app (the user's call 2026-11-29: the office is one
  hostable service, its apps come one by one only as desktop apps, Cloud is all in one): the
  manifest stays Cloud's on every page (`cloud.webmanifest`, `start_url` `/`; its `id` stays `/cloud`, or an
  installed app would count as another one; called „Eigen“ – the user,
  2026-12-23; who has it on the home screen keeps the old name till adding it anew), so installing
  from any page installs it. It has no mark or icon of its own (the user's call 2026-12-17): every page, tab, mail
  and desktop app wears Eigen's mark – the word mark is `Logo` with the app's name
  (`AppLogo`), the tab one `favicon.svg` – in the browser `theme-init.js` swaps in
  `favicon-white.svg`/`favicon-black.svg` by the system's scheme (Safari ignores the media query
  inside an SVG favicon and lays a white tile behind the black mark), in a background tab the mark
  waking up as a face (`favicon-face-white/black.svg`: one bar lying, one up as an eye, the corner a grin;
  picked by the user from six, 2026-12-26). Safari reads the icon once, as the page
  loads (measured in Safari on macOS 27: a new `href` or `<link>`, history, title change nothing), so
  it never shows the face, and after the system's scheme changed a background tab reloads quietly
  for the right mark (`iconStuck`, `lib/app-version.ts`) – a reload helps only with an icon address
  Safari does not know yet, hence the `?<time>` on it; Chrome follows at once –, the tiles `icon-192/512.png`,
  `icon-maskable-512.png`, and `desktop/cloud/icon.png` are copies of `desktop/icon.png`
  (`scripts/app-icons.ts`, `brand/logo/README.md`). `apple-touch-icon.png` is not: flat, the mark all
  white, no glass edge. iOS takes one PNG from a web app (no `.icon`, no dark or tinted one) and makes
  its own glass for „Dunkel“, „Klar“, „Getönt“; the Icon Composer export's edge and greys showed there as
  a pale rim (compared on iOS 26.5, 2026-12-23). An installed app keeps its icon: remove and add it again. Where a row names an app (switcher, settings)
  an icon tells them apart (`AppMark`: `cloud`, `chatBubble`). The Finder's sidebar symbol
  (`drive/cloud.svg`, compiled into `drive/Assets.car`) is still the cloud. After new pictures bump
  `?v=` (`index.html`, `cloud.webmanifest`) and delete `desktop/node_modules/.<app>-dev`.
- On a phone the office is an app (the user, 2026-12-23: „ohne Ausweg“): its browser shows only how to
  install the web app (`InstallGate` around `AccountGate`, `InstallPage`; which browser:
  `lib/install.ts`) – before the login, as the installed app has its own cookies on an iPhone. Open
  in a phone's browser stay `/login`, `/s/:token` and `/desktop-anmelden` (the native apps sign in
  through the system's browser). A phone by its user agent, not its width (turning it is no way
  out, a narrow iPad window no phone), asked for the desktop site by its small touch screen; let in are `display-mode: standalone`, `navigator.standalone`
  and the native apps' `EigenOffice/`; Android over plain http too (it installs nothing there).
  Chrome's `beforeinstallprompt` is caught in `main.tsx` (it comes once). The steps on an iPhone are
  Safari's: Teilen › Mehr anzeigen › Zum Home-Bildschirm. The tap before them is left out (the user,
  2026-12-24): iOS 26 has „Teilen“ behind „•••“ beside the address, iOS 27 behind „≡“ in it; the rest is the
  same in both (walked in the simulators of 26.5 and 27.3). To see the phone's pages: from the simulator's home screen, or a scratch e2e that
  fakes `navigator.standalone` – the browser pane's „Mobile“ shows the gate. New windows of
  our own pages (`window.open`, `_blank`) stay in the installed app on an iPhone. Not checked yet:
  the platform's login inside the installed app, a real Android phone.
  The page looks like the website and its mails, not like the office (the user, 2026-12-23): the website's
  sky (`features/auth/assets/sky.webp`, cut from eigen-website's `packages/brand/photos/hero-photo.jpg`), „Web App“
  where its slogan stands, the panel over it as high as there (120px), in the order of its mails (`apps/server/src/mails.ts` there), `brand-ink`. An iPhone's
  steps are cards going round (`SafariSteps`, shadcn's Carousel with Embla's Autoplay), each with the piece of Safari's screen as it looks there, in our icons;
  their words are iOS' own German ones – read out of the simulator runtime's `de` tables (`ShareSheet`, `SafariServices`,
  `MobileSafariUI`): check both again when iOS changes the menu.
- One look: pages share the 16px side margin (`px-4`, as the header) and the header's logo stands
  7px further in from `lg` on every page (`LogoHeader`: the axis of Cloud's and
  Sender's side bar icons, bar or not); Cloud's details panel wears `glass-floating`
  at the width of `SidePanel`; colours are mixed in `components/color-mixer.tsx` (no native dialog).
- A click on a file shows its details, „Öffnen“ or a double click hands it to the computer.
  Folders: round, white/black by mode, a colour of their own (`cloud_nodes.color`, „Farbe …“);
  pinned to the side bar per person (`cloud_pins`, „Anpinnen“ / „Lösen“, `CloudHome.pins`).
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
  extension in the drive's `userInfo` (`cloud-drive set <server>`, token on stdin; `signout`
  removes it with `.preserveDirtyUserData`, which leaves unsent changes in a dated folder beside
  it in `~/Library/CloudStorage`). No app group, on purpose: macOS grants one only with a provisioning profile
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
- Cloud desktop: `desktop/cloud/` – an app of its own (`eigen.office.cloud`), a
  window on the server's `/cloud` in the shared tab window (`tabs.mjs` with `app`: home is the files, a
  folder a tab of its own, the tab follows into folders and closes on leaving them) plus the drive; no local API, nothing kept but the session
  (safeStorage). Signs in through `/desktop-anmelden`, with `app=cloud` so the code
  comes back on its own scheme (`eigen-cloud://`, `DESKTOP_SCHEMES`). From the repo:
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
- Cloud's folder tabs (`openFromHome` in `tabs.mjs`): home shows the folder at once (its
  router's step) while the tab loads the same page behind it and takes over when its title is
  the same – a tab picked right away showed a blank page and the list jumping back.
- The drive never refuses a change to a fixed place (`root:…`, „Mein Bereich“): the Finder
  writes on it by itself (last opened, view attributes); an error from `modifyItem` leaves the
  place „not uploaded“ – a cloud with „!“ beside its name – and the system asking again. It
  answers with the place as it is. Check: `fileproviderctl evaluate <place>` → `isUploaded = 1`.
- The drive's top folders (areas, „Mein Bereich“) carry no cursor: `enumerateChanges` tells all
  of them every time and those that went (`Store.left`, kept). Compared with the store's own
  list they never changed – any other call (`refresh`) had taken the new name in before the
  Finder asked, so an area renamed in Cloud kept its old folder name (seen 2026-11-18, „Writer“
  for „TestBereich“; right after the new build).
- The drive's folders lie as the areas do (the user, 2026-11-19: „wenn ich im Workspace drin
  bin, dann ist das der Bereich“; since 2026-12-24 as in „Dateien“: the root area is a folder as
  any): the workspace's files in no area (`top`) are no folder – `changes` tells their place
  as a root of kind `workspace`, the extension keeps it as `Store.home` and lays what is in it
  into the workspace's folder (`ws:…`, which then takes new things: `Account.place`); an area
  under another (`CloudDriveRoot.parentId`) is a folder in that one's (`folderOf`, `Items.swift`),
  names free per folder. Not kept apart: a folder in no area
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
  swaps them. Files dragged in a page carry their ids (`lib/cloud-drag.ts`,
  `application/x-cloud-nodes`), since the other page shares no memory with this one: a folder
  or the page beside takes them, a tab in the bar takes them into its folder (`tabs:drop` →
  `cloud:drop` in its page) and comes to the front when something is held over it.
- Cloud's tabs: a folder and an area each have one (`tabOf` in `cloud/main.mjs` – an area is a
  folder too, for side by side), and „+“ in the bar (`app.newTab`) opens one at the start
  („Zuletzt“) that is `free`: it shows wherever one goes in it instead of closing when it leaves
  a folder. Only tabs on a folder or area are kept for the next start.
- `desktop/scripts/stage.mjs` bundles the API (`bun build`, no sources, no install) and clears
  `build/app` and `build/bin` only: `build/drive` is Cloud's.
- Tables `cloud_*` (migration 0106). A node is a file or a folder; `area_id` set = in an area,
  `null` = its owner's own files. Names are sealed → listing, sorting, searching
  and „is that name taken“ happen in the server (`tree.ts`, `searchNodes`), never in SQL; only
  `extension` is plain (filters and sums by kind). Recursion (what lies in a folder) is a walk
  level by level (`descendantsOf`, `folderStats`), no raw recursive SQL – it runs alike on PGlite
  and postgres-js.
- Rights in one place (`context.ts`): area by workspace role (admin manage, member edit – manage
  for the area's founder –, reviewer/viewer view; a `members` area only for its people: an admin
  not in it knows of it (`AreaEntry.known`, `CloudHome.closedAreas`), says who is in it, archives or
  deletes it, and reaches nothing in it), one's own files nobody else's (not the admins' either), shares add for the shared node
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
  account – a dropped folder is hundreds of files). A dropped folder's
  structure rides along as `path`.
- Shown as pages: a PDF, page by page as JPEGs from the server (`cloud/pictures.ts`), kept beside the version.
  No PDF in an iframe: the app's CSP forbids frames, and the look stays ours. Uploaded HTML/SVG
  is sent as text or with a sandbox CSP, everything unknown as a download.
- Deleted = `deleted_at` on the node and everything in it, `deleted_root_id` naming what was
  deleted; restoring brings back exactly that. The hourly sweep (`sweepCloud`) clears „Gelöscht“
  after 30 days, unnamed earlier versions after 180, and own files of accounts that are gone.
- Files count in the workspace's storage (`StorageBreakdown.files`) and show in the
  admins' `…/dateien/uebersicht`.
- Scratch look at it: a scratch spec (docs/testing.md); the dev login is the workspace's admin. Open: a member removed from a workspace
  leaves their own files behind unreachable (cleared only with the account); content search;
  realtime (lists refetch every 30 s).

„Verbindungen“ (Cloud's side bar, `services/cloud-connections.ts`) is the other direction of MCP:
Eigen Office as the client of services outside. A connection is one person's in one workspace, its
sign-in sealed in the row. Nothing works with them since 2026-12-25 (agents did); the page, signing in
and checking stay. Adding one is the person's alone, on the page.
Every request goes through `safeFetch`. The person's switch `may_change` says whether tools without
`readOnlyHint: true` may run.
Tests reach a made-up service through the injected `fetch` (`outside` in `cloud.test.ts`) – never
a real one. Figma's server reportedly registers only clients on its own list, so there the
sign-in may be refused; the row then says why.

A connection may also be a plain HTTP API (`kind: 'api'`, migration 0147): a base address, how it
signs in (`api.auth`: none, bearer, a header of its own, basic – the secret sealed in `auth`, put
on by the server only, cut out of every answer as „[Schlüssel]“) and optionally an OpenAPI JSON
read once into `tools` (`operationsOf`; YAML only where `Bun.YAML` exists – not under vitest).
Adding and checking are 20 a minute. A new address that does not answer is not kept: 422
`connection_failed`.

Gone since 2026-12-15 (the user: the starts empty): `/cloud/focus`, `/cloud/summary`, `cloud-focus.ts`,
`cloud-news.ts` – history below. „Zuletzt“'s „Für dich“ (user 2026-11-24: an AI overview „was steht für mich an“ over all apps,
only what wants something of one): page-wide under the field, Sender's headline look
(`ForYou.tsx`, `services/cloud-focus.ts`, `GET /cloud/focus?ai=0|1`). The server finds the
entries, the AI only words them (a line each, a headline, the order; `act: false` drops one) and
never adds one. Sources, all with a state that ends: Sender's triage groups mentions / direct /
requests (`triageEntries`, mails only `forAi` into the prompt), open `cloud_agent_asks` for one,
unseen shares (`newSharesWithMe` – never `listNodes({scope:'shared'})` or `listDocuments`: they
mark shares seen), to-dos due by tomorrow, today's events. Calendars read no attendees,
so there are no invitations to answer yet. The web shows `plain` at once (every 60 s) and joins
the AI's lines by key; the server keeps its answer while only some entries went, but once one of
the two it names first is gone the headline is the count again. A share row opens the shared
folder or file itself (opening it marks the share seen, `seeShare`); a mailbox calendar slower than 3 s leaves the day out; the
list is asked anew each time „Zuletzt“ opens.

## Pages – Markdown files as Notion pages (`features/pages/`, `features/cloud/{PagePage,AreaHomePage,PagesPage}.tsx`, `components/PlaceHome.tsx`)

- A `.md` opens in Cloud at `/dateien/seite/:id` (`appFor` → `'page'`); `/t/:id` of a `.md`
  redirects there. The file's model is the text documents' (`services/documents.ts`: one paragraph block per line, with ids); only
  changed lines are written – `16-pages.spec.ts` checks every line before the edit stays
  byte-equal.
- **Editor: Tiptap (ProseMirror) on one Yjs document per page, shared live** (since 2026-11-30;
  Lexical before – Sender's `RichField` still is Lexical). While a page is open its truth is the
  server's `Y.Doc` (`apps/api/src/services/page-live.ts`, `PageLive`): browsers send Yjs updates
  (`/documents/:id/page/{sync,update,awareness,adopt}`), the server passes them on over the
  document's live stream (`page-update`, `page-awareness`) and writes the file 700 ms after the
  last change (at the latest 3 s after the first) as `lineSteps` between the lines it last wrote
  and `writePage` of the document, through `editDocument` (versions, ids, comments, the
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
  carets when its live stream ends (`PageLive.left`); a caret sent by a tab without a stream
  (come late, after it went) is not taken. Under Bun the API runs on `@hono/node-server`, which
  does not see a browser go away – a stream's `onAbort`/`finally` never run (seen 2026-11-30, all
  live streams), but the connection's `close` comes at once (`c.env.incoming.socket`): the page's
  stream listens to it (`routes/documents.ts`, 2026-12-22), Sender's and the calls' do not yet.
  The caret's `pagehide` request alone is not enough: Chrome often drops it when the tab goes to
  another page. Behind Vite's proxy (dev) the connection stays, there only `pagehide` and Yjs'
  30 s take a caret away.
- A `.md` on the server is a `MarkdownDocument` (`packages/odt/src/markdown.ts`, `documents.ts`
  `TextFile`): a line a paragraph, one plain run; bytes kept (EOL, BOM, trailing EOL). Line ids
  lie beside the version as `${storageKey}.ids.json` (written after the bytes, deleted with the
  last version of that key in `removeVersions`); without it ids are positional `L1…`. The AI
  sees and writes raw lines (`MARKDOWN_NOTE`).
- **Every Tiptap editor builds its own `Schema`** – a node made with the shared `pageSchema`
  inside the editor is foreign to it (a neighbouring embed vanished so). Make nodes with `editor.schema`, `state.schema` or `tr.doc.type.schema`; compare types
  by `node.type.name`. Tiptap puts the editor on `view.dom.editor` (`.page-body`), handy in e2e.
- Undo is Yjs' (`yUndoPlugin`): only one's own changes, others' stay. Yjs merges everything
  within 500 ms into one step – typed without a pause a page would be one; `lib/steps.ts`
  (`PageSteps`) ends a step where the next change is elsewhere or changes the number of lines, as
  ProseMirror's own history does. Others' changes and steps back carry `ySyncPluginKey`'s
  `isChangeOrigin` – `typedHere(tr)` is false for them.
- An area opens on its chat (`/bereich/:id/chat`, `routes.cloudAreaStart`), the second tab, called
  „Team“ (the user, 2026-12-24); picked as a folder among its area's files, or by the path over a file, on its
  files (`/bereich/:id`, `routes.cloudArea`, the third tab – also what lights its row). Its Startseite is the first tab, „Seite“ (`/bereich/:id/seite`); the name
  stays in code, notes and the file. No DB pointer: it is the file `Startseite.md` at the area's top where its
  pages lie (`PlaceHome.tsx`, `AreaHome`),
  the workspace's in its own area. Notes are apart from these pages (the user, 2026-12-28): a note is a
  page in the folder „Notizen“ at the top of an area or of one's own files (`inCloudNotes`, no column of
  its own), an area's page one at its top. „Notizen“ (`scope=notes`) lists every note one reaches, never
  an area's page; an area's tab „Notizen“ (`/bereich/:id/notizen/:pageId?`, `AreaNotesPage` – the same
  `NotesView`, the place fixed; `scope=notes&area=`) its own. The notes move and go by one's rights in the areas; put at an
  area's top one lands in its „Notizen“ (`targetOf`), `DestinationDialog` offers notes no folders.
  In an area the note stands beside the list from 1360px on (a third column: the sheet would shrink).
  What was at an area's top before: `area-notes-backfill.ts`, once – a page no page links became a
  note, a linked one (or any where a page lists `{{unterseiten}}`) stayed a page. „Notizen“ in the side
  bar (`/dateien/notizen/:pageId?`, `NotesPage`, one route; the row's id still `pages`). Laid out as
  „Bereiche“ (the user, 2026-12-25): the list a column over the page's whole height (`CloudPage`'s
  `column`, `ColumnFrame inPage`) – the tabs „Notizen“ and „Papierkorb“ (`?liste=papierkorb`: the pages in
  the trash, a click opens nothing) in its first row, search, the places as a filter (`PlaceFilter`, `?von=`; the user, 2026-12-26: as the title „Alle“
  over an open note said nothing) and order under them, „Neue Notiz“ at its foot; on a phone (`PHONE_QUERY`) search, „Neu“ and filter in the dock,
  the order in the head (the user, 2026-12-27) –,
  the head beside it: the open note's own picture, else its area's (`placeCover`; without one open that
  of the place filtered by, `useScopeCover`), the open note's area as title – a click
  moves the note to another (`TitleChoice`, the user, 2026-12-26; an unwritten one is made there;
  a filtered list goes along to the new place; `NotesPage` `putInto`), words alone where one may not –, the
  open note's tools. One's own pages moved or copied to no area go into „Notizen“ (`targetOf` in
  `services/cloud/nodes.ts`): at the top of one's files no list shows them. Only the note
  itself moves: pages made from it („/Seite“) stay where they lie. The list has its width shared with Bereiche and Team, no head of columns, no tiles. From 1000px
  (`SPLIT_QUERY`) one note is always
  open beside it (`PageScreen` `beside`) – the address's, else the one last
  open while on the page, else the last changed; below, list (the tabs under its head) and note take turns.
  The open note has no title over it (as OneNote's); its tools go into the head's last row: `beside`
  is the element there, filled by a portal, one element for good, appended to whichever row is
  drawn. No search and no ⋯ of its own (the user, 2026-12-25): the list has both. A click opens
  (`onPicked`), the open one stays lit; a press into the note lets go of the list's pick, so ⌫
  there never deletes the note. „Neue Notiz“ (`/dateien/notizen?neu`), and a
  place without any note, show an empty page with the caret in it and no file (`NewNote`, `pageId`
  null as an unwritten Startseite): the first
  character makes the file, the same editor goes on (its key stays, the address is
  replaced). A note is called by its first H1 with words, wherever it stands, without one
  by its first line, with nothing on it „Neue Notiz“ (`titleFrom`, `titleLineOf`, `isBlank`, „… 2“
  beside one of that name; the user, 2026-12-25) – typed, or what
  the handwriting on it says (`data-said`, from the drawing's `text` line: only where the device
  reads handwriting, `inkRecognizer`; elsewhere a note only drawn keeps its name). Renamed by
  hand (the list, a page's title, an agent) it keeps that name for good: `cloud_nodes.named_by_hand`
  (migration 0237), set by every `renameNode` but the text's own (`fromText`), which such a node
  ignores – never guessed from the words. Reading („Ansehen“) renames nothing. From „Alle“ it goes to one's own „Notizen“. The field with the AI, voice
  messages and files went with it (2026-12-22), its route too. The notes as rows of two lines (`NoteList`), the top of their words behind them
  (`excerpt`, given on every `app=pages` list from `searchText`, kept per version – read again
  1.2 s after typing stands still beside the list; none in the trash; the open one's row reads name and
  words from the page itself as it is typed, `lib/open-note.ts`), the last changed first;
  the details by a right click. `OpensHere` opens a note there directly, `PagePage` sends one
  opened elsewhere (a chat, the search) to its area's tab. Two ways lead to a note, „Notizen“ and
  „Bereiche“ (the user, 2026-12-28): what opens from the open one – a link, a widget,
  `{{unterseiten}}`, a page made with „/Seite“ – stays on the way one came, and so do the
  breadcrumbs: `PagePlace.noteHref` from `NotesView`; from an area's page `noteInAreas`. (A `Composer` under three times as wide as its tools puts them in „Mehr“.)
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
- „[[“ in a page's text (or „/Seite verlinken“) lists what is there to link: notes, pages and the areas' own
  pages (`SlashMenu`, `PageHost.targets`, filled by `useTargets` in `PageLive` from `scope=pages`; the user,
  2026-12-28). An area's Startseite is linked by the area (`[[area:id|Name]]`): it reads as the area's name
  and works before the page is written; from a page it opens „Seite“, elsewhere (chat) an area's link its „Team“.
  Names shown are today's (`nameOf`); a linked note opens only for who may see it.
- The slash menu puts the block named exactly as typed first, then those whose name begins so –
  „/Seite“ + Enter took the live list „Seiten“ before.
- Pages belong to the pages, not to the files (the user, 2026-11-29): `cloud_nodes.app = 'pages'`
  on what pages make – pages (`createPage` sends `app=pages`, and „Notizen“ made on the way
  gets it too via `ensurePath`). Marked by origin only: Cloud's „Neu“, uploads, MCP `write_file`
  stay files.
  Every file listing filters `asFile`/`isFileRow` (`tree.ts`): folder lists, Zuletzt, search,
  counts, peek, archive, the desktop's changes (`accessOn` → removed), share
  views, the agents' trees. Not filtered: trash, by-id access, storage bytes, `siblingsIn` (so a
  name check still sees the page – an upload of the same name becomes its next version). Page
  lists ask `cloud/nodes?…&app=pages` (`CloudPlace.app`). Fetched where they stand: the page's ⋯
  (`PageScreen`: Herunterladen, Löschen) and a linked diagram file's ⋯/right click (`DiagramEmbed`).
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
  `flowchart`/`graph` is drawn by our own code (`lib/diagram/{parse,layout}.ts` +
  `DiagramView.tsx`, dagre for the layout, SVG in our tokens) – no Mermaid library: it injects
  `<style>` and inline styles, which the CSP `style-src 'self'` refuses. Every other Mermaid
  (sequence, gantt …) stays a code block. The block is a `rawBlock` node (`raw: 'diagram'`) with the
  whole fence as text, written back byte for byte – only drawn, picked by a click.
- A paragraph that is only `[[file:<uuid>|<Name>.diagram]]` (a diagram file from before) becomes a
  `diagramEmbed` node and is written as the same line, so the file stays byte-equal and
  elsewhere it is a plain link – right under a text line or as the file's last line too (shared
  `page.test.ts`). `DiagramEmbed` shows only its name with „Öffnen“/„Herunterladen“. Features
  import each other only via `index.ts` (eslint error otherwise).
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
  still reads. Points are kept to a tenth (whole numbers made a dense Pencil stroke wobble; older
  strokes have them). Strokes are perfect-freehand outlines (`simulatePressure` when no force), drawn
  with a control point of its own for every curve – never SVG's `T`, whose mirrored ones add up
  rounding to teeth along the line (`outlinePath`, 2026-12-24) –, with
  Excalidraw's options for a pen that tells its press. A point is the `pointermove` itself, never its
  `getCoalescedEvents` (2026-12-27): with the iPad's Pencil a stroke came out as links of a chain,
  knots at even distances – what batches that each begin behind the last one's end give (rebuilt so,
  not read off a device); Excalidraw, which takes the event alone, drew well on the same iPad. Strokes
  saved so are drawn without the short ways back (`onward`). A mouse's points and strokes kept in whole
  units are freed of the steps (`calm`, at most 0.8 units); a Pencil's are not: Safari tells parts of
  a pixel. All only as drawn, the file keeps the points as they came. The live
  path is set imperatively per frame (`InkBlock`: 2 predicted points besides), outlines cached per line.
  One pen for every drawing (`lib/pen.ts`, a store): Ansehen (`view`, read only), Schreiben
  (`select`, the mouse's text tool), Stift, Marker, Lasso (moves, ⌫/„Löschen“ deletes; ≥ 60 % of
  a stroke's points inside), Radierer
  „Ganze Striche“/„Genau“ (splits). Its palette (`InkPalette`, toolbar „Werkzeuge (Tab
  wechselt)“) stands for who may change the page, in the row under the title, on its left edge,
  as a quiet line without frames, only the tool in hand filled and with its word, Rückgängig/Wiederholen first (the user, 2026-12-24; on a phone they stand in
  the dock beside the folded bar, `useBarActions` – the user, 2026-12-26 –, while the keyboard is up in the row again: over the
  keyboard the dock hid the line being typed; pressed there they give the focus back, or iOS closes the keyboard; `PageRow`'s slot, a portal
  from `PageEditor` – it needs the editor; pens keep colour and size). No „Bearbeiten“: the tool in hand is the mode – the editor
  is editable while any tool but „Ansehen“ is in hand (`PageEditor` follows `penState().tool` with
  `editor.setEditable`, flushes as it turns read only; `onWriting` tells `PageScreen`, whose title
  is a field only then). A page opens with „Ansehen“ (`useEditor({ editable: false })`), `?neu` and
  an unwritten Startseite with „Schreiben“ (`writesAtOnce`); unmounting puts „Ansehen“ back.
  „Schreiben“ taken from „Ansehen“ focuses the editor (the caret where it was, else at the end –
  as the old Bearbeiten), not after a drawing tool. Read
  only, the blocks behave as in the old Lesen by themselves (`usePageEditing`: a click on a
  diagram opens it, links follow, an empty block has no height, no check box toggles); the Pencil
  from „Ansehen“ and „Schreiben“ takes „Stift“ with its stroke (`PenCatcher` `onEdit`, re-scrolled
  by the drift). Only „Schreiben“ is a text field for the browser: with a drawing tool the body has
  `contenteditable="false"` (`showTool`) while the editor stays editable – the iPad's Scribble
  writes words into any text field under the Pencil, `preventDefault` on its touches or not, and a
  web page has no switch for it. A tap sets the caret only in „Schreiben“.
  Esc/⌘↵ in the text let go of the caret, send and take „Ansehen“; with the caret outside the text
  `PageEditor`'s window keys take Esc (any tool, nothing held: back to „Ansehen“, as Figma), V/T
  („Ansehen“/„Schreiben“), ⌘Z/⇧⌘Z (typable only; the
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
  A finger does not hover (the user, 2026-12-26): with `(pointer: coarse)` the grip stands by the block the caret is in. On a
  phone at the right edge, and blocks go only above and below each other (`dropAt`); a long press stays iOS' own (it picks words).
- **Words in a colour** (`PAGE_SCHEMA_VERSION` 3; the user, 2026-12-25): with „Schreiben“ in hand the
  palette shows the pen's colours – for what is selected, else what is typed next (`wordColorOf`,
  `lib/word-colors.ts`).
  The mark `textColor` (ours, not Tiptap's `Color`: accents follow the theme, pasted colours stay
  out) is `<span style="color:red">…</span>` in the file. It stands first among the marks and is not
  `mixable`: `**` between a letter and a tag would not read as bold. `units.ts` takes a line that
  begins with `<u>` or such a span as text (before, a line underlined at its start came back as raw
  HTML). Excerpts and the search drop the tags (`withoutInlineTags`).
  Words on a colour (`PAGE_SCHEMA_VERSION` 5; the user, 2026-12-25): the mark `highlight`, second after
  `textColor`, `<mark style="background:yellow">…</mark>` in the file; a `<mark>` without one of our
  colours stays as written. Both stand behind „Farbe“ in the bar over the words picked (`FormatBar`),
  in the bar's place until one is picked, as a link's address. A swatch takes the focus as it is
  picked: the bar stays while the focus lies in it (`inBar`).
  The lasso shows colours only while it holds something; over that the cursor is the open hand,
  closed while dragging (`data-ink-grab`).
- **A page's own picture, and pages as widgets** (`PAGE_SCHEMA_VERSION` 4; the user, 2026-12-25):
  „Bild“ in a page's ⋯ menu (who may write it; not a Startseite, which wears its area's), a note's
  also in its row's menu (`NoteList`: beside its list it has no ⋯) – the areas' pictures (`useCoverActions`), kept in `head_covers` as `page:<id>` without `userId`
  (`services/cloud/page-covers.ts`), shown over its head; without
  one the picture of the area it lies in (`placeCover`; the user, 2026-12-28), also on its widget. The
  pages' lists carry it (`CloudNode.cover`). A right click on a page's link offers „Zeigen als“: Link,
  Widget (256px, a list's row) or Breites Widget (the page's width, both two rows high; a large one from
  before 2026-12-28 is drawn wide), drawn as an area's row with that picture; also with „Ansehen“ in
  hand, for who may write. Out of a sentence it goes under its block. File: the link alone on its
  line and `<!-- widget: small|wide -->` after it (node `pageCard`; other readers see the
  link). `features/pages` knows nothing of Cloud: `PageHost.LinkedPage` draws widget and menu, from
  `GET /cloud/nodes/:id/card` (never the node's detail, which marks it „Zuletzt“).
- **Columns** (since `PAGE_SCHEMA_VERSION` 2): nodes `columns` > `column+` > `block+`. File syntax:
  `<!-- columns -->`, `<!-- column -->` between, `<!-- /columns -->`, blank lines around each
  column's blocks (other Markdown readers show them stacked). `splitUnits` makes the row one unit
  (`columnParts`), `writeColumns` writes each column by `writePage` on its own lines, so typing in
  one column changes only its lines. Code walking blocks uses `blockDepth`/`isBlockHolder`
  (`lib/blocks.ts`) – doc and column both hold blocks; `look.ts`/`ink-edit.ts` stay top level (file
  units, ink).
- A page's background (the user, 2026-12-26): nothing (default), dots, or a grid in three sizes, picked in the tools'
  row at its right end („Hintergrund“, every tool). The page's own, for everyone on it: `background:` with `dots`, `grid-small`,
  `grid-medium` or `grid-large` in its front matter, none for nothing (`packages/shared/src/page/background.ts`); open, a Y.Map
  beside the nodes (`backgroundOfY`) – no part of `pageSchema`, so no new `PAGE_SCHEMA_VERSION`, and not in ⌘Z. The server
  writes and reads both by `fileOfY`/`mergeFileY`. Drawn on the sheet (`.page-ground`, `usePageScale`), scaled with it so
  ink stays on its squares; the only dots there are: the app's own
  behind every page and a mail's words went (the user, 2026-12-26).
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
  among the blocks without ink 0. MCP `edit_document` (`planChanges`,
  `document-changes.ts`) does not keep an ink block with its paragraph.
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
  the title's left edge in every window, a wider room free at the right (the user, 2026-12-24;
  before, in the middle of the window). The title's words stand 10px in (`CloudPage`), so
  `PageScreen` puts the text 10px in too – not beside a list (Notizen). Two fingers zoom the sheet alone from fit to
  2.5×, panned sideways in `.page-pan[data-zoomed]`; a double tap fits it
  again (not in the text of a page one may change: two taps pick a word there); no pinch while a pen is down or on
  the tools. A room-of-its-own surface has the same `touch-action: pan-x pan-y`. Pinch checked with
  CDP touch only. Its left margin (48 × scale) lies out in Cloud's scroll box's `pl-10`: above
  scale ≈ 0.83 (48 × scale > 40) the outer strip is cut – ink drawn far out in the margin loses
  that strip (about 11 px at 1280, 44 px at 1920). Fitting the sheet into the room instead moved
  the text off the title's edge (tried, dropped). The side bar folds for a page only on a touch
  tablet held across (`FoldForPage`, as a page opens and when turned across); unfolded by hand
  it stays open for the session (`foldedByPage`).
  On a phone (`NARROW_QUERY`) the fixed sheet showed its text at 7 px (the user, 2026-12-26: larger): there it is as wide as
  the window (`data-flows`), the lines break anew, the text scaled by the root's size (18 px), columns one under the other
  (`page.css`). Ink over the text lies on the fixed sheet's lines, so a page with `.page-ink-over`, and any page once a pen
  touches it (`penAt`, before `PenCatcher` measures), stays the fixed 960 px sheet. A finger never draws (`toolFor`). Whoever
  needs the sheet's width reads `offsetWidth`, not `PAGE_WIDTH`.
- The bar over picked words (`FormatBar`) has two rows on a phone, all 12 tools seen; by touch it goes under the words – iOS' own
  menu („Kopieren“) stands over them. Seen in the iPhone simulator with the keyboard up.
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

## Sender – messages (`services/chat.ts`, `routes/chat.ts`, `features/chat/`)

- Mail is a full HTML mail client (the user, 2026-12-20): mail shows as its sender designed it,
  as modern clients do (`MailHtml`, `services/mail-html.ts`), and mail written here goes out with
  an HTML part (`markupHtml`). Never fall back to plain text where HTML can be shown or sent.
- Conversations are `chat_channels` (migration 0127): `area` (one per Cloud area, made lazily
  by `chatHome` → `ensureAreaChannels`), `channel` (more inside an area), `group`, `direct`
  (`directKey` = the two user ids sorted). Who sees an area's channels comes from Cloud's area
  roles (`cloudContext`), groups and direct ones from `chat_members`. Agents are not channels:
  the side bar lists the user's Cloud agents and `AgentChatPage` talks to them over the Cloud
  agent API (`useCloudAgent`), reading marks them read (`readAgent`).
- A chat with an agent is shown and written as one with people – one code path, no copy: every
  field is Sender's `Composer` (`AgentComposer` only hands it the agent's attachments, draft key,
  `variant`), so files, a recorded video, drafts and keys are the same everywhere; every agent
  chat is Cloud's `AgentChat` (Cloud's page, Sender's `AgentChatPage` with its header/desk around
  it, beside a mail). `AgentChat` takes what differs from the app it stands in (`useChatPlace`:
  Cloud opens named files beside, Sender in their app; call links). New chat features go there.
- Moderation/limits: `manages()` (creator, area manager) deletes anyone's message and takes people
  out of a group (`DELETE /chat/channels/:id/members/:userId`); `routes/chat.ts` caps writes
  (120/min), new conversations (60/h), typing (dropped past 60/min). „Stummschalten“ is
  `chat_members.muted` (0175): an area channel's first row gets the `readSeq` of what came before
  one joined, else muting would make the whole channel unread.
- Web Push (`services/web-push.ts`, `push_subscriptions` 0176): own RFC 8291/8292 code, no
  library; VAPID keys come from `OFFICE_SECRET` (HKDF), nothing to configure. `pushNew` in
  `chat.ts` pushes only to who has no `chatLive` stream in the workspace (an open tab tells by
  itself), same rule as `worthTelling`. New mails (`pushNews` in `mail.ts`: one notification per round of a mailbox, unread, not
  older than two days, not on its first read, „News“ and „Werbung“ only for who turned them on) and to-dos newly in someone's „Eingang“ (`pushWaiting` in `todos.ts`: not one's own,
  not sub-tasks, nobody rung for an area's without a name) go to every browser, a tab open or not: no page tells those (the
  user, 2026-12-27). What one is told of is the
  account's (`KEPT_NOTIFY_ABOUT`, `notifyAbout` in `@slider/shared`: only what one turned, the rest defaults), asked by every
  teller – `notifyAboutOf` on the server, `useNotifyAbout` in the page (chats, calls); a new kind of notification gets its
  switch there. Whether a device tells at all is the device's (`mutedStore`). The worker registers only in builds, so pushes never show
  under Vite; `createApp` copies deps, so tests stub global `fetch` to catch them.
- A notification's picture is the avatar of who writes or calls (the user, 2026-12-22;
  `lib/notification-icon.ts`; generated ones drawn as PNG, a notification shows no SVG), else
  Eigen's mark. A push carries a signed link to the same one (6–12 h): the server draws the
  generated ones (`services/drawn-avatars.ts`, kept under `avatars/`) from the SVG the app shows
  (`@slider/shared/avatars`). Skia reads `<use>` by `xlink:href` only and no `#rrggbbaa` – without
  `forSkia` just the ground comes out. Safari ignores `icon`.
- „Später senden“ (`chat_scheduled` 0183, `services/chat-scheduled.ts`, user's call
  2026-11-24): right click / menu key on the `Composer`'s „Senden“ (only where `onSchedule` is
  given – conversations; not agent chats, not a mail's reply, which has the outbox). Rows wait
  apart from the conversation, seen by their writer alone (`ScheduledLines` above the field, live
  event `scheduled` to that user only); `sendDueScheduled` (5 s tick in `server.ts`) posts due ones
  through `postMessage`, so every check runs again then (one an agent planned earlier fails with why); refused they stay
  `failed` with the error. Files are `claimAttachments`-taken while waiting (else the 7-day sweep
  eats them), freed before posting. Apps plan with `post_message`'s `send_at`
  (`mcp-cloud.ts`).
- Rich text (2026-11-25, user: „alle Richtext-Features“ = the board sticker's set plus code and a
  quote): the message stays its Markdown `text` – no `rich` column, agents/search/drafts/quotes
  unchanged. Grammar `features/chat/lib/markup.ts` (lines: `- `/`1. ` lists, `# `/`## `
  headings, `> ` quote, ``` blocks; inline `Code`, [Text](https://…), **fett**, ~~durch~~,
  `<u>unter</u>` (Markdown has no underline), _kursiv_/_kursiv_) is read by `MessageText` and by
  `rich-markup.ts` (`$setMarkup`/`$getMarkup`, a paragraph per line, code-block lines kept raw).
  No escaping: typed `**x**` stays Markdown (and turns bold at once by `MarkdownShortcutPlugin`).
  `Composer` `rich` (default; off in `MailThreadView`): keys it takes go in `onKeyDownCapture`
  (stopped before Lexical), the page-key `stopPropagation` in bubble; Enter in a list is Lexical's
  (new point), ⇧↵ a new paragraph. The format bar is `lib/rich-format.tsx`. Previews (`markupPlain`): quote, search hits, planned, drafts, „Aktuell“, browser
  notifications, server pushes. Italic is written `*…*` inside a word or on
  an @-name (`_` there is read as snake_case / hides the mention – `MENTION_NOT_AFTER` has `_`),
  else `_…_` – also `*…*` on a word with `_` in it; beside a piece carrying marks of its own `_`
  (`**a**_b_`); adjacent italic pieces with different other marks inside a word cannot be
  expressed. A web address standing in the words is taken whole before any mark (`INLINE`'s last
  alternative), so `_`/`*` in it stay; a link's address may hold one pair of brackets; lines split
  on `\r?\n`. Sending trims an empty last list point/quote, also one standing alone (`markupTrim`). Composer/MessageList
  import `LazyRichField` – a static import put Lexical (~300 KB) into the first chunk through the
  AI's side panel (`AsidePart` → `AgentChat`); its handle queues a `focus()` asked before the chunk
  is there (`focusOnOpen` on first load). „Formatieren“ (Aa, `textFormat`) in the Composer's row:
  `RichField` `barOpen` puts `RichFormatToolbar bare` (no glass pill, wraps) in the field – only where the
  bar does not stand in the tools' row already: with a mouse and room for both it is at that row's start,
  the tools at its end, level with the field's (`pickedTarget`/`pickedStands`; the user, 2026-12-26); on a
  touch screen or in a narrow column it comes there with words picked, the tools making way. A mail's
  (`mail`: reply, new mail, automatic answer) looks the same – free ghost buttons, one row that scrolls
  sideways where narrow (`RichField` `barTarget`; the user, 2026-12-26). „Nachricht
  ändern“ has no such row: a popover. Its link form stops `submit`, or the composer's form around it sends. e2e: the field is `getByRole('combobox', { name:
'Nachricht' })` – `textbox` where there is no @ list (agents, „Nachricht ändern“) –, no
  `placeholder` attribute (`aria-placeholder`), `toHaveText` not `toHaveValue`; ⌘B/⌘I right
  after Shift+arrows can hit the old caret (Lexical takes the selection on `selectionchange`) –
  wait ~100 ms.
- Like other messengers (2026-12-22, the user): the words have the field's whole
  width and grow by whole rows, four at most (`fitRows`; the user, 2026-12-24); beside it one
  button (the user, 2026-12-25): the mic, and „Senden“ in its place with the first letter or file (`micShown`), on a
  touch screen too: the tap into the empty field leaves the mic (the user, 2026-12-27) –,
  with one line both a row high; over a phone's bar (`float`) the field in a round box on the bar's ground, as the page's
  search, the button a circle of its own beside it (`pill`; the user, 2026-12-25)
  (`ONE_ROW`), as the memo's bar in its place and the side bar's last row –, „+“ at the field's left for good
  (file, video, @, formatting) – on a phone the clip instead, in the page's bar where there is one, else at the field's last row's end (all the user, 2026-12-28) –,
  and the tools (the emoji before the format bar; on a phone only pictures and the format bar – video is the bar's camera, the user, 2026-12-28) float over it, outside it, on a menu's ground (the user,
  2026-12-24): faded in while one is in the field, gone as a finger or a wheel scrolls what it stands in, back as the
  field is tapped or typed in (`useToolsOnFocus`). In a conversation their room is always kept, so nothing moves as
  they come; at a page's top (`top`) and in a column (`inline`) they stand under the field, with room only then. The emoji open in
  place, no popover (the user, 2026-12-31): three rows of the page's grid over the tools (`EmojiRows` in a `Fold`; under them where
  those stand under the field), the chat going up with them, their search in the format bar's place – one picker in two
  places (`createPortal`), its search out of the message's form (`form=""`: ↵ with nothing found sent the message); a reaction's
  stays a popover (`EmojiPopover`). Pictures and videos on the message stand at that row's start,
  a row high, there without the focus too; a press shows one large (`AttachmentPictures`; the user, 2026-12-28), other files
  are chips in the field. `leading` (whom it goes to) stays in the field.
  `MessageList foot` has no ground of its own: what stands in it brings one (`bg-background`); a message's menu (`MessageBox` in `MessageList.tsx`:
  right click – beside it in its row too –, long press; no tools beside it any more, the user, 2026-12-28) – the browser's
  own menu stays on marked words and links, not on pictures (Safari marks the word under a right click before `contextmenu`, Chrome after it: ask `markedWords()`,
  never `getSelection()`); any emoji as a reaction (`chat_reactions.kind` is the emoji itself since 0222,
  `isEmoji`). The picker's names and search words are ours, not a CDN's:
  `apps/web/public/emoji/18/{de,en}` (emojibase-data, trimmed) – new data goes into a new folder number
  (`lib/emoji-source.ts`), frimousse keeps it in localStorage. Picker and data are fetched ahead (`emoji-ahead.ts`), and the
  `Fold` `waits` for the first rows (`onShown`): frimousse works them out in an idle moment, up to 100 ms later – they popped
  up in a box half open.
  „Gelesen“ under one's last message: `ChatMessagePage.reads` + the live event `read`.
  „Weiterleiten“ (`POST /chat/messages/:id/forward`, `chat_messages.forwarded`, 0224): files
  are copied, names in it call nobody, same workspace only; a mail's „Weiterleiten“ › „Per Chat …“
  (`POST /mail/threads/:id/messages/:messageId/chat`, `forwardMailToChat`) goes the same way (`passOn`),
  its files through the malware scanner. In Post „Anpinnen“ is one mail's (`chat_pins.message_id`);
  the next mail that comes in after it is pinned too (`pinAnswer`; one's own do not count), an older
  one pinned stays alone. A conversation of mails is pinned in the side bar only. „Anpinnen“
  (`PUT /chat/messages/:id/pin`, `chat_messages.pinned_at/by`, 0225; not `/chat/pins`, which
  pins conversations in the side bar): for everyone there, by whoever may write, agent chats too;
  `PinnedLines` over the messages, all of them with the latest page (`ChatMessagePage.pins`),
  a click loads the older pages up to it. „Im Thread antworten“ (`threadId` on posting,
  `chat_messages.thread_id`, 0226; `GET /chat/messages/:id/thread`): one level, same `seq` row as
  all others, so unread counts and news see them; the list leaves them out (`listMessages`), what
  reads all that was said (MCP) asks with `threads: true`. Beside the chat
  (`ThreadPanel`, `?thread=`); `ChatMessagePage.newThreads` says above the chat where one has
  unread answers, `lastSeq` is what an open chat reads up to. A deleted message with answers stays
  as „Nachricht gelöscht“. Not in threads: „Später senden“, pins,
  quotes; no threads in agent chats and mails; drafts there stay in the browser. The workspace's own
  emoji (`workspace_emoji`, 0227; deleted and named anew only in „Bibliothek“ › „Emojis“ (reactions go along, messages keep the name written and find it by `former`), added there or by the picker's „+“: its rows become a
  place to drop a picture on (`AddEmoji`, `ui/drop-zone.tsx`; the user, 2026-12-31) – while one shows, the chat takes no files (`useFileDrop`)): written `:name:` in the text and as
  `chat_reactions.kind`, a PNG of 128px drawn by us (a GIF stands still); drawn by
  `components/own-emoji.tsx` from the store `lib/workspace-emoji.ts`, unknown names stay words –
  as in previews, news, mails, the field and what the AI reads. Deleted, its reactions go. The picker
  has them as an own category, over the field simply first (`useEmojiData`, `resolveEmojiData`), a mail's field not. Not there yet:
  polls, GIFs (need an outside API – the user: later).
- **The pinned mails are a list of their own** (`PinnedMails`, two `GridList`s in `MailInbox`): what steps, picks
  or scrolls through the rows has to go over both – `mailRows()` has all of them, the pinned first; ⇧ from one
  list to the other is `pickAcross`, as React Aria knows a range only within one.
- „Bibliothek“ (`LibraryPage`, `?liste=`) holds what is used again, not every file (the user, 2026-12-25).
  „Folien“: Cloud's slide templates alone across all folders (scope `slideTemplates` of `listNodes`, by extension:
  `CLOUD_SLIDE_TEMPLATES`, or marked „Als Vorlage verwenden“ in a presentation's menu: `cloud_nodes.template`, 0236, for
  everyone who sees the file, set by who may edit it, not carried onto a copy; what lies inside a folder shared with
  one is not listed). „Fonts“: font files the same way (scope `fonts`), then those installed on the server (`GET /fonts`, `services/installed-fonts.ts`: `/usr/share/fonts`,
  on a Mac the repo's `fonts/google`); a tile is the name set in
  its font, each line as wide as the tile, no row for the name (`FontPoster`; the user, 2026-12-31). „Farben“: the brand's (`BRAND_COLOR_VALUES`, fixed), then `workspace_colors`
  (0230), rights as the workspace's emoji. „Icons“
  (Phosphor, MIT) and „Piktogramme“ (IBM Carbon, Apache 2.0): `features/icons/sets/*.json`, taken from
  the former icon library in the history (`97db06b29^`, with `scripts/icon-sets.ts` that built them).
  In Playwright the side bar's rows are `row`s too: look inside `getByRole('grid', { name })`.
  Icons, Piktogramme, Farben and Emojis are the files' own tile (`PictureTile`, `usePickedItem` in
  `FileBrowser.tsx`; the user, 2026-12-25: one part, no behaviour told twice): a click picks, a double
  click or Enter copies, the menu is the right click's, no „…“. What a file's tile gets, goes in there.
- Message features (2026-11-24): reactions `chat_reactions` (0177; since 0243 any number per person and message, each emoji once,
  not on deleted messages or call entries; area viewers can't) via `PUT
/chat/messages/:id/reaction`; answers `chat_messages.reply_to` (0178, set null when the
  original goes, same channel only) – `fullDtos` adds `reactions` + `replyTo` quote to every DTO.
  Search: texts are encrypted, so `searchMessages` decrypts the newest 5000 the caller sees
  (`visibleChannels`, shared with `chatHome`) in batches and filters in JS (≤ 30 hits);
  `GET /workspaces/:id/chat/search?q=`, shown between chats and mails in Sender's side bar only.
  `@alle` (`EVERYONE_TAG`, `mentionsAll`) counts as a mention of everyone but the writer
  (`mentionsHere`, also on edit; writers never mention themselves). „Als ungelesen markieren“
  (`PUT /chat/channels/:id/unread`) sets `readSeq` to just before the last message by someone
  else; an open conversation closes (it would be read at once). A failed send stays in the list
  (`failedSends` in `lib/api/chat.ts`, kept with „Without a connection“) with „Erneut senden |
  Löschen“. Online dot:
  `PersonFace` reads the header's `useOnlineMembers` (same query, no extra heartbeat). Topic:
  `channel.topic` under the name, „Thema festlegen/ändern“ for who manages it. Formatting is only
  rendered (`MessageText`: `**`, `_`/`*`, `~~`, `` ` ``, ``` fences, „- “/„1. “ lists) – the
  text stays as typed, so previews, pushes and agents see the marks.
- Live: one SSE stream per workspace (`chatLive`, events in `packages/shared/src/chat.ts`).
  The web side patches the TanStack caches (`lib/api/chat.ts`); sending is optimistic with
  `pending:` ids, the stream's copy and the POST's answer are merged by id. Agents in both side
  bars come from `ChatHome.agents`: creating puts the new one into that cache at once, deleting
  takes it out (`useOrderCloudAgent`, `useDeleteCloudAgents`); the server says `{type: 'agent'}`
  (`announceAgent`: who sees it before and after – owner, the area's people, everyone when shared
  without area) on a message to it, an area's agent made,
  share/move, rename, delete and an area's release – it was defined but never sent, so
  a new agent waited for the 30 s poll.
- Agents in a conversation: they stand there and say nothing (2026-12-25). An area's own agent stays
  `chat_channels.agent_id` (0134) – all of an area's rows share one, made by the first „Neuer Agent“ there
  (`makeAreaAgent`: shared, in the area, title „Agent“). Added ones are rows of `chat_channel_agents`
  (0170): `POST /chat/channels/:id/agents {agentId?}` (none: in groups/direct first the own one, then a
  new one, `newAgentTitle` „Agent 2“…, shared with the area in areas – the root area: the workspace's –
  private in groups/direct), `DELETE …/agents/:agentId` (anyone who writes there; it stays).
  Who may be added (`callableHere` in shared, server and web alike): one's own always; in
  `area`/`channel` shared agents of that area (root area: also shared ones in no area); in
  `group`/`direct` every agent one sees (`seesAgent`: areas one is in + own). `@<title>` is a link.
  A shared agent in an area is seen only by who sees the area, owner too; one's private one always;
  the area's own can't be moved or unshared. `releaseAreaAgents` hands an area's agents back to their
  owners (or deletes a shared one if the owner no longer saw the area). Leaving a group/direct one or
  the workspace takes one's own private agents out of it. The data export (`account-export.ts`) keeps to
  the same: an owned area agent only while one sees the area (else just one's own lines,
  `areaLeft`); agent chats are left out of `nachrichten.json`. A shared agent
  read by fewer (unshared, moved to another area, its area deleted) loses others' work
  (`forgetOthers`): chats someone else opened or wrote in go (the first chat only empties), desk rows
  the owner can't open go. Deleting an account deletes its agents (cascade), an area's own too –
  `agent_id` goes null.
- In Cloud (the user's call 2026-11-19, Sender to live in Cloud): `CloudLayout` wraps
  `ChatProvider` with `pathOf` (area/channel → `cloudAreaChat`, group/direct → `cloudChat`),
  `agentPath` and `homePath` – every link and notification click stays in Cloud. An area's views are its name · „Chat“
  · „Agenten“ (`AreaChatPage`: own channel as „Allgemein“, others as pills; the
  workspace's own area has files · Chat). The chats outside the areas (people, groups, agents)
  stand under the areas behind a line (`ChatRow`, folded: avatars). `CloudPage`'s selection box
  would block picking text: the chat stops `mousedown`.
- „Neue Gruppe“ (`GroupDraft`: one draft, one list of people, no checkboxes, `useNewGroup`; wide the list stays as it is, those picked lit in it,
  whoever is picked; the user, 2026-12-26): wide in „Team“'s column, „Erstellen“ at its foot in „Neue Gruppe“'s place, „Abbrechen“ over it, the page
  beside it lists those picked. Narrow a page of its own (`team/neu`, `NewGroupPage`): the name typed in the title, tabs Team | Ausgewählt (those picked, who are gone from „Team“ then: no checkboxes there; no agents in a group); by touch a row is pushed over (`PushRow`, no action beside it), to the right picks, to the left takes out – or by the button at its end, narrow never by a press on the row; on a phone the
  search a row floating over the bar (`searchRow="over"`, `useBarOver`), in the bar back and „Erstellen“ – only there,
  not in the head while the keyboard hides the bar. An agent's kept order
  opens on „Agenten“.
- Sender's page heads (`lib/title.ts`): the title as Cloud's (`text-display leading-tight`, a 36px
  row – the button's) on the line of the bar's „Neu“; no line under the title (the user's call 2026-11-19 – the
  channel's topic shows only while being changed).
- A page without a search of its own leaves ⌘F to the browser (`isSearchKey`, `searchKeyLabel`). A page's
  own field is one component, `ViewSearch`, on ⌘F (its tooltip says so), always on the right in the
  page's own row (the user's call). It is folded to its magnifier until wanted (the user's call
  2026-12-14): click, Tab or ⌘F open it to 352px (callers give no width), a query or the focus keeps it open, Esc clears,
  then folds; on a phone in the path's row (`PageTools`) or its own (`useSearchRow`); on a line of its own always open, shadcn's field as it is. The input lies over the folded field (opacity 0), so e2e
  `fill()` still works. `ListToolbar` fits its row to it open or folded
  (`search[data-open]`), not to its measured width: folded, the filter may show labels; opened,
  they fold away. Pages: Mein Bereich/areas/folders, Geteilt, Gelöscht (`ListToolbar search`), Post, Agenten and Aufgaben (beside the view toggle). Not on Bereiche's tree and
  net and on short lists (Verbindungen, Postfächer). Post's field (`?in=all`) finds by what the
  mails say too (sealed, so read per search: the newest 20 000 within 3 s, ~1 s for 20 000 of 3 KB;
  the hit's preview is where it says so). „Neu“: „Neue Gruppe“, no „Direktnachricht“.
- Looking at it: scratch API + Vite on own ports (`AUTH_DEV_LOGIN=true`, an own `DATA_DIR`:
  signs in by itself), seed people/areas through the
  normal routes as dev-login users. Other people need no login: with the scratch API stopped, a
  bun script in `apps/api` (so `@electric-sql/pglite` resolves) inserts `users` +
  `workspace_members` rows into `<DATA_DIR>/db`; then direct/groups through the routes. In
  Playwright, wait for the new conversation's header before typing – a fill right after a click
  lands as a draft in the previous one.
- Figma: file `tlERLeHU3vecdI3gsNNalR`, rebuilt from the app 2026-12-22, same pages as „Workspace“:
  Titel · Übersicht · Grundlagen · Bausteine · Screens (Hell, Dunkel, Mobil) · Präsentation ·
  Motion. The screens show an invented agency („Studio Nord“), the side bar is one component. The MCP cannot set a file's thumbnail
  (`setFileThumbnailNodeAsync` is refused) – the first page's frame shows, or set it by hand.
- Brand guide: file „Brand“ (`jQ3zukYpHoXENoX5tneZ99`), page „Brand Guide“, table „02 Produkte“
  (24:96) – one row per product. Sender's row (67:96) holds the app icon as layers one can change
  (the shapes of `scripts/app-icons.ts`), the mark as a component on white and black, and the
  word marks; their grey versions and Dock tiles are not drawn. The guide is where the icons are
  changed first – `app-icons.ts` follows by hand.
- Website (`apps/site`): Sender's page `/chat/` (de, fr), live, „Conversations that matter.“;
  its mark on the site was `features/cloud/assets/sender-mark.svg` (gone from the app since
  2026-12-17: Sender wears Eigen's mark)
  (the front bubble is its comment box, `--m-face` colours the reactions on a white mark). Screens
  from a scratch instance (dev login renamed to a persona, agents and „Aktuell“ by the real AI, mail
  by `page.route` fixtures), 1440 × 900 at 2×, dark.
- Telling (`features/chat/lib/notify.ts`, wired in `useChat`): a message from the stream is
  a notification when it is to oneself, in a group, or names one (`mentionsIn`, shared) – not
  when that conversation is open and the window focused. One per conversation (`tag`), a click
  opens it. Permission is asked only at a click, in „Einstellungen“ (`NotifyPreferences`; no card
  „Nichts verpassen“ in the account panel any more – the user, 2026-12-22). The icon's count (`badgeCount`: direct +
  groups + mentioned channels + agents + what waits in „Post“ and „Aufgaben“ as the bars count it; one function in
  `@slider/shared`, the user, 2026-12-27) goes to `navigator.setAppBadge` (installed web app): open, the page sets it (`AppBadge`);
  closed, every push brings it (`waitingCount`, `count` in the notice) and the worker sets it. An iPhone shows it only with
  notifications allowed. It cannot fall while the app is closed (read on the computer): a push must show a notification
  (`userVisibleOnly`), so none goes out for the number alone.
- Drafts (`lib/drafts.ts`, the user's calls 2026-11-20: „alles gebündelt in einem“, „über
  Geräte verteilt“): one store for every field one writes to, kept for the account on the server
  (`chat_drafts`, migration 0148, `services/drafts.ts`, `routes/drafts.ts`: text and target
  sealed, unique per user+workspace+key, only one's own – a member's GET is `[]`, a stranger's
  404; 100k chars, 300 per workspace, 1200 writes/10 min; in the export as `entwuerfe.json`,
  cascades with the account). This browser's copy (`slider.sender.drafts:<user>`, dropped by
  `forgetOffline`) is what fields show and the outbox: an entry without `synced` waits to go up
  (PUT ~0.8 s after the last key, DELETE `?at=` for one thrown away – kept empty until then).
  `useDraftSync` (mounted in `ChatProvider`, both apps)
  lists on start/focus/30 s and merges: the newer `at` wins (server too: `setWhere` on
  `updated_at`, a future `at` clamps to now), a synced one the server lost is gone (sent or
  deleted elsewhere); one without a target (a thread's) stays in its browser. Fields follow a
  change from elsewhere when not typed on.
  Keys: a conversation's id (`target.kind` 'conversation'), `mail:<thread>`, `agent:<agent>:<chat>`,
  `agent-new:<workspace>` (Neu › Agent, „Agenten“, Cloud's start), `agent-new:<ws>:<area>` (an
  area's „Agenten“ field, listed „Neuer Agent · <area>“), `mail-new:<workspace>` (to/subject in
  the target, kept even with no words; `dropDraft` clears them). „Entwürfe“
  (`useWorkspaceDrafts` → `DraftList`, both apps, the side bars' count) lists them all; an
  agent's other chat opens by `?chat=` (`AgentChatPage`, Cloud's `AgentPage`). Kept with every
  key, but listed and counted only once its field is left (`useWritingHere`, `useWriting`, per
  tab – the user, 2026-12-24); going back in takes it off the list until one leaves again.
- New mail (`MailCompose`): the `:threadId` `neu` (`NEW_MAIL`) of the mail route – the form
  stands in the reader pane (split/expand/close like a thread), the page on a phone. „Neue Mail“
  in the folders' row left of Posteingang (`MailToolbar`, both apps; on a phone that row scrolls
  sideways) and Cloud's Neu menu. Von (picker only with several mailboxes, default
  the list's tab), An (comma/space separated, checked client-side; server: `mailSendSchema`
  refuses CR/LF and non-addresses), Betreff, text; ⌘↵ / „Senden“ closes at once,
  a refusal puts the draft back, toasts and reopens the form if still on the list.
- Signature (`mail_accounts.signature`, 0165, plain text): set in a mailbox's „Bearbeiten“ (both
  forms, not when adding – the provider's sign-in would lose it) or by an agent's
  `update_mailbox`. Added on sending in `queueMail` (`withSignature`, shared – a blank line, then
  it), so drafts never hold it and agents' mails carry it; taken back from the outbox it comes off
  again (`withoutSignature`). Shown grey under the words: „Neue Mail“ always, a reply once it has
  words (`Composer`'s `signature`). The AI's reply draft is told not to repeat it.
- Mail (`services/mail*.ts`, `features/chat/components/mail/`, `lib/api/mail.ts`): one's
  IMAP/SMTP mailboxes per workspace. A colleague's mail with no one from outside on it is a chat
  message (`message.mail`, subject shown above its text); a conversation with colleagues only
  (`people[].userId` on all – e.g. one's own mail to colleagues) is `mailThreadKind` 'group': it
  stands among the chats in both side bars (`withMailChats`) and shows as a read-only
  `MessageList`; anyone from outside on it, colleagues with them or not: „Post“ (the place is „Post“ in both side bars, page titles and settings; one message stays „Mail“ – „Neue Mail“, „Mail gelöscht“; the addresses stay `/mail`) (`?postfach=<id>&ordner=<key>`, see below; „Ungelesen“ in the page head beside „Postfächer“ is one switch for every mailbox and folder, `slider.mail.unread`, not in the address – it keeps a mail read while it is on in the list until filter, folder or mailbox change), each mail a card. Same
  components in Sender and Cloud (paths from `ChatProvider`: `mailPath`, `mailThreadPath`,
  `mailAccountsPath`). Looking at it: mail rows are encrypted, so seed nothing – a scratch API +
  Vite (dev login) and Playwright `page.route(/\/api\/(workspaces\/[^/]+\/)?mail\//)` with
  fixtures shows every page.
- Mail list virtualized (2026-12-21, the user: an archive holds thousands): React Aria's `Virtualizer` with
  `MailRowsLayout` (`MailInbox`) – only the rows in sight are in the page. Never read the list's order or the
  open row from the DOM: `mailRows()` / `revealMailRow()` (`features/chat/lib/mail-rows.ts`, j/k, the next mail
  after Erledigt). The Virtualizer draws only rows with room (`Rect.intersects`: area > 0) – a row growing in from
  height 0 vanished at once (and the first load showed none): `MailRowsLayout.updateItemSize` keeps 1px at least
  and counts the 4px under a row into its size, so the gap grows and shrinks with it (layout `gap: 0`). The rows'
  DOM order is not their order on screen (views reused): sort by position in tests. „ResizeObserver loop completed
  with undelivered notifications“ while rows grow or shrink comes from React Aria's own observer on the list:
  harmless.
- ⇧-click after one picked by us (`useGridSelection` › `pickOne`: the top row on coming, j/k) – React Aria
  starts a range at its `Selection`'s `anchorKey`, a plain `Set` has none, so it picked the clicked row alone:
  `pickOne` keeps React Aria's own set when it is that one already, makes one of its kind (its class taken from
  the first it hands to `select`; not exported), and before that `select` makes the range itself (⇧ noted on
  pointerdown/keydown).
- Mail list rows (`MailInbox`, `useMailListLook` › `lines`, picked in the list's own row as the other pages' „Ansicht“ – `gridView` for two rows, `viewList` for one (`MailLinesPicker` in `MailToolbar`, not in Einstellungen), the
  user 2026-12-17): 1 or 2 of the page's 36px rows with 2px between (as a note's two in
  `FileBrowser`), 2 unless chosen; „Abstand“ und „Vorschau“ are gone. The first row: the picture
  24px, round (shadcn's avatar at `sm`) as every row's mark (an area's, an agent's, the workspace's), 6px from the
  row's edge (as a side bar mark), the menu 4px from the other; the name (14px) in the first row's
  middle beside it, as time and menu; the words' first line (12px, 16px lines) in the second
  row's middle, the subject (13px) halfway between both rows; words 1 line in two rows (three rows are gone)
  (a group's too, from the same line). One row: a table – „Absender“ (192px), „Betreff“ (256px), „Inhalt“ (the rest), „Datum“ (112px, `dateTimeOf`, one for all lists: „14:32“ today, „14:32 17. Dez“ this year, „17. Dez 25“ before; the user, 2026-12-24) under a `ListHeader`, each cut with „…“, all giving way alike when narrow (`ONE_LINE`). Only „Datum“ sorts it (the user, 2026-12-17: by sender or subject is what the search over the mails' words is for): newest first, clicked the oldest first – from the server, over the whole folder before `limit` cuts (`&turn=reversed`, stored `slider.mail.sort-turn`); pinned stay on top; tiles always by date. The column names stand still over the scroller (`MailBody`'s head slot, portalled from `MailInbox`): the rows end at them – in the tiles 20px under the toolbar, never under it; a hard edge there, no fade, no line (the user, 2026-12-17); the list's column reaches over the page's 24px foot (`-mb-6`) to its bottom. „Postausgang“ (`MAIL_OUTBOX`, no server folder): a tab after the special folders while anything written here has not gone (`send_state` set) – those stand nowhere else meanwhile (`arrivedOrSent`, Gesendet without them). The folder tabs count: Posteingang and Spam their unread conversations (from the side bar's list, as its count), Postausgang what waits. The open mail on the same rows (`MailCards`), no frame (the user, 2026-12-17): right under the subject's row, the picture (24px) at the column's edge; who wrote a row (`text-sm/9` – a text size's own line height beats a parent's `leading-9`), to whom with Cc and Bcc the next („an … | Cc …“); date „16. Dez 26“ right in the first, time under it (`dateAndTimeOf`); the words from the third row at 19px a line (two a row); „An …“ and the reply a row each, 2px apart. Between list and open mail
  exactly one row (36px), the grip in its middle. Rows on every page (`pageRowClass`, `RowList`,
  `ListHeader`, mail): the picked look starts at the page's edge – where the toolbar starts –
  never out towards the side bar; the content 10px inside, level with the head's words (`pl-2.5`)
  (the user, 2026-12-17: „immer der gleiche Abstand, auf allen Seiten“). No `-mx-*` bleed. The folder pill
  (`MailFolderPicker`) and Aufgaben' projects are 12px round like every `SegmentedControl` pill
  (`rounded-control!` on their `GlassPanel`, which is `rounded-panel`).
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
  provider's spam folder), `ai`, `person` (the menu's
  „Als Spam markieren“/„Kein Spam“), `null` = where it arrived. The AI also looks at what the
  provider put into spam (own hourly share, 15 vs 30, so a flood there starves no inbox look) and,
  told the provider said spam, judges itself: `spamAfterLook` – not ok and never answered → spam
  `ai`; ok on `server` spam with the latest mail's `auth` pass → back to the inbox, `ai`; never over
  `person`. `SpamMark` shows `ai` spam („Von KI aussortiert“) and `ai` not spam
  („Aus Spam geholt“) in the row and the head until its person decides. On the server only its
  person's say moves (`pushMoves`, IMAP MOVE, each round and right after the click/rule): a thread
  `spam_by` `person`/`rule` whose incoming mails lie in the other of inbox/spam is moved there
  (`folder`/`folders` changed, the new UID from UIDPLUS or null until the next read finds it by
  Message-ID); `server`/`ai` stay in Slider only – the provider's spam folder deletes by
  itself after days, other mail programs show no mark. Other folders (archive, own) never move.
  A UID gone on the server does not stall the queue: UID MOVE ignores it (RFC 3501 6.4.8, OK
  without COPYUID, imapflow returns the map) → the row counts as moved, `uid` null. Only a server
  answering NO (then imapflow returns false) or a missing target folder repeats a batch each
  round; nulling `uid` on any failure would drop mails that only met a passing error from all
  later moves and read marks (checked 2026-11-25, left as is).
- „Erledigt“ and „Später“ go to the server the same way for both (`services/mail-snooze.ts`,
  `mail.ts`): where a mail belongs is `folder`, where it lies on the server is `folders`;
  `placePending` finds the ones that differ, `pushPlaces` moves them at once and again every round
  until the server took them. An undo before that moves nothing. Its UID is of
  `serverFolder(mail)`, not of `folder`.
- Older mails (`readOlderMail`, `searchMailOnServer`): a mailbox is read forward from its first
  read (`next`); each folder keeps `sync[folder].oldest`, the lowest UID read (1: none left).
  `POST …/mail/older?account=&folder=` fetches the
  newest 50 below it (read-only UID SEARCH, 50 MB, `servers.older`), `POST …/mail/search?q=&in=all`
  what each word finds below it (subject, from, to, cc, body with `in=all`) in every folder but the
  trash, `mailSearches` rate limit. Both in the mailbox's turn (`working`, `turnFor` waits 20 s),
  through `ingestMail` only: no push, nothing told as arrived. Deleted rows have no tombstone, so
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
  folder (`spam_by` `rule`), also for a new mail into an existing thread (not over
  `person`); the AI (`spamAfterLook`) never overrides `rule`. A new rule places at once the
  person's threads whose latest incoming mail matches (`moved` in the answer); deleting one leaves
  them where they lie and clears `rule` unless another rule still counts. Set from the mail menu
  (`ruleActions`, 1:1 rows and the open mail – a group row has no single sender), listed under
  „Postfächer“ (`MailRules.tsx`), exported as `mail-regeln.json`. `orgDomain` lives in
  `@slider/shared` now (web names the domain as the server keeps it).
- No spam filter of our own (the user, 2026-12-26: nothing the platform has): the cell's Stalwart
  filters its mailboxes, other providers theirs – Office takes over their spam folder. The Rspamd
  connection went with `spam_symbols` (migration 0242); what it had placed counts as `server`.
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
  so app shortcuts see it). White sheet in both themes; the colour a mail lies on
  (its body's or the innermost full-size block's, `sheetColour`) reaches the edges and the foot –
  set on the frame's root and on the iframe itself (its white shows along the round corners); no `roll-away-list` fade over it. Pictures from outside: left out (count in
  `<meta name="slider-remote-images">`) until „Bilder laden“ (per mail, remembered per tab) –
  then each goes through `…/messages/:m/image?src=` which fetches only a URL the mail itself
  names (404 otherwise, so no open proxy), upgrades http to https, `safeFetch` (public IPs, DNS
  pinned, no cookies/referrer), ≤ 5 MB, type sniffed from the bytes (png/jpeg/gif/webp/avif),
  1500/h per person; nothing is stored server side. Playwright logs „Blocked script execution … sandboxed“ for its own probes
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
- Mail page (`components/mail/MailView.tsx`, `hooks/useMailView.ts`): the open mailbox is the title,
  from two on a click lists the others, „Alle“ first (`MailboxTitle`; one part with the places of
  „Aufgaben“ and the calendar's sources: `components/title-choice.tsx` – the user, 2026-12-24)
  (`mailboxLabels`: its own name `mail_accounts.label` (migration 0146, encrypted, ≤ 60, trimmed,
  empty = default) else Google / Microsoft by sign-in, else the preset's name, else the domain; the
  same default twice → addresses). Renamed in place (`MailboxNameInput`, like Cloud's
  `NodeNameInput`): „Umbenennen“ in the title's list (only one
  mailbox: double or right click on the title), or in
  a row's menu under „Postfächer“; PATCH `{label}` optimistic (`useRenameMailAccount`), owner only
  (others 404). `mailAccountPatchSchema` has no defaults – zod 4 fills a `.default()` in even under
  `.partial()`, so a rename once set the name empty and the ports to 993/465. SMTP whose port is
  silent (timeout/refused, `silent` in `mail/servers.ts`) is tried once the other usual way – 465
  TLS ↔ 587 STARTTLS, same host – and the way that worked is saved (`checkSmtp`): Hetzner Cloud
  (also AWS, GCP) blocks 25/465 going out, so CCT's kasserver with 465 failed from prod while it
  worked from a Mac (probed 2026-11-23). „Neues Postfach“ is
  a page of its own (`…/nachrichten|dateien/mail/postfaecher/neu`, `routes.*NewMailbox`,
  `ui.newMailboxPath`; `NewMailbox` in `MailAccounts.tsx`, Sender's page wraps it in a
  `CloudProvider` for the chat): only the add form; OAuth
  returns (`?anmeldung=`) land there or on the new mailbox. No filter
  on what is typed into a chat (a password in the chat or in a picture is the person's mistake –
  a text filter had too many holes, so it went). The mailbox tools of connected apps (`services/mail-agent.ts` definitions,
  `mail-agent-run.ts` runs them – apart because `mail.ts` → `chat` → `call-records` →
  `cloud-agents` would cycle):
  `list_mailboxes`, `check_mailbox` (`checkMailAccount`, not under the route's 20/h limiter – it
  only reaches the kept servers), `update_mailbox` (label/name/signature) and `prepare_mailbox`
  (everything but the password → `MailPrepared`, in memory 30 min per person+workspace, lost on
  restart; `GET /workspaces/:id/mail/prepared`, cleared on add; the form takes each one once by
  `at`, focuses the password; a known provider's hosts always its own, the app's ignored; other
  hosts not of the address's domain (`mailServersToCheck`, shared; none for a known provider or
  OAuth) turn the form's agent notice into
  „Server prüfen“ above the password). No tool has a password field (asserted in `chat.test.ts`); no delete tool. Switching
  mailbox: the tabs morph (`startViewSwitch` / `useViewSwitchTop` in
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
- What an AI made of mails is gone as code (2026-12-25, the user builds it anew): the look at each
  new mail (`mail_threads.context`), the panel's bullets (`mail_insights`), a reply's draft, the
  suggested folder and event. Stored rows stay: in the account export as `aiContext`/`aiSummary`,
  `sweepMailInsights` (`retention.ts`) drops the bullets older than 14 days. `spam_by` `ai` stays
  on older conversations with its mark. An attachment goes into Cloud through `mail-filing.ts`.
- Mail for connected apps (`MAIL_TOOLS`): `read_mail_thread` gives each mail in `<mail …>` marked as
  content from outside, ≤ 40k chars, newest kept; header addresses through `addressWords` – a quoted
  local part can hold `"</mail>`, so no quotes/angle brackets, the address in parentheses; only
  `outgoing="yes"` – `outgoing` and in `sent` – marks the person's own, a From with their address does
  not. Only their mailboxes in that workspace; nothing of a mail is logged. `draft_mail_reply` writes
  the answer as the person's server draft under the reply field's key (`mail:<thread>`, target `mail`) –
  never sent; text already kept there is not written over without `replace`.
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
  cannot be added any more (`noPassword`: the form says so at once). A refused check answers 400 with
  `error.mailCheck` (`step`, `serverSays` – the server's reply without tag, password, username,
  IPs, Microsoft's trace); only sign-in replies are passed on, never banners. Probe with a made-up
  account (`openssl s_client -connect host:993` + `a1 CAPABILITY`), never a real one.
- Mail and calendars through Microsoft/Google sign-in are gone (2026-12-18, the user's call):
  only IMAP/SMTP with password, CalDAV and the cell's mailboxes. Existing such mailboxes keep
  their mails; `retireMailOAuth` (`services/retired-connections.ts`) marks them signed out once at
  start, nothing reads them again.
- Calls: see „Calls“ below.

- Gone since 2026-12-15 (the user: the starts empty): `/chat/triage(/read)`, `/chat/summary`,
  `sender-triage.ts` – history below. Sender's start („Aktuell“; the user 2026-11-24: „kompakt sehen was es zu tun gibt … komplett
  AI-native“) is a to-do list, `components/Triage.tsx` over
  `GET /chat/triage?ai=0|1&mailbox=` (`services/sender-triage.ts`): everything unread – chats,
  agents, mail incl. spam – in `TRIAGE_GROUPS` (mentions, direct, requests, conversations, agents,
  mail, notices, newsletters, spam). `ai=0` sorts at once by rules (mention, direct, a mail's
  `context.kind`, list headers, no-reply regex); `ai=1` lets the quick model move mail between
  groups (never out of spam), write a line per item, a sentence per group and a headline – never spam. The client shows `ai=0` first, then the AI's answer
  (`shownTriage` keeps its last answer for what is still unread while it is asked anew). The
  server keeps the answer per user/workspace/mailbox until something new comes in: only reading
  (the unread marks a subset of the kept ones) reuses it, no second AI call. No spinner (the user
  2026-11-24: „man sieht da immer kurz die lade animation für ki … soll nicht so sein“): once an
  answer is kept, `ai=1` returns it at once (new items without their line); `chatLive.watch` remakes it ~8 s after any live event for whoever looked in the
  last 3 days and publishes `{ type: 'triage' }`, so the page refetches. Kept in memory only: the
  first look after a server start waits for the AI (the page shows the count meanwhile). Watch
  sees only events that are published, and publishers skip when nobody has Sender open
  (`chatLive.open`). `agenda` („Heute und diese Woche“): events of the next 7 days, one's open
  to-dos due in them or overdue, and read mails of the last 30 days the AI finds a date in; no
  AI = events + to-dos as they stand. The words speak to the person („du“, never their name, no
  „;“ – `SPEAK_TO_THEM`/`withoutSemicolons` in `ai-prompt-parts.ts`, also news and the calendar
  overview).
  „Alle gelesen“ = `POST /chat/triage/read` (chats only where they are the caller's unread);
  „Abbestellen“ = `POST /mail/unsubscribe` (`services/mail-unsubscribe.ts`): RFC 8058 one-click
  POST through `safeFetch`, else a mail to the `mailto:`, else `link` – the page handed back and
  the thread left unread, so it stays on the list with „Seite öffnen“. `List-Unsubscribe` is kept
  per mail since 0179 (an agent's card names the host or address it goes to and pins it;
  the card for an answer pins whom it reaches the same way)
  (`mail_messages.unsubscribe`); older mails get it once from the server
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
  `cloud-agents.ts` imports both lazily: a static import closes a cycle through `chat`
  (`chatLive` before initialization – the API did not start).

## Attachments – files on what is written (`services/attachments.ts`, `services/sent-files.ts`, `features/attachments/`)

- One store for every field: a file goes up at once (`POST /workspaces/:ws/attachments`), waits
  as its writer's row, and the parent claims it on send (`claimAttachments`, all or none, ≤ 10);
  the parent keeps `Attachment[]` in its own sealed jsonb and calls `deleteAttachments` when it
  goes. Unsent ones are swept after 7 days. Web: `useAttachments` + `AttachButton`,
  `AttachmentChips`, `SentAttachments` – paste (`onPaste`) and the paper clip in every field.
- On a phone a chat's and an agent's own page have the camera and the clip in the bar beside the folded one (`BarFiles`, the user, 2026-12-25 and 28);
  the field then has no clip (`filesInBar`) – a thread's, a profile's and Post's keep theirs. The camera opens live
  under the field, as Claude's app has it (the user, 2026-12-25): `CameraTray`, pressed a photo, held a video – slid right onto the
  lock and let go there it films on till pressed again (the user, 2026-12-27) –, both on the message at once. By the browser itself (`useCamera`: `getUserMedia`, `MediaRecorder`; no library has more for it), the microphone asked for
  by the first video only. It stands in the keyboard's place, as high as the last one: `useInKeyboardPlace` says so to
  `useRoomOverKeyboard`, so page, head and bar do all they do for a keyboard. Tapped into the field the keyboard takes over; iOS pushes
  the page up then although nothing moves, unless the field is unseen for that moment (`holdForKeyboard`).
  Up, down and under the finger the page goes right on it (the user, 2026-12-27: „ruckeln“): it has its new height from the first
  step on, and the `WITH_KEYBOARD` runs stand paused, set by how far out the tray is (`followSlide`, `onPull`) – on their own
  they were a second movement beside or after it. The live picture is put in only once the tray stands (`arrived`).
- Refused, the tray offers the system's camera (`<input capture>`), which needs no leave. The simulator has no camera: look at it in
  Chromium with `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`.
- The tray's screen button (the user, 2026-12-28) opens the `RecorderPanel` under the field once the tray is out (`PanelPresence`
  `onGone`; earlier it stands where the field was): „Bildschirm“ or „Mit Kamera“. Only where the browser has `getDisplayMedia`
  (`canShareScreen`): iPhone and iPad from iOS 27 (the whole screen, in other apps too), no Android browser. The simulator
  has the function but shows no picker: the promise stays open. iOS mutes camera **and canvas** tracks as soon as the page
  is hidden, the screen's not (WebKit `Document.cpp`, `updateCaptureSourceToPageMutedState`), so there nothing is composed
  (`recordsBareScreen`): the bare screen is recorded, the face is in it by standing on the screen, gone in other apps.
  Read in WebKit's source, not yet tried on a device (2026-12-28).
- An iPhone films QuickTime (`video/quicktime`), which `isVideoAttachment` does not take: `useAttachments` packs it into an
  MP4 first, nothing encoded anew (`quickTimeToMp4`); where that fails it goes up as a plain file. HEVC stays HEVC.
- AI input: `attachmentBlocks` (pictures as image blocks, documents as `<datei>` text) plus
  `ATTACHED_FILES_ARE_DATA` in the system prompt.
- Kept on the thing (the change carries the whole kept list + new ids, the server claims new
  ones and deletes gone ones): to-dos and calendar events (Slider calendars only – a mail
  calendar's event refuses files, and one with files does not move to a mailbox).
- `generateImage` (`ai-providers.ts`, no feature calls it at present) takes pictures to go after
  only where the image model does (`takesImageReferences`: FLUX Kontext/FLUX.2 `input_image…`,
  gpt-image `/images/edits`). Checked live with the instance FLUX key.
- Open: an agent's „Wiederholen“ instruction takes no files (would need storing on the schedule).
- Gaps: any member with an attachment's id can load it; attachments count against no quota and
  are not in the account export.
- Chat files (`chat_files`, migration 0172): every file sent in Sender is noted with its
  conversation (the title: its name, „Dateien“ beside it; `useChatView`,
  `?ansicht=dateien`; an area's chat under its area's title has no „Dateien“ – its files are the
  area's). An area's chat copies it at once into the area's top folder „Chat-Dateien“ (as its
  writer; no edit right → chat only). „Verschieben“ moves
  the Cloud file, „Ablegen“ (chats outside areas) files a copy into the place.
- Agent and Cloud-AI files (`services/chat-files.ts`): what is newly put on a message to an agent
  (`keep` in `cloud-agents.ts`) or to Cloud's AI (`startCloudChat`) is copied into „Chat-Dateien“
  – an area's agent: the area's, else (and where the area refuses) one's own. Files that came with
  a Sender message are not copied again. Fails quietly: the
  file stays on the message. The agent's „Dateien“ tab lists its messages' files client-side
  (`agentFiles`, no time, no „Ablegen“).
- Videos (`isVideoAttachment`: mp4/webm) go up to 200 MB (`attachmentLimit`), the rest 25 MB;
  the route serves them inline with byte ranges (206/416), `?download=1` still downloads.
  `SentAttachments` plays them in the message (own `<video>`). Mail skips attachments over 25 MB anyway.
- A voice message plays only once its whole file is in the browser (the user, 2026-12-29): `useSoundFile` →
  `blob:` address, a spinner in the play button meanwhile. Up to 4 MB it loads as it shows, a longer sound at the
  first press. Streamed (until then) it stood silent at 0:00 over a slow line, the button already on „Pause“.
- Recorded video (Sender's composer: „Foto oder Video aufnehmen“ in „+“ – „Foto aufnehmen“ beside the start puts a photo
  on the message (the user, 2026-12-29: a laptop has a camera too) –, on a phone the screen button in the bar's camera; `RecorderPanel` with
  `editor`, open while `Attachments.filming`; alone in the field it goes at once as a voice memo does, beside words or files it is
  put on them) stands in the page under the field, all of it one 16:9 picture with its buttons on it, at most 60dvh
  high, and comes up from below with the field and the conversation (`Fold rises`; the user, 2026-12-29). In chats and
  areas (`filmsInHead`) it stands in the page's head instead (the user, 2026-12-29): `CloudPage` offers it as a stage
  (`OnHeadStage`, `lib/head-row.tsx`; not on a phone, not in a thread), path, name and tabs out of sight, the head
  growing to 8 rows, 12 with a take to cut, less in a low window. The picture is whole in the middle and fills the
  rows from edge to edge, its buttons to both sides of it (on a page under 48rem in a row below); a second blurred
  `<video>` runs on to both sides – after the sharp one, which the photo and the keys take as the first. The stage clips
  with `overflow-clip`: `overflow-hidden` still scrolls when something in it takes the focus. It is outside the
  form: Enter on the cutter's sliders would send the message. A video is
  cut in the browser (`attachments/media/lib/cut-video.ts`, Mediabunny over WebCodecs: decode the
  kept parts, encode one MP4 again – no ffmpeg on the server, cut parts never leave the device).
  Needs `VideoEncoder`/`AudioEncoder` (`canCutVideo`; Safari 16.4+, Firefox 130+).
- What a message's video or voice memo says is not read (removed 2026-12-25 with the old AI
  features): it is named only. Older files may still have a `<key>.digest` beside them – deleted
  with the file (`attachmentBlobs`).
- PDFs on a Sender message show their pages over
  their chip – Cloud's preview, one component (`components/page-strip.tsx`; Cloud's `PagePreview` and
  `DocumentPages` in `AttachmentParts.tsx` only say where the pages come from). Only where
  `SentAttachments` gets `pages` (Sender's `MessageList`); to-dos and events keep chips.
  An upload: `GET /attachments/:id/pages` (`{ pages, ratio }`, 404 = none → chip alone),
  `/thumbnail`, `/pages/:n` (`services/attachment-pages.ts`): PDF only (an office file stays a
  chip), one drawing per file at a time; everything under
  `<key>.pages/` (info, small first page, drawn PDF, page JPEGs), deleted as a prefix by
  `attachmentBlobs`; failed is remembered (`pages: 0`). A Cloud file pointed to uses Cloud's own
  `/cloud/nodes/:id/pages`. Sized by the pages: ≤ 400 px tall, ≤ 512 px wide. `MessageList`
  keeps a list that stood at its end there while previews and cards load (`ResizeObserver`).
  Checked in a scratch e2e (PDF; dark, light, phone; 2026-11).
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
    (`LinkedText chips`), the AI chat (`rich-text.tsx`), pages, a to-do's description and an event's notes (`WebTextarea`: the
    shown text while not typing, a click beside a link makes it the field again). Asked only once
    on screen (`useSeen`), under the workspace of `LinkScope` (app root – `lib/` can't read
    features). Not for mail – received (a fetch could open one-time/unsubscribe links) or written
    (the user's call 2026-11-27) – nor in an event of a mail calendar (`calendar.mailAccountId`: its
    notes are an organizer's invitation – RSVP, one-time links; `EventPanel` `previews`). Not for what
    an AI wrote either (`AiWords`: answers, agents' messages, an agent's to-do): the preview would ask an
    address it was talked into writing, with what it knows in it, before anyone clicks. On a page (no author per
    block) what an AI writes is stored as `[url](url)` instead: `withPlainLinks` / `textWithPlainLinks`
    (`shared/page/plain-links.ts`, found with the page's own reader), at every AI write –
    `editDocument` `byAi`, `write_page`, `create_page`, `write_file`, what still waits on an agent's desk (`bytesOf`);
    addresses the page showed before stay. Pages from before 2026-12-23 stand as they were. A
    to-do's description and an event's notes: `plain_links` on the row (0233, `services/plain-links.ts`),
    set at every AI write (MCP, the task contract; an event from a mail or moved out of
    a mailbox too), kept through a person's change until the words are emptied. A chat message
    likewise (0234, `chat_messages`/`chat_scheduled`): an agent's, the AI's, a mail's, and what an app
    posts over MCP (`post_message`, also planned) – under the
    person's name, but marked; passed on, it stays marked. Sent over MCP before 2026-12-23: not marked, nothing tells them apart. Sender showed a card under every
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
- Tools: `list_todos/read_todo/create_todo/update_todo` for apps in `mcp-cloud.ts` (person by name/mail/id).
  One line per to-do: `todoLine`; by id or number: `todoByRef`.
- Live: `chatLive` event `{type:'todos'}` to the owner or the area audience → web invalidates
  `todoKeys.all`. Web: overview in Cloud's side bar (`/dateien/aufgaben`, by place, finished folded),
  a tab per area (`/dateien/bereich/:id/aufgaben`, by status in Linear's order). Mail aside „Zu tun“ →
  „Als Aufgabe anlegen“ (own, with the mail as `source`).
- A to-do opens in the side panel beside the page (`TodoPanel` in `CloudLayout`, `?aufgabe=<id>`,
  `CLOUD_TODO_PARAM`), as a file's details (`?datei=`): one panel at a time, each opening clears
  the other's param. Rows (list, area tab, „Deine Aufgaben“ on „Zuletzt“) toggle it; Esc or ✕
  closes, Esc in a field keeps what was typed. It reads the to-do from the overview list.
- Dates: `components/calendar/` – `days.ts` (local `YYYY-MM-DD`, noon dates, Monday weeks),
  `MonthGrid` (the small month: due picker).
- Calendars (`services/calendars.ts`, `/dateien/kalender`): an area's own calendar and one's
  private one are made lazily on the first list (partial unique indexes keep it to one each);
  sub-calendars carry their parent's area/owner, depth ≤ 3. All-day events are stored as UTC
  midnights (end exclusive), sent as `YYYY-MM-DD`. The page (`?ansicht=tag|woche|monat|jahr|
agenda`, `?tag=` anchor, keys D W M J A, T, ← →): `entries.ts` turns events + due to-dos into
  entries, `CalendarViews.tsx` draws them straight on the page, no card. The row under the title
  (`CalendarToolbar`, as `TodoToolbar`): the views as tabs (signs alone below 920 px of row – an
  event beside, a phone), on the right the days shown (a click: the small month, dots where
  something is), „Heute“, ‹ ›, and `CalendarFilter` – which calendars/„Aufgaben“ show, per browser
  (`slider.calendar.hidden:<ws>`), then „Neuer Termin“ (the day open beside, else the one one is on). The gear at the top right is a
  menu (2026-12-22): on „Alle“ „Bild“ – one of four (`CALENDAR_COVERS`), kept per
  browser (`slider.calendar.cover`) –, on a mailbox's calendars „Postfach verwalten“, on the
  workspace's none; no way to the calendars' settings there (the user: „den Link soll es gar nicht geben“). Gone since
  2026-12-22 (the user: „ki seiten bums soll raus“): „KI zum Kalender“, the column on the right
  (`CalendarAside`, `AsideAgent`), since 2026-12-25 its server part too. An event opens in the side panel (`?termin=<id>`, `neu` with
  `neu-tag`/`neu-um`, `tag` with `am`: a day's entries) – one panel with `?aufgabe=`/`?datei=`.
  Month and time grid as Apple's: a click shows the day beside, a double click makes a new event
  where the _first_ click was (`useDayClicks`) – the panel coming in shifts the days (`mr-14`)
  under the second click. Mail accounts' calendars:
  `services/calendar/remote.ts` (CalDAV through `fetchHop`). Their list
  is kept as calendars of kind `mail` (`calendar/mail-calendars.ts`, `remote_id` sealed: a CalDAV
  URL holds the address), compared every 15 min (a first look waits ≤ 5 s); events are never
  stored, only held in memory 5 min per range. Tests:
  `createTestContext({ mailCalendars })`.
- Writing to mail calendars (events and calendars, as one's own – same panel, menu, confirms):
  event ids are `mail:<calendar row>:<provider's id>` (encode them in paths – CalDAV ids
  hold `/`, `=`); `services/calendars.ts` checks the calendar is the caller's before
  `mail-calendars.ts` asks the provider, and a write drops the held range (5 min) of that
  calendar. What may be done is `calendars.remote_rights` (migration 0163), set at each compare
  from CalDAV's `current-user-privilege-set`; unknown: everything may be tried, the server
  refuses. Conflicts: the etag seen (held, `If-Match`, CalDAV `getetag`) → 412 → „Der Termin
  wurde inzwischen woanders geändert.“, the range read anew. Occurrences of a series: CalDAV
  refuses (RRULE/RECURRENCE-ID or an id `uid/<start>`) – overrides are not written. Moving
  between a mail calendar and another is make-there + delete-here (new id; the panel follows it).
- Calendar colours and names (user's call 2026-11-25, migration 0191): `toCalendar` derives them –
  an area's own calendar the area's colour, one's private one `users.color` („Deine Farbe“),
  sub-calendars without a colour of their own their area's / one's own (`useUpdateMe` and
  `useUpdateCloudArea` drop the calendar queries). A mail calendar may be renamed and coloured
  in Slider alone: `calendars.local_name` (sealed) / `local_color` over the provider's
  `name`/`color` (the 15-min compare rewrites those, never the local ones); a rename goes to the
  provider where `remote_rights.rename` lets (user's call: at the source where it can, only else here) (and clears `local_name`), else – or refused there
  after all – stays here; colours
  (palette accents or `#rrggbb`) are always here alone. So every own mail calendar has
  `canManage`. The list under „Einstellungen“ (`CalendarList`) offers its „…“ on right click too: „Umbenennen“ in
  place, „Farbe …“ (`AreaColorPicker`, `components/area-color-picker.tsx`, in a dialog, as a folder's) for private sub-calendars and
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
  panes (`CalendarStrip.tsx`, `data-strip`, middle `data-pane="0"`), each loading its own range
  (`useCalendarPage`: what other ranges hold shows while it loads). A finger swipes natively
  (snap); a wheel/trackpad does not – snapping takes its steps one by one and springs back – so
  the strip's `wheel` handler follows it, turns once past 12 % of the width and lets the
  rest of that swipe pass (its getting faster too: only one rising again after it faded is a new
  one). The turn (and `slide()`: arrows, keys) is a glide on from the swipe's speed, `useStripGlide`
  in `motion.tsx` (as long as Animationsdauer, snap off meanwhile, a touch cancels it; from
  2026-12-16 to 22 there was none: the page sprang from 80 px to the next – the user: „das wischen
  zwischen monaten ist noch kaputt“). Swiped or pressed again before it is there: at once there, and
  on (`halt()`, `going` in `CalendarPage`), so no turn is lost.
  Settled (`scrollend`, else a 140 ms pause) → `onStep` → the URL
  moves and the strip recentres unseen. Programmatic `scrollLeft` writes fire `scrollend` every
  frame and router navigations render as transitions: after a turn the strip ignores settles until
  the new middle page key is in (`turned`, at most 1.5 s – `unturn`, for a turn overtaken with no
  new middle; the strip is not scrolled back then), and a new middle stops any glide still running
  (`arrived`). `navigate()` in `CalendarPage` slides to the page beside
  (carrying the asked day in `sliding`, else the month's 1st would win), jumps further away, and
  changes the view between views. Pinch (`zoom.ts`, `ZOOM_CHAIN` tag→woche→monat→jahr, agenda not
  in it): Ctrl+wheel (Chrome/Firefox/Electron trackpad pinch; 100 wheel units = stretch 1, a
  trackpad still 200 ms has let go; |delta| ≥ 50 or line mode is a mouse notch, 40 units a step),
  Safari's `gesture*`, two fingers; past a log stretch of 0.25 the view changes once per gesture,
  in onto what is under the fingers (`data-day`, `data-month`). Nothing flies between views (the
  user, 2026-12-16: Cloud and Sender without motion; the clone-overlay flight with springs and held
  zooms was deleted 2026-12-17 – it is in git history before then). A week's/day's hours keep
  their scroll across panes and views (`hours` in `CalendarViews.tsx`, synced by `data-hours`).
  Changed, the touched page leaves the DOM and its `touchmove`/`touchend` no longer bubble to the
  frame: listeners go on each touch's target. A two-finger move that is not cancelable (one finger
  already scrolled the strip) is a swipe, never a pinch; iOS's `gesture*` are ignored while
  fingers are down.
- An account's uses come and go apart (Post, Kalender): one `mail_accounts` row per address per
  workspace, `calendar_only` = no mailbox, `with_calendars` (migration 0164) = its calendars stand
  in the calendar. Removing calendars (`DELETE /mail/accounts/:id/calendars`): `with_calendars`
  off, calendar rows dropped, never read or written (`mailEvents`, `writing()` → 404); calendars
  alone → the row goes. Removing the mailbox (`DELETE /mail/accounts/:id`) with calendar rows:
  the row turns `calendar_only`, mails/threads/uploads and folders dropped, hosts and password
  kept (CalDAV); without calendars the row goes. On again: `POST …/calendars`; `POST …/mailbox`
  for password calendars alone (servers checked again). A password mailbox added for the address
  of password calendars alone joins that row. Every mail path still skips `calendar_only`
  (`listMailAccounts`, `ownAccount` – only delete takes it –, sync, `sendQueued`, address book,
  logos); `GET /workspaces/:id/calendar-connections` lists it; renamed by
  `PATCH /mail/accounts/:id` with `label` alone. `GET /me/mail-accounts` lists every workspace's
  rows with their uses for „Verknüpfte Konten“.
- The calendar's settings stand only in Post's „Einstellungen“ (the user, 2026-12-22), not in the
  general ones: its tab „Kalender“ (`/mail/postfaecher?tab=kalender`, `CalendarSettings`; the
  calendar's own page of before, `/dateien/kalender/konten`, leads there) has the areas'
  calendars, one's own, „Aufgaben“ (`CalendarList`) and „Kalender abonnieren“. A mailbox's
  calendars are at the mailbox: Post › Einstellungen › Postfächer › its details, row „Kalender“
  (`AccountCalendars`: boxes, „…“, „Neuer Kalender“, „Verbinden“ when off), „Kalender entfernen“ in
  its menu. Calendars without their mailbox (`calendar_only`) stand dimmed under the mailboxes,
  open the same way (`ConnectionDetails`), „Verbinden“ adds the mailbox (password ones only).
  „Entfernen“ everywhere here: the link goes, the account at the provider stays.
  „Einstellungen“ › Profil › „Verknüpfte Konten“ (`LinkedAccountsSection.tsx`, only once a mail account exists):
  one row per address with its uses, the menu leads to the mailbox in Post of each workspace.
  `CalendarList` and the filter only group (`useCalendarGroups`): an account's
  calendars under its `label` or address (`useCalendarAccounts` – no group until mail accounts and
  connections loaded, never a made-up name).
- AI tools `list_calendars/list_events/create_event/update_event/delete_event`: definitions in
  `calendar/agent-tool-defs.ts` (kept free of service imports – `APP_TOOLS` is built at load and
  `calendars.ts` → `chat` → agents is a cycle), run by `calendar/agent-tools.ts` for apps
  (`mcp-cloud`).
  Times in and out are Europe/Berlin; a whole-day `end` is the last day, inclusive.
- Meetings (migration 0190): an event's `meeting` is a call in one of Sender's conversations
  (`calendar_events.call_channel_id`, FK `chat_channels` set null) or a link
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
  a mailbox's calendar shows no meeting line until it has a link), no notice of a meeting coming up anywhere (removed
  2026-12-16, the user: „die anstehenden meeting hinweise können ganz weg“); „Beitreten“ is on
  the event – a call joins with video through `CallProvider`, a link opens outside
  (`window.open`, desktop: system browser).
  A new link on a mail calendar's event replaces the old one where it stands (place, else notes);
  one over 500 characters goes to the notes (also when replacing in the place: the old link leaves
  it with its separator, not twice into notes that hold it; such notes are written, cut at 20 000
  as read); only the place or notes the link changed are written
  to the provider (what is read is cut to Slider's lengths). Taking the meeting off leaves the
  provider's own. `useCallPlaces` leaves out channels of areas one only
  views (Sender lets reviewers write, the calendar refuses a call there).

## Calls – audio, video, screen (`services/calls.ts`, `routes/calls.ts`, `features/calls/`)

- Every conversation can call: the header of `ChannelPage` (Sender and Cloud's chats alike)
  has one „Anrufen“ (`CallButtons`; the user, 2026-12-22: no
  „Videoanruf“ beside it – the camera goes on in the call), „Beitreten“ with the faces while one runs there,
  „Im Anruf“ while one is in it. Direct and group conversations ring their people (45 s,
  `CALL_RING_MS`); an area's or `#channel`'s call is a meeting – it rings nobody, whoever sees the
  conversation may join. One person is in one call at a time (joining elsewhere leaves the
  other, also another tab's). A direct call ends when one hangs up; every call ends empty,
  declined or unanswered („Anruf beendet“ / „Anruf abgelehnt“ / „Niemand hat abgenommen“).
- From everywhere: `CallProvider` sits in `App.tsx` around the router (not in a route), so it
  rings and the call goes on on every page of every app while one navigates in
  the page. It reads `/me` only from the cache (`skipToken`) – it never asks itself and never
  sends a signed-out page to the login; popups (`window.opener`) skip it. Outside the router, so no
  router hook in its tree (`useAgentAvatars`, then through `useSearchParams`, blanked the app on every call in
  1.6.8–1.6.9). Ring and ringback are made by WebAudio
  (`lib/sounds.ts`), a system notification when the window has no focus and may.
- In the **head** of its own conversation (the user, 2026-12-31): on the direct chat's or group's page and on
  every tab of its area `CloudPage` gives it `CallHeadPlace` (`callHere`, by `tab.of`), the head eight rows high,
  path and name out of sight, the tabs under the pictures and usable. `CallDock look="head"`: up to four side by side
  (of more those who spoke last); its buttons (`CallControls`) at the end of the tabs' row on every tab, in
  „Im Anruf“'s place, clock, float and enlarge on the pictures' upper right. The camera (`OnHeadStage`) goes before it, the call stands
  in the column meanwhile. Not on a phone. Everywhere else as follows. Testing it with others needs their accounts:
  in e2e add rows to `users`/`workspace_members` with the API stopped, then `x-dev-person` per browser context.
- Where a call shows (the user, 2026-12-22): **small** over „Neue Gruppe“ / „Neuer Bereich“ in the
  list's column, eight rows high (`min-h-71`); on a page without that column at the foot of the
  unfolded side bar; the bar folded, it **floats** in a window of its own. **Large** it is a page
  of its own below the conversation (`CallPage`, `…/bereich/:id/anruf`, `…/chat/:id/anruf`; the user,
  2026-12-31: „nicht wie ein Popup“): in the path, back and forward lead there, `CallControls` in its head, „Verkleinern“ goes back;
  not in that call (hung up, loaded anew) it passes on to the conversation. No green dot anywhere.
  The pages say where (`CallPlace` in `ColumnFrame` and
  `CloudSidebar`, `CallPagePlace` in `CallPage`), `CallProvider` puts the dock there with a
  portal – it knows no route, it only goes to one (`enlarge`, its `navigate`). The ringing card stands in the same place, else bottom right, 72 px
  up. The own window is Document Picture-in-Picture (`useCallWindow`): the browser opens it only
  right after a click or a key; where there is none (Safari, Firefox, the Claude pane) or it is
  refused, a card floats over the page, pulled anywhere (`FloatingCall`). Opened by itself it goes
  once the call has a place again; closing it never hangs up. The voices (`CallAudio`) are drawn
  by the provider, apart from the dock: moving it must not cut the sound.
- Testing calls alone: `bun run dev:callers` – Lena Wolf, Max Kern and Max Muster (other names as
  arguments) answer every call in a headless browser, camera on, microphone off, and hang up once
  only they are left. They act by the header `x-dev-person: <user id>`, which `resolveViewer` takes
  only with the dev login, from this machine, never in production or the desktop app. An area's
  call rings nobody: add them with „Hinzufügen“. Their pages take no hot updates (one broke them,
  they stopped answering): start it anew after changing the call's code.
- Dev only: the API starts anew at every change, and Vite's proxy left the page's live streams open
  but dead – no call rang until a reload. `vite.config.ts` cuts them (`proxyRes` closed early).
- Into another app's window (the user's call 2026-11-25: switching apps in the installed
  web app left the call behind; the switcher that opened it is gone since 2026-12-23, the taking
  over stays): the opener sets `opener = null` (an opener makes `CallProvider` skip the
  window, meant for popups) and names it `slider-call:<id>` (`lib/call-handover.ts`)
  while this window is in a call. The new window's `CallProvider` reads the name once and, as soon
  as its stream knows the call, `takeOver` joins it through its conversation. The server hands over: `leaveOthers` keeps one's tabs in the call being joined and
  `enter` takes them out once the new tab is in – without `leave`, so a call with one person goes on instead of ending empty. The old
  window says „Der Anruf läuft jetzt in einem anderen Fenster.“ No click there started the sound:
  the first pointer/key wakes paused `audio[data-call-audio]` (sound in the new
  window not checked by ear yet). Checked with a scratch e2e (`navigator.standalone` faked, fake
  media, app switcher; 2026-11, while presentations still existed): dock in the other app's window,
  Cloud's stepped out. The desktop app (`desktop/tabs.mjs`): the call follows into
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
- The AI's side panel stands beside the page in Cloud and in Sender (`mr-[400px]` while
  `[data-cloud-panel]` is there and no `[data-page-aside]`, in `CloudLayout` and `SenderLayout`) –
  over the page, `useAsideRoom` measured a page that never got narrow and the agent's chat kept its
  call card under the panel.
- The AI's side panel and the agent page's call card (`CallBoxes`, „Anrufen“ in the panel's head)
  are gone (panel 2026-12-15, the rest 2026-12-18): no panel place
  for a call; where it shows: „Where a call shows“ above.
- Media, two transports behind one `Transport` (`lib/mesh.ts`; `CallClient` picks by
  `CallJoined.sfu`, the UI is the same): **LiveKit** (`lib/sfu.ts`, the user's decision
  2026-11-22) when the server has one (`LIVEKIT_URL`, `config.calls.sfu`), up to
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
  green.
- LiveKit on the server (`services/call-sfu.ts`): `CallHub` hands a ticket with `CallJoined`
  (AccessToken, 10 min – LiveKit refreshes it while connected – room-only grant, publish
  mic/camera/screen, no data, no metadata) only where `join` let the tab in: same checks, same
  cap; a ticket that fails takes the tab out again. Per call (`Call.viaSfu`): a call that starts
  asks `sfu.ready()` (ListRooms, 2 s, an answer believed 30 s) – LiveKit away (profile off,
  container down) and the whole call goes mesh with its cap of 8. `leave` → `removeParticipant`, the end → `deleteRoom` (404s ignored, 5 s timeout). Webhook
  `POST /api/calls/livekit` (public, signed with the key pair, `WebhookReceiver`): a
  `participant_joined` the hub does not know is sent out (leaked ticket), `participant_left` →
  after 5 s, if LiveKit says it is still not there, the hub lets it leave (backup to the 12 s
  ping). Key pair: `LIVEKIT_API_KEY`/`_SECRET` (both, secret ≥ 32; required in
  production), else dev's `devkey`/`secret` with a warning. API address: `LIVEKIT_API_URL`, else LIVEKIT_URL's
  http(s). CSP: `sfuOrigins` puts its wss + https origin into the
  page's `connect-src`.
- Many people (`CallDock`): small view with more than 4 tiles = the speaker (`useSpokeAt`, last
  spoke wins) + a chip „{n} im Anruf“ that enlarges; large = a grid up to 4 × 4,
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
- LiveKit going down in a call (measured 2026-12-26, server 1.13.11, `livekit-client` 2.23.0, four
  tabs with camera): killed and up again at once, all pictures were back within 7 s (4 times);
  after 10 s away within 18 s (twice); nobody left the call. The platform saw cameras stay dark
  after a restart with client 2.26.3 – measure again before raising the client. Media out of reach
  (`iceTransportPolicy: 'relay'` in the page, no TURN): „…ließ sich nicht aufbauen.“ after ~17 s.
- Networks (mesh only; LiveKit brings its own TURN): `CALL_ICE_SERVERS` (JSON list of `RTCIceServer`, `stun:`/`turn:` URLs, checked at
  start). Default none: calls work on the same network and localhost only; across NATs a TURN
  server (coturn) is needed. The stream's `hello` (every open page) carries only the `stun:`
  entries; TURN credentials come only with `CallJoined`. With `CALL_TURN_SECRET` (coturn
  `use-auth-secret` / `static-auth-secret`) each joiner gets their own: username
  `<expiry s>:<userId>` (12 h), credential base64 HMAC-SHA1 – the list's static ones are only
  the fallback without it.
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
  hex of the cookie's `slider_session`) into `<DATA_DIR>/db`. A call becomes an entry once two were in it. A `page.goto` reloads and so hangs up – move around by clicks while in a call.
- Looking at it through LiveKit: `brew install livekit livekit-cli`, `livekit-server --dev`
  (ws://localhost:7880, devkey/secret) and the scratch API with `LIVEKIT_URL=ws://localhost:7880`
  (the webhook needs a config file with `webhook: {api_key: devkey, urls: [http://localhost:<api
port>/api/calls/livekit]}` and `--config`). Rooms: `lk room list` / `lk room participants list
<call id>` (`--url ws://localhost:7880 --api-key devkey --api-secret secret`). Many people
  without many Chromes: join each extra person through the API (open its `live` stream, `POST
/chat/channels/:id/call` – more users signed in through a fake OIDC provider as in „Accounts run by
  the platform“; the dev login is one person), then `lk room join --identity <its peerId> --publish-demo <call
id>` publishes a moving picture as that tab. Measured 2026-11-22: 2 Chromium + 10 `lk`
  publishers, all 12 videos played in the large grid for 30 s+, a foreign identity was sent out by
  the webhook, hanging up closed the room. Without `LIVEKIT_URL` the same check runs the mesh.
- Adding to a conversation's call: „Hinzufügen“ (`personAdd`) in the dock (`AddToCall`): the
  workspace's members not in the call (ringing ones greyed). A member →
  `POST /calls/:id/invite`: rung 45 s as a guest of the call (`Call.guests`) – in its audience and
  `people` though they do not see the conversation (`freshen` keeps them), they join through the
  conversation's call route like the others. Only direct and group calls end „unanswered“ /
  „declined“; a meeting whose guest does not answer goes on. Every call asks anew who is let in
  (`audienceFrom`), and a guest's
  join checks it once more (`guestStill`).
- No call goes on with nobody in it: a tab that dropped its call without hanging up (an error, a
  sign-in change, a page part reloaded) but still is a peer at the hub sees itself in the next
  `hello` / `call` and hangs up there (`leaveIfLeftBehind`, not while joining); `signedIn` hangs up (`goingAway`) instead of only tearing down – a stream reopened
  with the same `peerId` cancels the hub's 12 s leave, which kept a lone „Beitreten“ with one's
  own face. A stream event that throws is caught (the stream goes on); what breaks in the dock or
  ringing card is caught by `CallGuard`: hung up, toast „Der Anruf wurde wegen eines Fehlers
  beendet.“, the app goes on.
- Who sees a conversation's call is asked anew (`freshen`) when older than 5 s at the next event
  and before every stream's `hello`: one taken out is sent `ended` and `leave`s with every tab.
  At once too when someone may have been taken out – `leaveGroup`, `setAreaMembers` (someone
  gone), `updateArea` (visibility), `removeMember` call `audienceShrank(workspaceId)`
  (`call-audience.ts`, weak registry of the hubs) → `CallHub.freshenIn` – a quiet P2P call
  keeps nobody who left.
- Calls that are over are kept (`call_records`, `services/call-records.ts`, migration 0143) once
  two were in them: when, how long, who. `CallHub` hands it over in `end()` (`keep`, wired in
  `app.ts`). It is ONE `chat_messages` row (`call_id`, migration 0144, `keepCallInConversation`),
  authored by who started it, not editable or deletable, opening `…/kanal/:id/anruf/:callId`.
  Unread: no news to who was in it (`call_records.person_ids`, `unreadOf`, `chat-news.ts`); others
  count it once like a message. Export `anrufe.json`.
- No agents, transcript, notes or voices in calls since 2026-12-25 (the user starts the AI anew;
  the code is in git history before that day). Older records keep what was said, ordered and noted
  then and show it read-only (`CallRecord`, `GET /calls/:id/record`); one of a call with an agent
  alone has `agent_id` instead of `channel_id` and is seen by who sees the agent. New ones have no
  lines and `notes_state` „none“.

## Companion – „Begleiter“ (gone)

- The phone beside the computer went on 2026-12-16 (the user's call: „die Companion App raus“), its
  API (`services/companion.ts`, `/calls/companion`, SSE `companion` on `/calls/live`) after it.
- Kept on the account, the same on each device: hidden calendars, the side bar's places and
  profiles, installations, mail sender labels
  (`user_kept`, `GET/PUT /me/kept/:key`, keys in `packages/shared/src/kept.ts`, web `useKept`;
  the browser's copy is per account; in the export as `gemerkt.json`). `set` takes a change, not a value: sent, it is
  applied to what the server keeps right then (GET, then PUT) – the other device's change made
  meanwhile is not overwritten. Check: api `account-data.test.ts`.

## „Installationen“ – switching between Eigen Offices (2026-12-15, the user's call)

- The workspace's tab in „Einstellungen“ (`useWorkspaceTab`, from the logo in the side bar's foot) shows
  the workspace one is in and lists the other installations one goes to (`InstallationRows`,
  `useInstallations`) – one installation, one workspace, so another workspace is another
  installation (the user, 2026-12-15; no „Neuer Workspace“: a new one is a new installation).
  Kept per account on each installation (`/me/kept/installations`, origins only – https, or http
  on this machine; `installationOrigin` in `@slider/shared` › `kept.ts`; a host without a dot is
  refused but on this machine). „Workspace beitreten …“ takes an address or a link to one of its
  pages, typed in place: kept first – `useKept`'s setter settles once the server has it,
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
  `beforeunload` guard (a synthetic event asks them all: uploads and the like) and no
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
  look no longer reach it. Still in this repo: the API route the site calls (`/api/contact`).

## Desktop app (`desktop/`)

- Electron shell around the self-hosted setup: `main.mjs` has the staged Bun API
  (`apps/api/dist/supervisor.js`, bundled from `apps/api/src/supervisor.ts`) started with `NODE_ENV=production OFFICE_DESKTOP=true` – as a
  service of its own, see „One service per computer“ – and loads the web app it serves. Not a bun workspace: own `package.json`/`bun.lock`. From the root `bun run desktop` installs,
  stages and starts it (`bun run open` in `desktop/` starts the last stage without building).
  Started from the repo it runs a clone of Electron.app named `node_modules/.eigen-office-dev/Eigen Office.app`
  (`scripts/dev-name.mjs`): the Dock takes the bundle folder's name, the Info.plist alone is not enough.
- `OFFICE_DESKTOP`: dev login allowed in production, `HOST` defaults to and must stay loopback,
  the owner is instance admin. The AI comes through the platform (the user, 2026-12-19): signed in
  and online the tabs show the server's pages (live mode below), whose AI is the platform's; this
  computer's copies (offline) have no AI – no keys there, no page sets any (integrations gone). The Electron env is clean (no shell variables, no `.env`) – Bun loads `.env` from its
  cwd, so testing the API from the repo root picks up the dev logins and turns dev login off.
- Sign-in to a Slider server (BER-201, like Figma): „Anmelden“ → local `POST /desktop/cloud/start`
  (PKCE) → system browser on `<server>/desktop-anmelden` → `POST /auth/desktop/code` (signed,
  5 min, taken once) → `eigen-office://auth?code&state` → Electron `open-url` → local
  `/desktop/cloud/finish` trades it at `<server>/api/auth/desktop/token` for a session token, kept
  sealed in `<dataDir>/cloud.json`. Server like Bitwarden: „Anmelden“ goes to the one signed in to
  last (kept in `cloud.json` after signing out, too), else `OFFICE_CLOUD_URL` (default
  `HOSTED_URL`); „Server ändern“ in the account's panel sends `{ server }` – origin only, https unless
  loopback, `/api/health` must answer `ok` – and it counts once the sign-in finished. Another
  server starts the links (`cloud-sync.json`) afresh. Dev: `OFFICE_CLOUD_URL=http://localhost:5173
bun run desktop`, or type `http://localhost:5173` there. `eigen-office://`
  from `electron .` registers the dev Electron; the real test is the packaged app.
- Signed in, the account's workspaces live here as copies (`services/cloud-sync.ts`, a pass every
  15 s, after sign-in, on „Jetzt synchronisieren“ = `POST /desktop/cloud/sync`): workspaces
  new/deleted/renamed on one side follow on the other (this machine's „Mein Workspace“ merges into
  the account's first writable one). Links in `<dataDir>/cloud-sync.json`; a missing one while
  signed in is made on the next pass. Electron still sets the server cookie
  (`/desktop/cloud/session`) so server pages opened in the app are signed in.
- Local server guard (`http/desktop-guard.ts`): the Host must be loopback (a page rebound to
  127.0.0.1 got the signed-in owner without a login before) and a request needs the page cookie
  `slider_desktop` (HMAC of the secret, set by Electron on its session after the API answers) or
  the `x-slider-desktop-secret` header; only `/api/health` is open. Plain curl gets 403. Tests:
  `test/helpers.ts` adds the cookie when the config is desktop.
- Live mode (`live.mjs`, `main.mjs` `followConnection`): signed in and the server answering
  `/api/health`, the tabs show the server's pages, live; two misses (checked every 10 s and on
  focus) move them to this computer's copies via the id maps of `/desktop/cloud/session`
  (`workspaces` local→cloud, swapped in `/w/:id`); back online a
  sync pass goes first, then the tabs move back. The offline switch is not e2e-tested (no safe way to take the dev server down).
- Bridge `window.sliderDesktop` (`page-preload.cjs`) is answered for this computer's and the
  server's pages. The web app asks for the bridge (`lib/desktop-bridge.ts`), never for the
  platform.
- One service per computer (`desktop/service.mjs`, the user's plan of 2026-11-18 for the
  apps side by side): the API is no child of the app any more – started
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
  - A pid from the state is only ever signalled when it runs `supervisor.js`/`.ts` (`ps`; Linux:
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
- Fixed port per install (`port` in that folder, from 47821): the page origin, and with it the
  IndexedDB and service worker hang on it. `OFFICE_SECRET`/`OFFICE_DATA_KEY` are generated
  once and kept in `userData/keys.bin`, encrypted by the keychain (`safeStorage`, async API).
- `bun run app` = `scripts/stage.mjs` + electron-builder. The stage holds only what the service
  loads (2026-12-18: app 664 → 380 MB, DMG 168 MB; Electron ~243 MB and bun 60 MB are the
  floor): the API bundled by `bun build` into `apps/api/dist/{supervisor,server,pdf-worker}.js`
  (`service.mjs` starts `supervisor.js` when the app root has it, else the sources – the check);
  the migrations' `.sql` + `meta/_journal.json` (drizzle reads no snapshot); the web build; in `node_modules` only the packages a bundle cannot hold – PGlite (wasm and data
  beside its code), `@napi-rs/canvas` with the build machine's binary, pdf.js (legacy build,
  fonts, cmaps) – copied out of the repo's install with their dependencies, without maps, types,
  docs. A new package that loads files beside its code or is native goes into `EXTERNAL` there.
  Paths from `import.meta.url` point at the bundle's file once bundled: `supervisor.ts`,
  `db/client.ts` and `import/pdf-jobs.ts` pick theirs by the extension (`.js` = bundled). Check:
  start the packed `Resources/app` through `useService` with a scratch folder and ask
  `/api/health`. electron-builder drops symlinks and `node_modules` from extraResources, so the
  stage has none and is copied in by `scripts/after-pack.cjs`. `electronLanguages` keeps
  Electron's de/en only. Output
  `desktop/dist/mac-arm64/Eigen Office.app`, unsigned, arm64 (`bun run app`/`dmg` pass
  `-c.mac.identity=null`; the config itself is set up for signing).
- Release (release.yml job `desktop`, after a release's Publish run passed, beside the deploy;
  again by hand with its tag): `macos-14` builds the Mac (Apple Silicon only – no Intel build),
  `ubuntu-24.04` / `ubuntu-24.04-arm` Linux x64 / arm64 – never cross-build, `@napi-rs/canvas`
  and the staged bun are per platform. Artifact names are stable, so
  `releases/latest/download/<name>` works: `Eigen-Office-arm64.dmg`/`.zip`, `Eigen-Office-x86_64.AppImage`,
  `Eigen-Office-arm64.AppImage`, `Eigen-Office-amd64.deb`, `Eigen-Office-arm64.deb` (electron-builder turns
  `${arch}` into x86_64 for AppImage, amd64 for deb). Each build brings its own feed
  (`latest-mac.yml`, `latest-linux.yml`, `latest-linux-arm64.yml`), no merging. The version
  comes from the tag (`-c.extraMetadata.version`). Linux is unsigned and always uploaded; the deb
  maintainer is `author` in package.json. The Mac is signed only when the secrets `CSC_LINK`,
  `CSC_KEY_PASSWORD`, `APPLE_API_KEY` (.p8 contents), `APPLE_API_KEY_ID`, `APPLE_API_ISSUER` are
  set there: hardened runtime with `entitlements.mac.plist` (JIT for V8 and bun, library
  validation off for native addons), notarized, checked with codesign/spctl/stapler, uploaded.
  Without them the app is signed ad hoc (`codesign --sign -`, after a `--dir` build, the DMG then
  from `--prepackaged`) and only `Eigen-Office-arm64.dmg` goes on the release – no feed, no zip: macOS
  asks before the first start and installs no unsigned update. (`-c.mac.identity=-` does not do
  this: on a machine with any certificate electron-builder signs with that one.) A deb builds on
  the Mac too (`npx electron-builder --linux deb --x64`, binaries inside are the Mac's – only for
  checking the package); AppImage only on Linux.
- On hold (the user, 2026-12-25): the native apps wait until there is a GmbH. Till then leave `mobile/` alone and
  propose nothing for it; everything has to work on the web, also as the installed web app on a phone.
- Planned (the user, 2026-11-27): releases are also to build an iPhone/iPad and an Android app –
  native shells around the web app, `mobile/ios` (SwiftUI) and `mobile/android` (Kotlin), not yet
  in any release workflow (no Capacitor/React Native/Expo project). The Mac stays Apple
  Silicon only, for every app (Desktop, Cloud): no Intel build is to come back.
- The release chain: a published GitHub release → publish.yml („Publish“: `cell.yaml` names the
  version; the full ci.yml on its tag, unless it was green on that commit before) → on success, by `workflow_run`: release.yml (image and desktop apps). No server of ours
  runs it any more (2026-12-18, the user's call: deploy.yml and `deploy/` deleted); eigen-platform
  pulls the image by `cell.yaml`. release.yml runs on main's workflow files with `TAG` from
  `workflow_run.head_branch` (GITHUB_REF_NAME is main there); the release event itself reads the
  tag's. Container image: release.yml builds each platform on its own runner (ubuntu-24.04,
  ubuntu-24.04-arm – the tag's smoke caches are out of main's reach), pushes by digest and tags
  `ghcr.io/eigen-hq/eigen-office:<version>`, `:<major.minor>`, `:latest`. GHCR makes the package
  private on its first push – set it public once by hand.
- Known holes in the image (the cell scans it nightly, `getVulnerabilities` for `office`; 2026-12-25):
  nearly all sit in the Debian packages the Bun base image was built with – the Dockerfile's runtime
  stage runs `apt-get full-upgrade` for them. A fix reaches the cell only with a release. `domutils`
  is an override in `package.json` (4.1 fixes six holes): mailparser → html-to-text → htmlparser2 10
  asks for 3.x and uses only `getFeed` of it; the override can go once html-to-text takes
  htmlparser2 12.
- Linux: system window frame with the menu bar hidden (Alt shows it, „Datei“ in place of the app
  menu). `eigen-office://` links arrive as an argument (first start or `second-instance`), not
  `open-url`; the .desktop file registers `x-scheme-handler/slider`. electron-updater updates
  both: the AppImage in place, the deb through `dpkg` behind `pkexec` (asks for the admin
  password; it knows the kind from `resources/package-type`, which electron-builder writes).
- Updates: `updates.mjs` (electron-updater, feed set in code because `--dir` builds have no
  `app-update.yml`), packaged app only, at start and every 6 h, asks „Neu starten“ once loaded,
  Hilfe → Nach Updates suchen; log in `userData/logs/updates.log`. macOS installs only signed
  updates – unsigned builds just log the refusal.
- Window = a `BaseWindow` (`titleBarStyle: hiddenInset`, traffic lights at 16/13, tabs from 88 px)
  with the tab bar as a 40 px `WebContentsView` (`tabbar/`) + one view per tab (`tabs.mjs`). Never
  a BrowserWindow with the bar as its own page: that page spans the window and on macOS it (with
  its drag region) took every real click meant for the views over it – Playwright's CDP clicks
  still worked, so only a real mouse shows it. Open tabs are kept
  in `userData/tabs.json` (saved only after start and not while the window closes – views report
  `""` then). ⌘W / ⌘1–9 / ⌃Tab are menu items; the bar follows the app's theme by reading
  `data-theme` once a second.
- A tab's HTML full screen (`enter-html-full-screen`) gives its view the whole window and hides
  the bar – a `WebContentsView` keeps its bounds otherwise.
- Theme: Slider opens in the app's last choice (`userData/theme.json`, read off `slider.theme`),
  else the system's (`nativeTheme`); splash and tab bar get it as `?theme=`.
- e2e of the shell: Playwright `_electron.launch` with `OFFICE_USER_DATA=<folder>` keeps tests out
  of the real `~/Library/Application Support/Eigen Office`. Its key presses go
  through CDP, not the macOS menu – check ⌘C/⌘V/⌘Z by hand.
- Desktop app's sign-in (Cloud): the session/server code is one shared
  `desktop/session.mjs` (`readSession`, `keepSession`, `keepServer`, `lastServer`, `serverOf`,
  cookie helpers), listed in each app's `files` (Cloud's `builder.json`, Eigen Office's
  `package.json`) like `tabs.mjs` – a new
  shared module must be added there or the packaged app misses it. Paths are read on call, after
  the app has set `userData`.
- Start screen of the apps without a local server (Cloud `start.html`,
  the iPad's `StartView`, Android's `startView`) – one look, the web login's (2026-11-28): dot
  grid, mark + name, one line, „Anmelden“ (44 px, radius 12, glow) at the server shown small under
  it (host only when https) – the one signed in to last (desktop: `server.txt` in userData, kept
  after signing out; iPad: UserDefaults `server`; Android: prefs `server`), else the default
  (desktop `<APP>_SERVER` env, iPad build setting `OFFICE_SERVER` → Info.plist `OfficeServer`,
  Android `-PofficeServer=` / `OFFICE_SERVER` → `BuildConfig.SERVER`). „Server ändern“ opens the
  field („Adresse des Eigen-Office-Servers“, prefilled), „Abbrechen“ (Esc, Android back) closes it
  and drops what was typed; an error keeps it open. The `start.html`/`start.js` are copies –
  change all (`diff` them: only title, mark size, name, line, bridge name differ). Look at it
  without Electron: Playwright on the `file://` page with `window.cloud` (etc.) stubbed by
  `addInitScript` (`onState`, `ready`, `signIn`). Slider itself has no such screen: the account panel's
  „Server ändern“.

## Tablet app (`mobile/ios`)

- The iPad app „Eigen Office“ (`eigen.office`): a SwiftUI shell around one `WKWebView` on the
  server's own pages, as the thin desktop app (Cloud) – no bundled web app, no offline.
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
- Icon: Cloud's former Icon Composer document (`brand/logo/icon/Cloud.icon`, kept for this app
  only – the web app wears Eigen's since 2026-12-17), taken from there by `project.yml` – no copy;
  Xcode writes the PNGs older iPadOS needs.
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
