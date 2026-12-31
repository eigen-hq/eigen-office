# Eigen Office UI

shadcn (style `aria-nova`, on React Aria) as it ships – its theme, components, variants, sizes, radius,
text, shadows and motion. Nothing of ours on top (the user, 2026-12-19). shadcn's files live in
`components/ui/` (`npx shadcn add <name>`), imported directly as `@/components/ui/<name>`. Where shadcn
has no part, it is built from shadcn's parts as they ship.

The one thing of ours: **the row structure.** Every page's list (mails, agents, files, notes, to-dos,
drafts, the trash) is one row of 32px, as shadcn's side bar row – `lib/page-row.ts`: `pageRowClass`,
`pageRowsClass`, `rowMarkClass`. The side bars are shadcn's `sidebar` (`SidebarMenuButton`,
`SidebarMenuAction`).

**Everything stands on the row grid** (the user, 2026-12-21): rows of 32px, 4px apart – a 36px step
from the top, the side bar's. A column beside the page (Bereiche's list) or a page's list: its head
(tabs, its buttons) is one row of it, its first row 4px under it (`gap-1`), so each row is level with one
of the side bar's. A head with more room under it than between the rows breaks the grid.
On a touch screen, phone and tablet alike, a row is a step higher (`rowHeightClass`: 45px from row to row), and all
that stands in rows with it – a page's head, its tabs, a mail's lines, tiles: `h-8 pointer-coarse:h-9`, two rows
`twoRowsClass`. One height for computers, one for touch, no third (the user, 2026-12-24).
A button, a row of tabs, a field is as high as a row, on both (the user, 2026-12-24): where shadcn's files say `h-8`
at the default size, ours say `h-(--row-height)` (index.css: 32px, on touch shadcn's `lg`) – `button`, `tabs`, `input`,
`input-group`, `select`, `toggle`, `date-field`, `tag-group`. Re-adding one with `npx shadcn add` undoes it. The small
sizes (`sm`, `xs`) stay as they are.
Tiles stand on it too, however wide they get (the user, 2026-12-23 and 24): three rows high in all, the picture
two and the name the third, one row free, so four rows from tile to tile – `TILE_GRID`, `TILE_CAPTION`.
„Einstellungen“ → „Kachelgröße“ (the user, 2026-12-27) makes them „Klein“ (the default, 2026-12-31) or „Normal“, everywhere at once: the picture a row
higher and the tile wider with it, always of the same shape, at least a third wider than high. On touch the
picture is a row less; on a phone three or two stand side by side, `gap-4` both ways. All of it in index.css (`--tile-picture`,
`--tile-height`, `--tile-columns`) – what is as high as a tile takes its height from there, never a number of its own.
Two parts, everywhere the same (the user, 2026-12-25; `FileBrowser`): `PictureTile` (files, people and contacts, Bibliothek, an agent's desk)
and `FolderTile` (folders, areas, the places in „Verschieben“), in a `GridList` – never a tile built at a place. A name alone (`TileName`), no line under it (the user, 2026-12-24); in the normal weight, as a row's; an area's mark stands in the row over it, its lock right before it (the user, 2026-12-27); the picture out to the tile's edges, no mat around it, and without one the kind's colour and „ZIP“ on it; never a height that follows the width (`aspect-*`).
A folder's steps stand on it too (the user, 2026-12-24 and 25): its flap's left part starts with the first row, the right one
with the second – open, the second and the third – the name is the last (`FLAP_STEP`); an area's mark stands over the name, on the flap's high part.
Tiles are as round as shadcn's buttons and fields (`rounded-lg`); picked, one or several, they have a black line inside their edge (`selectedCardClass`; the user, 2026-12-24) – a folder around its flap alone (`CARD_FLAP_RIM`; 2026-12-25).

**Movements are four kinds, one part each** (the user, 2026-12-21: „die ganzen Animationen müssten
doch alle gleich funktionieren“) – `components/motion.tsx`, nothing built anew at a place. A place says
only what moves and when; duration („Einstellungen“ → Darstellung → „Animation in ms“), curve (`MOTION_EASE`), the gap
and „Bewegung reduzieren“ are settled there:

- **Aufklappen** – from no height to its own and back, its gap growing and going with it: `Fold` around
  a block (a reply's draft, a group's rows; `waits` until what is in it is drawn), `FoldMark` in a list's row or header (`of="row"|"parent"`).
  A page's list stands at once as the page opens, it does not unfold (the user, 2026-12-26).
  `rises`: at the page's foot, up from the window's edge without a fade, what is over it going up with it (a thread's
  camera on a computer; the user, 2026-12-29).
- **Wort aufklappen** – the word beside an icon, from no width to its own and back: `WordFold`, in
  `SegmentedControl` with `pickedWord`.
- **Gruppe aufklappen** – buttons of a bar that belong to what is picked in it (a page's colour, size), the same way, what
  stays beside them moving over (the user, 2026-12-25): `GroupFold`.
- **Icon wechseln** – a button that turns into another one (the mic into „Senden“; the user, 2026-12-25): one
  button, its icon shrinking and blurring away as the next one comes: `IconSwitch`.
- **Punkt aufgehen** – the dot on an icon's corner grows to its number and back: `DotGrow`, in `IconDot`.
- **Ordner aufklappen** – a folder's tile under the pointer: its flap goes down a row, the files in it rise;
  picked it stays open (the user, 2026-12-25): `FolderPart`, in `FileBrowser`'s `FolderBack`.
- **Neigen** – a file's picture in its tile turns towards the pointer over it and lies flat again once it is gone
  (the user, 2026-12-25): `PointerTilt`. Files and folders show no „…“, their menu is the right click's.
- **Aus dem Ordner** – a folder or an area opened from its tile: the files that peeked out of it go from there
  to their own tiles, everything else in it just stands (the user, 2026-12-25): `takeOut` as it opens,
  `useTakenOut` on a file's picture. Back out of it they go into its tile again, behind the flap:
  `useLeftFiles` in the list, `usePutBack` on the folder's picture. As rows and on a phone (there the page slides) nothing flies.
- **Auflösen** – files moved elsewhere, deleted, brought back (the user, 2026-12-25): the dialog, if any, goes, then
  the files get smaller, blur and are gone, then the others in the list move up: `dissolve` with what
  takes them out of the list (`letGo`). In every view, dropped by hand too.
  Peeking out of the folder's tile it now lies in, it comes there the other way round: `usePeekCame`.
- **Gleiten** – a row to its new place in the list's order: `MovingGridListItem` (`appear`, `leave`,
  `slide`), `useSlide` for a line among such rows, `useCameIn` for the rows that came. Rows a virtualizer places
  (Post's, one pinned or let go of): `useRowsSlide`, told how far each comes from.
- **Ruhen** – not a movement, but what keeps them all smooth: a row or card of a list that is not virtual and may
  be long has `restingRowClass` – out of sight it costs nothing. It needs a height of its own.
- **An seine Stelle** – a question asked from a menu („Löschen“) stands in the menu's place at once, not faded in
  (the user, 2026-12-25): `IN_ITS_PLACE`, in `ConfirmDialog` alone.
- **Umbrechen** – rows turning from one line to two or back (Post on a tablet): each row, its height and its
  parts (`data-part`) go from where they stood to their new places: `useReflow`.
- **Tab wechseln** – under every row of tabs (the user, 2026-12-24: „immer so ein seitliches Wischen“): the last
  tab's page goes out to one side as the next one's comes in from the other, by where the tabs stand. A
  page's tabs: `CloudPage`'s `tab` (`of`: which row of tabs, `at`: the place in it, a row within it after
  that, `waits`: still fetched); a part of a page: `TabSlide` around it; a side panel's: `TabSlide fill` around
  its `PanelBody`. On a phone what a view keeps in the head (`UnderHead`: its column names) goes along by
  itself. Nothing unfolds or wipes besides.
- **Seiten schieben** – phones only: the page opened comes over from the right, back it goes off to the
  right, „Neu“ comes up from below; tabs and the bar's places change at once. Nothing to do at a place:
  `app/page-moves.ts` decides for every navigation, index.css moves. A button that leads back calls
  `pressedBack` (`PageBack` does).
- **Anruf vergrößern** – on every device: a call's pictures and buttons go from the head to its own page
  and back, the rest fades over. The same view transition (`page-moves.ts`, `callMoves`); what goes along
  carries `movingPart(name)` (`features/calls/lib/moving.ts`), one name once on each page.
- **Wischen** – in from one side, out to the other: `useWipe`; in a list only icon and text wipe, each
  inside its row – `WipeInFrames`, `useFrameWipe`.
- **Liste wechseln** – a page's list for another place's („Dateien“): the first one, or one after an
  empty place, just stands there – so a folder opened (the user, 2026-12-24) –, and before an empty place it folds up; one after another wipes column by
  column, the rows standing, a mark and its name (a person's picture) apart – `ListSwitch` (`at`: which
  list, `loading`: the last one stands until it is known), `WipeRow` in each row, `useFrameWipe` in
  each column.
- **Grund gleiten** – the black ground of the side bar's open place goes to the one opened next, under the
  icons between, as a tab's; icon and name turn with it: `GroundSlide` in each row, `groundColorClass`,
  timed by `useGroundSlide`.
- **Leiste falten** – a phone's bar folds to a circle, the search beside it, and back: `BarFoldMove`
  (only `transform` and `opacity`), what goes where is `BottomNav`; its fades and the way to the keyboard: `useBarFold`. The dock's buttons
  come out of the search's icon, or out of the bar parting in two, and go back there.
- **Mit der Tastatur** – a phone's page to its place over the keyboard and back, as one movement: mark what goes along
  with `WITH_KEYBOARD` (its upper edge, `bottom` or `height`); when is `useRoomOverKeyboard`'s (`glideWithKeyboard`).
  Something of the page's own in the keyboard's place (a chat's camera) makes the same room: `useInKeyboardPlace`,
  and the page goes up and down right on it, under a finger too (its `onPull` to `usePanelSwipe`).
- **Seitenleiste** – its width glides, one step faster: `GLIDE_CLASS` timed by `useGlide`; a column
  beside the page gliding away and back the same way: `useGlideOpen`; a button with another place in
  the folded bar going there with it (the foot's icons): `GlideInBar`.
- **Hereingleiten** – a `SidePanel` from its edge and back there:
  `usePanelSlide`; it stands in a `PanelPresence`, which keeps it while it goes.
- **Hervorgleiten** – a column over the page from behind the side bar and back there, as long as a
  side panel takes („Bereiche“ over an area that fills the page): `useSlideFromBar`.
- **Hinauswischen** – a side panel following a swipe sideways, out and back in, a phone's sheet the
  finger down: `usePanelSwipe`, in every `SidePanel` (its `onClose`).
- **Zeile wischen** – a list's row following a finger sideways, what can be done with it uncovered beside
  it (Post, the user, 2026-12-24; a chat's messages, 2026-12-25): `SwipeRow` (`components/ui/swipe-row.tsx`) around what is in the row, on
  `useRowSwipe`. A little way: it stands open, its actions to press; past half: the first of that side.
  Icon and word come out of a blur only once their action is wide enough for them (`useSwipeWord`).
  Nothing beside it, the row itself pushed over to the next tab's list (a new group's people, 2026-12-26): `PushRow`.
- **Rechtsklick = Halten** (the user, 2026-12-26) – a menu by a right click opens held on touch everywhere, by
  `useRowMenu` alone (ESLint refuses an own `onContextMenu`): `props` on a link, `captureProps` around a
  React Aria part, `groundProps` on empty ground, `clickProps` where a finger marks words (with
  `captureProps` on a part of it); `instead` for several picked, `unless` where the browser's own menu stays.
  Of menus lying in each other the innermost opens.
- **Halten** – what brings a menu when held (rows) goes down under the finger until the menu
  opens, then springs back and keeps its ground while the menu is there; let go or scrolled, both go at once:
  `holdDown`, in every `useRowMenu` – nothing to do at a place, but where the ground belongs on a part inside
  (a message's bubble): `data-hold-ground` there.
- **Abheben** – as the menu opens, what is held comes out of the page, which blurs and darkens behind it as behind
  shadcn's dialog (`liftOut`, by `holdDown`'s `lift`; the user, 2026-12-25). A picture of it (`twinOf`) lies
  over the veil, so it, its shadow and its menu stand still to each other as the list scrolls. It stands on the menu's ground (white, no grey); an open row keeps its own.
  A message comes out whole, with face, name and time, on a card of that ground 8px larger (`data-lift-room`).
  The page behind scrolls on and takes it and its menu along (`useHeldMenu`); a tap there only closes.
- **Platz machen** – a list at its end gets room to scroll on while such a menu is open, and glides back after
  (`makeRoom`). In every `useRowMenu` too; `lift: false` where no menu but something else opens.
- **Blättern** – pages side by side (the calendar's) gliding on to the next, at the speed a swipe
  had: `useStripGlide`, in `CalendarStrip`.
- **Weg zeigen** – an arrow going twice the way a finger can take, as that becomes possible (a video being
  held for: to its lock): `WayHint`.
- **Ausweichen** – the buttons of a page's head moving clear of a side panel: `useStepAside`.
- **Überblenden** – one look fading into another (a banner's light and dark, a message dimming):
  `useFade`; one page's banner for the next one's, once that has loaded, or for none: `FadeSwitch`.
- **Laden** – shadcn's `Spinner`, only for downloads and the AI.

Post's rows stand in a virtualizer whose layout places them: Motion draws them, with the same props
(`useRowFoldProps`, `useRowsSlide`) – the same look. Every other list uses the parts above. shadcn's own motion
(menus, dialogs, popovers) stays as it ships. The motion catalog (`styles/motion-catalog.test.ts`)
allows motion in `components/motion.tsx` only.

**A field is a soft ground, no line round it and no focus ring** (the user, 2026-12-19 and 27: „die haben alle noch
so einen Rahmen“): `input`, `textarea`, `input-group`, `date-field`, `select`'s trigger and the chips' field
(`tag-group`) take their ground from `lib/field-ground.ts` – shadcn's `input` colour, a step stronger under the pointer,
another while typed in; that alone shows the focus. In a side panel a field has no ground till the pointer or the
caret is there, its words level with the rows' (`FIELD_IN_PANEL`); an `input-group` keeps it (a search, a chat's
field). A name on „Umbenennen“ is no field to look at: the same line, only that it can be typed (`ui/title-input`; the
user, 2026-12-31). A field in a frame of its own: `FIELD_BARE`, never `border-0 bg-transparent` by hand. Buttons, menus, tabs and
`select`'s trigger keep shadcn's ring (keyboard only), an invalid field its red one. Re-adding one of these files with
`npx shadcn add` brings line and ring back: take them out again.

**A side panel is made of `components/panel.tsx`** (the user, 2026-12-27, by the file's details): `PanelHead` (the
thing's own name, typed there with `PanelTitleInput`, ✕ at the end), `PanelTabs`, `PanelBody` with rows of
`PanelFact` (what it is | what this one has; `control` for a field, picker or switch), parts under a line that names
them (`PanelSection`, rows `PanelRow`, words `PanelNote`), last `PanelFoot` with `PanelTool`s, deleting apart at the
right. All on the row grid. No cards, no line under the head, no box round a value, no „…“ menu for „Löschen“ alone.
A to-do's pickers in it: `PickerLook` `value`. Many facts at once (a to-do's; the user, 2026-12-31) stand close:
`PanelMarks`, two `PanelMarked` to a row, each led by its mark in place of its name (`PanelMark`, level with the rows'
marks below), what belongs together side by side (start → due); empty ones say what is missing („Kein Projekt“).
A person's and a contact's head has their picture across the whole panel (`PanelHead cover`; the user, 2026-12-31), running
out at its foot, the name floating there as large as a page's title, the ✕ over it – as a page's head with a picture.

**The picked tab's mark glides** (the user, 2026-12-19): `tabs` looks as shadcn ships it, only its ground
(default) and underline (line) are React Aria's `SelectionIndicator`. Re-adding `tabs` with
`npx shadcn add` undoes it.

**Setting a value is not switching the view** (the user, 2026-12-22): settings and choices in forms are
`ValueChoice` (`components/value-choice.tsx`: `tabs` in shadcn's default look, all on one ground, the picked one
raised – the user, 2026-12-28; until then they looked like buttons), views, filters, folders and sections `SegmentedControl` (`tabs`, `line`). Still line tabs:
the page's link bar (`WebLinkBar`) and the recorder's picture source. The page's tools (`InkPalette`) too: underlined as every page's tabs, not filled – filled
they looked unlike all other pages (the user, 2026-12-25) –, in a quiet line without a pill (`Toolbar bare`) that is a `.page-head` for its
buttons; only the picked one shows its word (`pickedWord`), sizes only their dots (`iconOnly`). The tools at the left, what belongs to the one in hand
(colour, size, the eraser's ways, the lasso's buttons) at the right end (the user, 2026-12-25), last of all the page's „Hintergrund“ (`ActionMenu`, its sizes a level deeper; the user, 2026-12-26).

**Areas in a dropdown have their Unterbereiche a level deeper** (the user, 2026-12-25): `ChoiceGroup`
(`components/choice-group.tsx`) with `useAreaChoices` – shadcn's sub menu with only those under it: a click on the area
picks it, the pointer over it or → opens them; a finger or pen picks on the row's left half, opens on its right (`PickSubTrigger`); an area not offered there is only
the way in (`pickable: false`). Never a flat list. Calendars stay side by side (`CalendarPicker`).

**The settings are a side panel as the others** (the user, 2026-12-27; from 2026-12-22 on they had a look of their own):
one, „Einstellungen“ (tabs Profil, Workspace, Darstellung, Mitteilungen, Post, Dateien), each tab with an icon and
from the left as a page's (`PanelTabs`, every side panel's), its parts in
`components/settings.tsx`, on `components/panel.tsx`: values at the right edge without a frame, a select instead of
`ValueChoice` where the choices are long – only there, nowhere else in the app.

**A dialog's buttons stand on the dialog itself** (the user, 2026-12-25: „braucht es den extra Bereich für die
Buttons?“): `DialogFooter` and `AlertDialogFooter` (`ui/dialog`, `ui/alert-dialog`) without shadcn's line and ground.
Re-adding one with `npx shadcn add` brings them back.

**„Darstellung“ is one row per setting** (the user, 2026-12-28: small pictures of the app were too much picture):
one's colour, light or dark, the side bar, rows or tiles, their size – `ValueChoice` with an icon before each name, the
colour's a paint bucket in it, as large and thin as the others (`AppearanceChoices`). On a phone under the setting's name; wider than the phone the row
scrolls. Only the agents' faces are picked by pictures (`PictureGroup`, `ui/picture-group`, React Aria's radio group;
shadcn has none), two rows high, each one's name under it. An area's or folder's colour is a flat bar lower than its row
(`AreaColorPicker`), not a circle. What shows only as it happens has a sample: a press beside its choice („Anhören“, „Ausprobieren“) or, under it over the
whole row, a picture that moves (`SettingRow sample`: `MotionSample`) – never one that looks like a control (a dot on a
line). A sample in words is the hint („Dateibeispiel.pdf“).

The value a choice comes with has its name bold (`ValueChoice standard`, the user, 2026-12-28); „Auf Standard zurücksetzen“
is the panel's last row (`AppearanceReset`, in `SettingGroup foot`).

**A setting takes two rows of the grid** (the user, 2026-12-28), in every tab with things to set (`SettingGroup spaced`):
its name and control in the first, level with a row of the side bar; its hint small and close under the name, as a chat's
last message in „Team“, without one that room stays free. So the names are all one step apart. Facts and lists (Profil, Workspace) stay row by row.

**Counts are Geist Mono** (the user, 2026-12-19): a badge's number, an avatar group's „+2“, a
tab's count – `shadcn.css` sets shadcn's count parts (`sidebar-menu-badge`, `avatar-group-count`) in
`font-mono`, our own counts carry `font-mono` themselves. Dates, times, sizes and free text stay
Plus Jakarta; figures that should not jump keep `tabular-nums`.

**In a page's head** (`.page-head`: `CloudPage`, `PAGE_HEADER`, the community column's tabs) shadcn's ghost button and
toggle react as the tabs beside them: no ground, their ink from 60% to full on hover and while open (the variant
`page-head`, `styles/index.css`). Use `ghost` there as anywhere; what is set (a toggle, a colour of `ColorSwatches`) is underlined as the picked tab, without a ground (the user, 2026-12-31) – a filter that is set has none, its `FunnelIcon` is filled (the user, 2026-12-28).
A head with a picture (`cover`) has its path and all its buttons, those beside the tabs too, in the full ink
(`--head-ink`, `COVER_INK`) – nothing else behind them: no blur, ground or shadow (the user, 2026-12-25).

**Icons are Phosphor, weight regular** (`components.json` `iconLibrary` `phosphor`), imported straight from
`@phosphor-icons/react` with the `…Icon` names (`import { XIcon } from '@phosphor-icons/react'`; the bare names are deprecated).
Inside a shadcn part the part sizes them (`[&_svg:not([class*='size-'])]:size-4`, a button's
`data-icon="inline-start"`); outside one only where placement needs it, with shadcn's sizes
(`size-4`, `size-3.5`/`size-3` where upstream has them) and `shrink-0` in a flex row. Data that
names an icon holds the component (`icon: PhosphorIcon`, `import { type Icon as PhosphorIcon }`, drawn as `<item.icon />`); `MenuAction.icon`
is a node (`<TrashIcon />`). No own icon component, no name table, no own drawings.

## File structure (`apps/web/src`)

```
app/            router, App, RouteError — only wiring; nothing imports app/
shell/          CenteredMessage, layouts/ (SettingPanel, CenteredLayout,
                LogoHeader) – app chrome shared by several features
components/     app pieces built from ui/ (SegmentedControl, ValueChoice, ConfirmDialog, HeadButton, PageAction …);
                never imports features or shell/
  ui/           shadcn's own files (`npx shadcn add`, aliases in components.json) and
                shadcn-style files of ours straight on React Aria (link, toolbar, list-box,
                bottom-nav: a phone's bar, its places swiped sideways, drawer-handle: a sheet's,
                shutter-button: a camera's …)
  brand/        provider marks (Google, Microsoft, Passkey)
hooks/          generic UI hooks (usePopover, useModal, useGridSelection, useMediaQuery, …)
lib/            pure, app-wide code: utils (cn), aria-native, api-client, api/ (query hooks per domain, one barrel
                api/index.ts), routes (typed URL builders), return-to, format, dom,
                accent, palette, platform, passkeys, preferences/
styles/         index.css: shadcn's theme as it ships
features/<f>/   <Page>.tsx at the root, components/, hooks/, lib/, index.ts (public API,
                only where another feature imports it: auth, workspaces, cloud, …)
```

- Inside a feature: relative imports. Across features: only `@/features/<f>` (its `index.ts`;
  barrels never re-export route pages, so each keeps its own lazy chunk).
  `app/router.tsx` may import route pages directly (lazy routes). ESLint enforces this with
  `no-restricted-imports` in `eslint.config.js`: no `@/features/<f>/…` deep imports outside the
  router, no `@/app` from features, shell, components, hooks or lib, and no features or shell from
  components, hooks or lib.
- `lib/` holds pure functions and stores; `use*` hooks live in `hooks/`.
- Tests sit next to the module (`foo.ts` → `foo.test.ts`); component tests are `*.test.tsx`
  and run in happy-dom.
