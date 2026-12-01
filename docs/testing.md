# Tests

**At most 1000 tests in the whole repo** – every Vitest case incl. each parameterized row, plus
every Playwright case. Add assertions to an existing test; merge rather than drop security
coverage. Test at the lowest layer that sees the real failure; keep regression tests for lost
edits, access boundaries, corrupted documents and concurrency.

## Commands

```sh
bun run test               # all Vitest projects (CI: API split in 3 via scripts/api-test-group.ts)
bun run e2e                # Playwright, dev server – the editor too (flicker)
bun run e2e:bundle         # Playwright, production bundle (+ service worker: decks reopened offline)
bunx vitest list --no-staticParse --json                     # inventory incl. each variant
bunx playwright test -c e2e/playwright.config.ts --list
TEST_DATABASE_URL=… bun run test --project api apps/api/test/postgres.test.ts  # disposable Postgres
```

- Edit ⇄ review parity: `cd apps/web && bun --tsconfig-override=tsconfig.app.json
scripts/live-parity.ts --sample [--compose]` (needs a local LibreOffice as the reference, outside
  the suite; plain `bun apps/web/scripts/...` fails on the `@/` alias).
- The e2e runs the app as it ships: the server Chrome draws every slide, what neither it nor the
  browser can draw is a striped stand-in (`services/browser-slides.ts`), so the editor opens on
  every deck – a new blank one, an upload, a template. `18-flicker.spec.ts` probes every
  screencast frame of each edit (nothing jumps back, blinks or goes blank) plus „two editors see
  each other at once“ (the second signs in by the mail link the API logs to `e2e/.data/api.log`);
  `19-editor-offline` (bundle) reopens a deck offline. Run them after touching
  `editing/compose/`, `SwapImage`, `shown-pictures`, preview layers, `useSlidePicturesReady`,
  `browser-slides.ts`. A slide deleted while its layers were asked for answers 404 (allowed). An
  edit that would make a new stand-in (blur, glow, a see-through gradient the browser does not
  draw) is refused (`refuseNewStandIns`) – the specs use a shadow; a picture fill with a part
  chosen is the file's picture, cut to its outline (step 21).
- A 502 „socket hang up“ in Vite's log on any `/api` call during a run: the API under Bun dropped
  a connection while connections churned – Vite's proxy must keep its agent alive
  (`vite.config.ts` `apiProxy`; docs/agent-notes.md, Bun). Not a test to retry or filter.
- The e2e's Vite serves the files as the run started (`OFFICE_E2E_NO_WATCH`: no watching, no
  hot update): an edit to the checkout by another agent mid-run hot-updated the open pages,
  remounted the editor and lost a drag (`[vite] hot updated` in the trace's console). A scratch
  config needs the same env on its `webServer`.

## Scratch e2e

- Copy `e2e/playwright.config.ts` with own ports and data dir and a longer timeout; run a
  scratch spec; delete both after.
- `POST /api/decks/blank` gives an editable ODP (new element ids match `^sl[a-z0-9-]{4,60}$`);
  enter edit mode via `getByRole('radio', { name: 'Bearbeiten' })`.
- Screenshots: `E2E_SHOTS=1 E2E_SHOTS_DIR=<dir>`. Headless Playwright hides scroll bars
  (`--hide-scrollbars`): to see/measure one that takes room, a scratch config with
  `launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] }`.
- Measure editor speed with `waitForFunction(..., { polling: 'raf' })`, not `locator.waitFor`
  (polls every 500 ms).
