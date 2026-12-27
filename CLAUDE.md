# Eigen Office – rules for coding agents

Claude Code reads `CLAUDE.md`, Codex `AGENTS.md` (symlink). Before touching an area listed in
[`docs/do-not-break.md`](docs/do-not-break.md), run its check and report it. Gotchas (AI, voice,
local services): [`docs/agent-notes.md`](docs/agent-notes.md). Repo facts go there, not into private agent
memory.

main holds one product, **Workspace** – in the code „Cloud“ (files, messages, mail, calendar, to-dos,
agents, and what they need: auth, account, workspaces, calls, attachments). The former apps (Präsentationen/Slider, Writer, Diagramme, Reader, onboarding) live on the
branch `new-product` – never edit, rebase or delete it, and don't bring their code back to main.

## Git and the shared checkout

- Work on `main` in the main checkout – no worktrees, no new branches (`new-product` above is a saved
  state, not a place to work). Other agents (Claude, Codex)
  write the same checkout at once: touch only your own files.
- Never `git stash`, `git checkout -- <file>`, `git reset` – wipes others' work. To compare with
  HEAD read the diff or copy a test to `test/zz-*.test.ts` (delete after). Failures in files you
  didn't touch are someone's work in progress: report, don't fix.
- Commit small, one change per commit, only your files (no `git add -A`). No PR. No
  `Co-Authored-By:` / „Generated with …“ lines.
- Done with a change: it stays on the local `main` (the dev server shows it, the user tests it on
  localhost). No push unless the user asks for it; then never force.
- Dev server: never a second `bun run dev` while one runs (`lsof -iTCP:8787`) – PGlite allows one
  process; two broke the WAL.
- Migrations: never edit `schema.ts` temporarily while the dev API (`bun --watch`) runs – it
  restarts and migrates, drizzle applies each file once by timestamp, a half-written one sticks.
  Generate with the API stopped or write SQL + snapshot by hand.

## Checks

- Typecheck web: `cd apps/web && npx tsc --noEmit -p tsconfig.app.json` – `tsc -p .` there checks
  **zero** files. api/shared: `-p tsconfig.json`. Whole repo: `bun run typecheck`. Filter others'
  errors to your files.
- Tests: `bun run test`, `bun run e2e` ([`docs/testing.md`](docs/testing.md)). **≤ 1000 tests in the
  whole repo** (each `it.each` row and Playwright case counts): add assertions to existing `it`s.
- Several agents at once: only ONE heavy command at a time (tsc, eslint, vitest, playwright, build) –
  the user's machine stalls otherwise. Test little: one typecheck, the one spec that covers the change.
- Visual work is not done until you have looked at it (one screenshot).
- Only style or text changed (class, font, colour, wording – no logic, no types): the screenshot is
  the whole check – no typecheck, no tests, no do-not-break check.
- Browser hangs (a page or screenshot not there after ~30 s): stop, say so, don't wait or retry.

## Never build what a library already has

- UI comes from shadcn (on React Aria), used directly: shadcn's files live in `apps/web/src/components/ui/` and
  are imported as `@/components/ui/<name>` – no wrapper or facade around them. Never a hand-made button, field,
  list, menu, dialog, popover, picker or any other component that shadcn or React Aria has. Missing: add it with
  `npx shadcn add`; if shadcn has none, write a shadcn-style file in `components/ui/` straight on the React Aria
  component. Restyling an own component with shadcn classes does not count.
- shadcn as it ships, nothing of ours on top (the user, 2026-12-19: „komplett clean“): its default theme,
  its variants and sizes, its radius, text sizes, shadows and motion. No own tokens, variants, sizes, effects,
  numbers (`h-*`/`p-*`/`gap-*`/`rounded-*`/`text-*`, `[..px]`, `!`, negative margins) on its parts, no
  dated look of our own. Something sits off: remove the override or use the shadcn part made for that place,
  never a correction. Only placement stays (`w-full`, `min-w-0`, `ml-auto`, an overlay's position). Rows:
  `h-8` as shadcn's side bar row (`lib/page-row.ts`), on a 36px row grid: a column's head (tabs, buttons)
  is one row, its rows follow 4px apart (`gap-1`), every row level with a side bar row – never more room
  between a head and its first row than between rows.
- Composed app pieces (ConfirmDialog, SegmentedControl, ActionMenu …) live in `apps/web/src/components/`, built
  from `components/ui/*` as they ship; behaviour in `@/hooks`, helpers in `@/lib`.
- Same for everything else (behaviour, parsing, dates, drag & drop, state, server parts): first look for the
  established library or the platform's own way; build it yourself only if none fits, and say so to the user
  before you start.

## Never rebuild what the platform has

Office runs only as an app of an eigen-platform cell (the user, 2026-12-26): what the cell offers is used through
its interface, never built again here.

- Before building or changing anything that needs a running service, a key, accounts, rights, mail, files, search,
  models, calls, scanning, other apps' data or an admin's setting: look at what the platform has **today** –
  `docs/app-manifest.md` and `api/openapi.yaml` in eigen-hq/eigen-platform (a shallow clone in the scratch folder,
  read only). Our notes and the comments in `cell.yaml` may be older than it.
- It has it: declare it in `cell.yaml` (`needs.*`, `access.*`), read its values in `config.ts`, and take out what
  Office did itself – no second way beside it. Only `bun run dev` may stand in for a missing cell.
- It lacks it: say so to the user before building. The feature stays off in a cell or becomes an issue there (only
  when the user asks for one) – no service, key field or settings page of our own instead.
- What it means in detail and what is wired: `docs/agent-notes.md`, „eigen-platform“.

## Product rules

- One behaviour everywhere: before building a menu/dialog/shortcut/route, copy how Cloud's files
  do it (`features/cloud/hooks/useCloud.tsx`) – label, icon, confirm, toast, keys. Fix
  siblings in the same go. No handling special to one place (its own select or edit mode, a
  question asked only there) – new features are fine.
- Wording: destroying own things = „Löschen“ („X löschen?“); „Entfernen“ only when a link
  goes and the thing stays. Vendor names only where the vendor is meant. Never „·“ between words in our UI – „ | “ („vor 2 Min |
  Anna“) or a sentence.
- As little as possible opens over the page: a field in the page is typed into where it stands
  (the header's search), hits and forms open in the page. A dialog only for a question
  that must be answered (delete, share, place).
- No toasts for what went well, useful or not (the user, 2026-12-25): no „gelöscht“, „gesendet“,
  „kopiert“, no „Rückgängig“ in one. A toast only says what did not work and why (`showToast(…,
  'danger')`, the type allows no other). What cannot be brought back in the app asks first.
- Focus in popovers, dialogs, menus and lists comes from React Aria (through shadcn's files); rows of choices
  have one always picked with its panel shown.
- Rows of choices come in two kinds (the user, 2026-12-22), each one look everywhere:
  what switches the view (views, filters, folders, sections, grid/list) is `SegmentedControl` – shadcn's
  line tabs; what sets a value (a setting, a form's choice) is `ValueChoice` –
  shadcn's tabs in their default look (the user, 2026-12-28), in the settings an icon before each name.
  On/off is a `Switch`.
- Movements (folding open/closed, rows sliding, the list changing folder) come only from
  `components/motion.tsx` – `Fold`, `FoldMark`, `MovingGridListItem`, `useMotionTiming`; never an own
  `motion.div`, `animate()`, duration or curve at a place. Missing a kind: add it there
  ([`apps/web/design-system.md`](apps/web/design-system.md)).
- No spinners for one's own edits: instant/optimistic, refusals toast, panels close on pick.
  Spinners only for downloads and the AI.
- Whatever has a menu by a right click has the same one held on touch (the user, 2026-12-26), new things
  from the start: spread what `useRowMenu` returns (`useRowMenus`: one menu for many rows,
  `@/hooks/use-row-menu`) – right click, Shift+F10 and holding in one, also on several picked. Never an
  own `onContextMenu` or shadcn's `ContextMenuTrigger`: `bun run lint` refuses them.
- Every shortcut works wherever the focus is (typing, a menu, a picked row) – use `isTextTarget`.
- No emoji in the product's own UI or texts (labels, previews, system/briefing messages, mails we
  write): a Phosphor icon instead. Only free language may have them – a person's or an agent's message.
- Colours a person picks (areas, own colour): the swatches (`ColorSwatches`) plus „Eigene“ (`ColorMixer`).
- What is in the UI kit: [`apps/web/design-system.md`](apps/web/design-system.md).
- Minimal fixes, measure before rebuilding; complicated additions that don't help get reverted.
