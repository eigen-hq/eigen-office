# Do not break

The user judges Eigen Office by these; each one regressed before. Touching the
area → run its check and say so in your report. Fixing a regression → add the case to an existing
test. Made something new perfect the user cares about → add a line here.

## MCP (behind the platform)

- **Only the platform's MCP gateway gets in** – Office signs in no AI apps and makes no tokens of
  its own (the user, 2026-12-22): `/api/mcp` takes the login provider's token for the person, with
  `EIGEN_PLATFORM` only, never the session cookie or a username header. Where: `routes/mcp.ts`,
  `services/mcp.ts`, `auth/managed-session.ts` (`personOfAccessToken`), `app.ts`
  (`sameOriginWrites`). Check: api `mcp.test.ts`, `auth.test.ts`.

## Cloud (the workspace's files)

- **What goes up comes down byte for byte, and nothing is overwritten** – a second upload of a
  name is the file's next version, earlier ones stay to look at and bring back; deleting keeps
  30 days. Where: `services/cloud/files.ts`, `nodes.ts`, `sweep.ts`. Check: api `cloud.test.ts`.
- **One's own files are one's own** – not even workspace admins see them (members and admins
  have them; who only looks or comments has none and may only look, whatever a share says).
  Sharing by hand is off unless `CLOUD_SHARING=true`; a share opens the
  shared file or folder and what is in it, never what lies above or beside it; links for people outside are off
  unless the instance sets `CLOUD_PUBLIC_LINKS=true` (then: only its file or folder, read only,
  until it expires or is removed; turned off again, old links open nothing). Where: `services/cloud/context.ts`,
  `shares.ts`. Check: api `cloud.test.ts` (rights, link).
- **Uploaded files run nothing in our origin** – only pictures, video, audio and PDFs are
  sent as what they are; text as plain text, the rest as a download, with a sandbox CSP. Where:
  `routes/cloud.ts` `inlineType` / `sendVersion`. Check: api `cloud.test.ts`.
- **The panel beside the page stays until its ✕, Esc or a swipe out** (the user, 2026-11-26, the swipe 2026-12-22) – a to-do, a file's
  details, an event or a call goes along to every other Cloud page (side bar, links, the to-do's
  „Zu den Aufgaben“/„Chat mit …“), set on the way itself so it neither closes nor slides in
  anew; a click beside the files lets go of the pick only. Closes otherwise only when another
  panel takes its place or its thing is deleted. Where: `hooks/useKeptPanel.ts`, `CloudPage`
  (Esc-only unpick), `CloudLayout`. Check: by hand – open a to-do, click through the side bar, the
  panel's node stays (no slide-in), the ✕, Esc and a swipe out close it (a phone's sheet: its
  handle or a swipe down).

## Pages (Markdown files in Cloud)

- **Tinte bleibt auf ihren Wörtern** (the user, 2026-11-28) – ink drawn over the text
  (` ```ink 0 `) stays on the words it was drawn on: the text never moves for it, Enter at
  the start of its block puts the new line above the ink and both move down, ⌫ brings them back,
  and no typing (⌫, Entf, a selection deleted or typed over) deletes ink – only the Radierer, the
  lasso's „Löschen“ or ⌫ on lassoed ink do. Radierer and Lasso never make a stroke; a
  box of its own (` ```ink 360 `, older pages) keeps its room and look. Where: `lib/ink-keep.ts`, `components/InkOver.tsx`,
  `components/PenCatcher.tsx`, `RawBlock.tsx`. Check: e2e `16-pages` (the
  ink part: stroke over „Milch und Brot“, Enter/⌫, words joined from above and ⌘Z, cut and
  paste, a join to a full line, a selection typed over, someone's step during a stroke, a lasso
  nudge, lasso + „Löschen“, Radierer beside a drawing, the lasso let go as another tool is
  picked), web `lib/ink.test.ts` (`moveInk`).
- **A page opens as it is and writes nothing** (the user, 2026-11-30) – no „Bearbeiten“/„Fertig“:
  the tools in the row under the title, on its left edge, Rückgängig/Wiederholen first (the user, 2026-12-24; on a phone in the dock while the keyboard is down, the user, 2026-12-26), the page's search over them (a note beside its list has no title: its tools in the last row of the place's head, no search and no ⋯ of its own – the list has both; the user, 2026-12-25), „Ansehen“ (V) in
  hand as a page opens – read only, a click into the text changes nothing; „Schreiben“ (T) is the old Bearbeiten (caret,
  typing, format bar, „/“, picking blocks), Esc/⌘↵ go back to „Ansehen“. A page just made
  (`?neu`) and a Startseite not written yet open with „Schreiben“. An empty page begins with an H1 (`emptyPage`, the user, 2026-12-25), nothing in the file until typed in. Who may only read gets
  „Ansehen“, no tools. Opening, clicking, reading, picking „Schreiben“, leaving send nothing –
  only what was typed or drawn is sent (~30 ms after, on Esc/⌘↵, „Ansehen“, blur, leaving). A
  place's Startseite not written yet is made by typing into it, with what was typed, the caret
  staying. The first line 8 px under the row of tools, as a list under its row (the sheet's own
  20 px pulled up under the row, so a stroke can begin above it). Where: `PageEditor.tsx`, `lib/pen.ts`, `lib/collab.ts` (`adopt`),
  `InkReader.tsx` (stale drawings read on the first change, not on opening), `PlaceHome.tsx`.
  Check: e2e `16-pages` (`edits` empty – no `/page/update` – and `seq` unchanged
  after opening and after „Schreiben“; typing in „Ansehen“ does nothing; the first line's gap;
  the Startseiten typed into; the viewer).
- **Pages are written together, live** (the user, 2026-11-30: real-time collaboration in every
  tool) – while a page is open its truth is one Yjs document on the server, shared by every
  browser that has it: what one types shows at the others' at once, without a reload, with their
  caret and name; the file is written from it (only the changed lines, byte for byte around
  them); the file changed elsewhere meanwhile (an app, a version brought back) is
  merged in and what is typed and not written yet stays; a restart goes on with the same
  document. Without a connection an opened page opens from this browser, is typed on, and goes up
  later; a new one is made there and is on the server once, whatever answer got lost. Where: `apps/api/src/services/page-live.ts`, `packages/shared/src/page/`,
  `features/pages/lib/{collab,make-page}.ts`, `lib/kept-pages.ts`. Check: `bun run e2e:bundle` `08-bundle`, e2e `16-pages` (two browsers on one page: typing both
  ways, the caret shown at once and gone when the tab closes; someone's step while the pen is
  down), api `documents.test.ts` (`has a page open live`), shared `page.test.ts` (`mergeFile`).

## Messages

- **Only who may read a conversation sees its messages, anywhere** – side bar, search hits,
  quotes, reactions, pushes and connected apps keep to `visibleChannels` / `seen`; an area viewer reads
  but neither writes nor reacts. „Weiterleiten“ takes only a message one sees to where one may
  write, its files as copies. Where: `services/chat.ts`, `routes/chat.ts`. Check: api
  `chat.test.ts`.
- **Nothing typed is lost** – sending is optimistic; out of reach it waits (pale), after a reload or
  in another tab too, and goes once by itself; a refused send stays in the list with „Erneut
  senden“ (text, files and quote kept); unread and mentions count only others' messages
  (marked unread by hand, a chat of one's own words alone counts one). Where:
  `lib/api/chat.ts`, `lib/api/unsent.ts`, `features/chat/components/MessageList.tsx`. Check: api
  `chat.test.ts`, e2e `15-chat.spec.ts`, `bun run e2e:bundle` `08-bundle` (without a connection).
- **What is changed without a connection is there after a reload and goes once** – events and
  calendars, files (new, uploaded, copied, name, place, star, deletion), areas, mails (read, archive,
  later, spam, label, deletion), to-dos with comments, projects and milestones, messages with their
  files, to agents too, planned messages, muting. A repeat, the first answer lost, changes nothing.
  What only works online (shares, members, accounts; `docs/agent-notes.md`, „Without a connection“)
  says so at once. Where: `lib/api/unsent.ts`, `lib/kept-files.ts` and the kinds in `lib/api/*.ts`.
  Check: `bun run e2e:bundle` `08-bundle`.
- **A message shows as written** – formatting and links only rendered, never changed in the text;
  words with underscores and web addresses stay whole. Where: `MessageText.tsx`, `LinkedText.tsx`.
  Check: e2e `15-chat.spec.ts`.
- **The field shows a message as it will stand, and keeps its text** – `RichField` (Lexical) reads
  and writes the message's text (`lib/markup.ts`): what it wrote reads back the same (other
  spellings come back in its own: `* a` → `- a`, `*x*` → `_x_`), a „Bearbeiten“ left untouched is
  not saved, what it shows bold/italic/… the message shows the same; a mail's reply is the same
  field (above the mails), sent with an HTML part made of its marks and a plain part
  without them (`markupHtml`/`markupMailText`, `packages/shared/src/markup.ts`). Where: `RichField.tsx`, `lib/rich-markup.ts`, `Composer.tsx`. Check: web
  `markup.test.ts`, e2e `15-chat.spec.ts`.

## Calls

- **A call from a conversation opens, never a black page** – `CallProvider` and everything it
  shows (dock, ringing card, tiles, „Hinzufügen“) stand around the router in `App.tsx`: no
  router hook in there (`useSearchParams`, `useLocation`), or the first call unmounts the whole app;
  `useActiveWorkspace` and `useAgentAvatars` do not see the open workspace there.
  Check: web-dom `features/calls/CallProvider.test.tsx`; a call between two browsers
  (docs/agent-notes.md, Calls).
- **Through LiveKit only who the hub let in, and out when the hub says so** – tickets only with
  `CallJoined` (room = call id, identity = tab, 10 min), leaving sends the tab out of the room,
  the end deletes it, a stranger in the room is sent out by the signed webhook; without LiveKit
  the mesh stays exactly as it was (8 people). Remote video through `track.attach` (adaptive
  stream). Check: api `calls.test.ts`, web-dom `features/calls/CallProvider.test.tsx`; a call
  between two browsers with and without `LIVEKIT_URL` (docs/agent-notes.md, Calls).
