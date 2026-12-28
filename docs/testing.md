# Tests

**At most 1000 tests in the whole repo** – every Vitest case incl. each parameterized row, plus
every Playwright case. Add assertions to an existing test; merge rather than drop security
coverage. Test at the lowest layer that sees the real failure; keep regression tests for lost
edits, access boundaries, corrupted documents and concurrency.

## Commands

```sh
bun run test               # all Vitest projects (CI: API split in 5 via scripts/api-test-group.ts)
bun run e2e                # Playwright, dev server
bun run e2e:bundle         # Playwright, production bundle (+ service worker), „without a connection“ on an instance of its own
bunx vitest list --no-staticParse --json                     # inventory incl. each variant
bunx playwright test -c e2e/playwright.config.ts --list
TEST_DATABASE_URL=… bun run test --project api apps/api/test/postgres.test.ts  # disposable Postgres
```

- Several agents at once: only one heavy command at a time (tsc, eslint, vitest, playwright) – the
  machine stalls otherwise and API tests time out at 20 s (`PGlite is closed` follows a timeout).
- A 502 „socket hang up“ in Vite's log on any `/api` call during a run: the API under Bun dropped
  a connection while connections churned – Vite's proxy must keep its agent alive
  (`vite.config.ts` `apiProxy`; docs/agent-notes.md, Bun). Not a test to retry or filter.
- The e2e's Vite serves the files as the run started (`OFFICE_E2E_NO_WATCH`: no watching, no
  hot update): an edit to the checkout by another agent mid-run hot-updated the open pages.
  A scratch config needs the same env on its `webServer`.

- While `bun run dev` runs, `bun run e2e` does not start (Vite's command lock: one dev server per
  project). `bun run e2e:bundle` needs no second Vite.

## Scratch e2e

- Copy `e2e/playwright.config.ts` with own ports and data dir and a longer timeout; run a
  scratch spec; delete both after.
- Screenshots: `E2E_SHOTS=1 E2E_SHOTS_DIR=<dir>`. Headless Playwright hides scroll bars
  (`--hide-scrollbars`): to see/measure one that takes room, a scratch config with
  `launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] }`.
- React Aria's switch, checkbox and radio inputs are invisible: click their label (or
  `[data-slot=switch]`), assert with `toBeChecked()`.
