# Eigen Office – rules for coding agents

Claude Code reads `CLAUDE.md`, Codex `AGENTS.md` (symlink). Before touching an area listed in
[`docs/do-not-break.md`](docs/do-not-break.md), run its check and report it. Gotchas (Impress as the
reference, fonts, AI, voice, Unsplash, local services): [`docs/agent-notes.md`](docs/agent-notes.md). Repo
facts go there, not into private agent memory.

## Git and the shared checkout

- Work on `main` in the main checkout – no worktrees, no branches. Other agents (Claude, Codex)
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
- e2e runs as the app does – the server Chrome draws every slide, the editor opens on every deck
  (docs/testing.md).
- Visual work is not done until you have looked at it (screenshot or parity script).

## Never build what a library already has

- UI comes from shadcn (on React Aria) through the kit `apps/web/src/ui/` – never a hand-made button, field,
  list, menu, dialog, popover, picker or any other component that shadcn or React Aria has. Missing in the kit:
  add shadcn's component (`ui/shadcn/`) and a thin facade, not an own one. Restyling an own component with
  shadcn classes does not count.
- Same for everything else (behaviour, parsing, dates, drag & drop, state, server parts): first look for the
  established library or the platform's own way; build it yourself only if none fits, and say so to the user
  before you start.
- Our own design (spacing, radius, glass) is applied on top of shadcn's components, never instead of them.

## Product rules

- One behaviour everywhere: before building a menu/dialog/shortcut/route, copy how Präsentationen
  do it (`features/reviews/components/DeckActions.tsx`) – label, icon, confirm, toast, keys. Fix
  siblings in the same go. No handling special to one place (its own select or edit mode, a
  question asked only there) – new features are fine.
- Wording: „Präsentation“ (never „Idee“). Destroying own things = „Löschen“ („X löschen?“, „X
  gelöscht“ where a toast is due); „Entfernen“ only when a link goes and the thing stays. Vendor
  names only where the vendor is meant. Never „·“ between words in our UI – „ | “ („vor 2 Min |
  Anna“) or a sentence.
- As little as possible opens over the page: a field in the page is typed into where it stands
  (the header's search in Cloud and Sender), hits and forms open in the page. A dialog only for a question
  that must be answered (delete, share, place).
- No toasts for what one sees happen – moved, renamed, saved, created, pinned: the page shows it.
  A toast only where it adds something: a refusal or error, an outcome not visible where one is
  (sent away, done in the background), or one thing to do about it („Rückgängig“).
- Panels/popovers/dialogs loop Tab via `useFocusLoop` (in `usePopover`, `Dialog`); rows of choices
  step via `tabStep` (`lib/dom.ts`), one always picked with its panel shown.
- Rows of choices (filters, tabs, segments, grid/list) are always `SegmentedControl` – one look
  everywhere (its own glass pill), nothing special; `bare` only inside a pill that holds more.
- No spinners once a deck exists: every edit instant/optimistic through the outbox, refusals
  toast, panels close on pick. Spinners only for downloads and the AI.
- Every shortcut works in every editor state (picked, typing, panel `<select>`, template editor,
  foreign clipboard) – use `isTextTarget`.
- The editor is a lighter Figma over a real presentation file: when unsure, do as Figma does,
  simpler. Own UI only – no office iframe, no side panel in edit mode (formatting in the floating
  `FormatBar`, undo/redo/save/download in the tool bar). Esc, ⌘↵, ✕ keep the element and deselect.
  Every text box/shape with text is typable (not fields, numbering, symbol fonts, rotated text).
  Hand editing = text + box; anything complex goes to the AI.
- No emoji in the product's own UI or texts (labels, previews, system/briefing messages, mails we
  write): an `Icon` instead. Only free language may have them – a person's or an agent's message.
- Colours come from the template palette („Farben“) plus „Eigene“ (`ColorPalette.tsx`); no colour
  library.
- Design tokens/primitives: [`apps/web/design-system.md`](apps/web/design-system.md).
- Minimal fixes, measure before rebuilding; complicated additions that don't help get reverted.
