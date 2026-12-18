# Eigen Office – rules for coding agents

Claude Code reads `CLAUDE.md`, Codex `AGENTS.md` (symlink). Before touching an area listed in
[`docs/do-not-break.md`](docs/do-not-break.md), run its check and report it. Gotchas (AI, voice,
local services): [`docs/agent-notes.md`](docs/agent-notes.md). Repo facts go there, not into private agent
memory.

main holds two products, **Cloud** and **Sender** (and what they need: auth, account, workspaces, calls,
attachments, ⌘K). The former apps (Präsentationen/Slider, Writer, Diagramme, Reader, onboarding) live on the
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

## Never build what a library already has

- UI comes from shadcn (on React Aria), used directly: shadcn's files live in `apps/web/src/components/ui/` and
  are imported as `@/components/ui/<name>` – no wrapper or facade around them. Never a hand-made button, field,
  list, menu, dialog, popover, picker or any other component that shadcn or React Aria has. Missing: add it with
  `npx shadcn add`; if shadcn has none, write a shadcn-style file in `components/ui/` straight on the React Aria
  component. Restyling an own component with shadcn classes does not count.
- shadcn's own names and props: variants `default | secondary | outline | ghost | destructive | link`, sizes
  `xs | sm | default | lg | icon…`. A product look shadcn lacks goes into the shadcn file as a cva variant, never
  into a wrapper.
- Composed app pieces (ConfirmDialog, SegmentedControl, ActionMenu …) live in `apps/web/src/components/`, built
  from `components/ui/*`; behaviour in `@/hooks`, helpers in `@/lib`.
- Hovers and transitions that shadcn or another library brings stay – never stripped or overridden at the call
  site. Our own effects follow the motion catalog.
- Same for everything else (behaviour, parsing, dates, drag & drop, state, server parts): first look for the
  established library or the platform's own way; build it yourself only if none fits, and say so to the user
  before you start.
- Our own design (colours, glass) goes into shadcn's files and theme tokens, never into a layer on top.
- No own numbers over shadcn's components (the user, 2026-12-18): no `h-*`/`size-*`/`p*-*`/`gap-*`/
  `rounded-*`/`text-*` size, no `[..px]`, no `!`, no negative margins or `top-*` nudges on a component from
  `components/ui/*` – its `variant`/`size` only, else the nearest shadcn size. Something sits off-centre:
  remove the override, or use the shadcn part made for that place (a side bar row is `SidebarMenuButton`
  + `SidebarMenuAction`, not a `Button`), never add a correction or propose a scale of our own. Only
  placement stays (`w-full`, `min-w-0`, `ml-auto`, an overlay's position) and a negative margin that
  cancels a ghost button's own padding exactly (as shadcn's data table header). Rows: `h-8` as shadcn's
  side bar row (`lib/page-row.ts`).

## Product rules

- One behaviour everywhere: before building a menu/dialog/shortcut/route, copy how Cloud's files
  do it (`features/cloud/hooks/useCloud.tsx`) – label, icon, confirm, toast, keys. Fix
  siblings in the same go. No handling special to one place (its own select or edit mode, a
  question asked only there) – new features are fine.
- Wording: destroying own things = „Löschen“ („X löschen?“, „X
  gelöscht“ where a toast is due); „Entfernen“ only when a link goes and the thing stays. Vendor
  names only where the vendor is meant. Never „·“ between words in our UI – „ | “ („vor 2 Min |
  Anna“) or a sentence.
- As little as possible opens over the page: a field in the page is typed into where it stands
  (the header's search in Cloud and Sender), hits and forms open in the page. A dialog only for a question
  that must be answered (delete, share, place).
- No toasts for what one sees happen – moved, renamed, saved, created, pinned: the page shows it.
  A toast only where it adds something: a refusal or error, an outcome not visible where one is
  (sent away, done in the background), or one thing to do about it („Rückgängig“).
- Focus in popovers, dialogs, menus and lists comes from React Aria (through shadcn's files); rows of choices
  have one always picked with its panel shown.
- Rows of choices (filters, tabs, segments, grid/list) are always `SegmentedControl` – one look
  everywhere, nothing special – shadcn's tabs as they come, no variant of their own.
- No spinners for one's own edits: instant/optimistic, refusals toast, panels close on pick.
  Spinners only for downloads and the AI.
- Every shortcut works wherever the focus is (typing, a menu, a picked row) – use `isTextTarget`.
- No emoji in the product's own UI or texts (labels, previews, system/briefing messages, mails we
  write): an `Icon` instead. Only free language may have them – a person's or an agent's message.
- Colours: the swatches (`ColorSwatches`) plus „Eigene“ (`ColorMixer`, React Aria colour pickers).
- Design tokens/primitives: [`apps/web/design-system.md`](apps/web/design-system.md).
- Minimal fixes, measure before rebuilding; complicated additions that don't help get reverted.
