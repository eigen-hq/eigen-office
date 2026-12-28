# Tests

**At most 1000 tests in the whole repo** – every Vitest case incl. each parameterized row, plus
every Playwright case. Add assertions to an existing test; merge rather than drop security
coverage. Test at the lowest layer that sees the real failure; keep regression tests for lost
edits, access boundaries, corrupted documents and concurrency.

## Commands

```sh
bun run test               # all Vitest projects (CI: API split in 5 via scripts/api-test-group.ts)
bun run e2e                # Playwright, dev server
bun run e2e:bundle         # Playwright, production bundle (+ service worker, „without a connection“), two files at a time
bun run e2e:slow           # e2e:bundle with slowed pages and late answers: before a push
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

- Every e2e test, and every second try in CI, starts on an empty instance of its own (`e2e/office.ts`,
  the `office` fixture): a spec makes what it needs itself.
- Red on GitHub, green here: a test that goes on before the page is ready. `bun run e2e:slow`
  (`e2e/slow.ts`: every page's CPU 6× slower, every answer 0.2 s later) shows some of these, no
  proof that GitHub stays green: of four fixes undone for a trial (2026-12-28) it showed one, in
  about every third run. It did find four other hasty spots and two losses in the app itself –
  letters typed while a Startseite is made, a planned message edited at once. So first look whether
  the app loses something; then let the test wait for what a person would see, never a fixed time.
  Hung on a click for minutes: was the Mac asleep (`pmset -g log`)?

## Release

```sh
bun run release --check    # before the push: cell.yaml's version is new, then e2e:slow
git push origin main       # only when the user asks for it
bun run release notes.md   # green CI on that commit (starts it), publishes, waits for the image
```

`--dry-run` starts and publishes nothing. publish.yml does not repeat a CI that was green on the very
commit; without one it runs first. In CI each spec file has a runner of its own (`--shard`).

## Scratch e2e

- A scratch spec: `e2e/specs/zz-*.spec.ts`, run by its name; delete it after. Beside another run it
  needs own ports (`e2e/office.ts`).
- Screenshots: `E2E_SHOTS=1 E2E_SHOTS_DIR=<dir>`. Headless Playwright hides scroll bars
  (`--hide-scrollbars`): to see/measure one that takes room, a scratch config with
  `launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] }`.
- React Aria's switch, checkbox and radio inputs are invisible: click their label (or
  `[data-slot=switch]`), assert with `toBeChecked()`.
