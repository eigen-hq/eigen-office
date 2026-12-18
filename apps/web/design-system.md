# Eigen Office design system

One source of truth for how the web app looks and how its code is laid out. Tokens live in
`apps/web/src/styles/index.css` (`@theme`), components are shadcn's own files in
`apps/web/src/components/ui/` (§10). If a value or a
pattern is not in here, it is either added here first or it is a documented exception.

Eigen Office is dark by default. Everything is
black canvas, frosted glass and white at fixed opacities. A light theme (`:root[data-theme='light']`)
turns the white ladders into black ones – per browser, in `lib/theme.ts` and
`public/theme-init.js`. No themes within light and dark and no background picture any more (the
user, 2026-12-17).

## 1. Rules

1. **No raw colours in components.** No `bg-white/12`, `#141414`, `rgb(…)` or `rgba(…)` in `.tsx`
   or in `.ts` modules that build class strings. Use a token class (`bg-hover`, `text-fg-muted`,
   `bg-scrim`) or a utility (`glass-control`, `ring-hairline`). The few exceptions are listed,
   value by value, in §12.
2. **No hand-rolled controls.** A clickable thing is shadcn's `Button`, `LinkButton`, `Link`
   / `InlineButton`, a menu item, `SegmentedControl`, `Switch` or `ColorSwatches`. Surfaces that
   are clickable as a whole (file tiles, thumbnails, pins) stay bespoke but use the state tokens.
3. **Tailwind scale first, tokens second, arbitrary values last.** An arbitrary value
   (`h-[88px]`) is fine for one-off geometry, never for colours, font sizes, radii, z-index or
   easings (exceptions in §12).
4. **`cn` is shadcn's** (`lib/utils.ts`: clsx + tailwind-merge, told our own scale) – the later
   of two clashing classes wins. Prefer a component's `variant`/`size` to overriding its classes;
   never override a shadcn default hover at the call site.
5. **Behaviour never changes in a refactor.** Same DOM semantics, same `data-*` hooks, same
   storage keys, same query keys, same German copy.

## 2. Colour tokens

### Surfaces

| Token            | Value                  | Use                                                                                     |
| ---------------- | ---------------------- | --------------------------------------------------------------------------------------- |
| `canvas`         | `#000`                 | Page background, dot grid base                                                          |
| `ground`         | `canvas`               | A page's own ground (body, app frames, dot grid): see-through over a background picture |
| `glass-solid`    | `#141414`              | Opaque glass (tooltips, image backdrops, pending tiles)                                 |
| `placeholder`    | `#1a1a1a`              | Image placeholders                                                                      |
| `surface-raised` | `#2a2a2a`              | Opaque raised chip (avatar `+N`)                                                        |
| `glass`          | `rgb(77 77 77/.3)`     | `glass` utility (cards)                                                                 |
| `glass-hover`    | `rgb(110 110 110/.38)` | Hover on clickable glass cards                                                          |
| `glass-panel`    | `rgb(30 30 30/.5)`     | `glass-panel` utility (side panels over the page)                                       |
| `glass-control`  | `rgb(40 40 40/.25)`    | `glass-control` utility (control pills, buttons)                                        |
| `glass-elevated` | `rgb(20 20 20/.62)`    | `glass-elevated` utility (dialogs, popovers, menus)                                     |

### White overlay ladder (fills and states)

All state and fill tints are white at one of these steps. Nothing in between.

| Token          | Alpha | Use                                                                                |
| -------------- | ----- | ---------------------------------------------------------------------------------- |
| `surface-1`    | 0.05  | Inset wells, info boxes, tab tracks, quiet row hover (`hover:bg-surface-1`)        |
| `surface-2`    | 0.08  | Chips, code, soft-button rest, selected row in a list                              |
| `hover`        | 0.10  | **Standard hover / focus / open** for ghost controls; progress tracks              |
| `surface-3`    | 0.12  | Thread rails, workspace mark, soft-button rest on glass                            |
| `selected`     | 0.15  | **Pressed / selected** controls; hover on `glass-control` and soft chips           |
| `surface-4`    | 0.20  | Switch track off; hover on `surface-3`                                             |
| `handle`       | 0.25  | Drag handles, waveform bars, dashed tile border at rest                            |
| `border-focus` | 0.35  | Field focus ring (`focus-field`), dashed tile border on hover                      |
| `focus`        | 0.70  | Keyboard focus ring / outline (`:focus-visible`, `ring-focus`); black 0.6 in light |

Above 0.35 use the foreground tokens: `fg-faint` 0.3, `fg-subtle` 0.5, `fg-muted` 0.7, `fg` 0.9.

### Lines

| Token             | Alpha | Use                                                    |
| ----------------- | ----- | ------------------------------------------------------ |
| `hairline`        | 0.08  | Horizontal rules, glass edges, card borders            |
| `hairline-strong` | 0.16  | Vertical toolbar dividers, field edges, elevated edges |

### Black ladder (scrims and overlays)

| Token          | Alpha | Use                                                   |
| -------------- | ----- | ----------------------------------------------------- |
| `well-dark`    | 0.25  | Dark wells for media/reply controls                   |
| `scrim`        | 0.60  | Dialog backdrop, chips over thumbnails (`glass-dark`) |
| `scrim-strong` | 0.75  | Full-screen sheet backdrop                            |

### Foreground

`fg` 0.9 · `fg-muted` 0.7 · `fg-subtle` 0.5 · `fg-faint` 0.3 · `primary` (= white 0.9) ·
`primary-hover` (white) · `on-primary` (black). Placeholders are `placeholder:text-fg-subtle`.

### Status, brand, accents

`success` `warning` `info` `danger` `mention` (`info` and `mention` are white, black in light: no brand colour) · brand `powerpoint` · reviewer
accents `accent-{red,yellow,green,cyan,blue,violet}` and their `ring-*` presence colours.

Status tints use Tailwind opacity modifiers on the token, at fixed steps only:

| Step | Use                               | Example                 |
| ---- | --------------------------------- | ----------------------- |
| /10  | Tinted notice / banner background | `bg-warning/10`         |
| /15  | Soft danger button, strong tint   | `bg-danger/15`          |
| /25  | Hover on a /15 tint               | `hover:bg-danger/25`    |
| /30  | Subtle ring around a tinted panel | `ring-danger/30`        |
| /45  | Status ring on a badge            | `inset-ring-warning/45` |

### On-accent text

Text on a reviewer accent is black or white, decided by `isLightAccent` in `lib/accent.ts`
(`onAccentClass(color)`). Raw `text-black` / `text-white` only there and in the few fixed
white-on-colour spots listed in §12 (count bubbles, brand marks).

## 3. Surfaces (utilities)

| Utility                | What                                                                                                                                                                       |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `glass`                | Frosted card (24px blur) + hairline ring                                                                                                                                   |
| `glass-panel`          | Side panel over the page (24px blur, darker)                                                                                                                               |
| `glass-floating`       | `glass-panel` + hairline ring + float shadow (`SidePanel`; its glass on a `::before` behind the content, so a menu open in it blurs the page and the panel keeps its blur) |
| `glass-control`        | Control pill / button (4px blur) + hairline ring                                                                                                                           |
| `glass-elevated`       | Every overlay: dialog, popover, menu, toast (24px blur, see-through) + strong ring + float                                                                                 |
| `glass-dark`           | Chip over a picture or thumbnail (`scrim` + 8px blur)                                                                                                                      |
| `ring-hairline`        | `inset 0 0 0 1px hairline` as box-shadow                                                                                                                                   |
| `ring-hairline-strong` | `inset 0 0 0 1px hairline-strong` as box-shadow                                                                                                                            |
| `field-well`           | Inset quote / reply well: `surface-1` + strong hairline ring                                                                                                               |
| `focus-field`          | Field focus: inset `border-focus` ring on `:focus-within`                                                                                                                  |
| `dot-grid`             | Canvas with the 22px dot grid (`--color-dot`)                                                                                                                              |
| `ground-cover`         | Canvas under what stays put over a scrolling page (sticky rows, a composer at the foot); over a background picture see-through, blurring what scrolls beneath              |
| `hero-glow`            | Featured card: deep space, light from above, sage horizon below                                                                                                            |
| `fade-x`               | Content fading out towards the left and right edge (CSS mask)                                                                                                              |
| `pointer-light`        | Featured card hover: soft light at the pointer (`--mx`/`--my`)                                                                                                             |
| `pointer-rim`          | Featured card hover: 1px border lit around the pointer                                                                                                                     |
| `draw-in`              | SVG line drawn in like the comment connectors (`pathLength={1}`)                                                                                                           |
| `skeleton`             | Shimmering loading placeholder                                                                                                                                             |
| `ai-rim`               | AI at work on a thing: a light round its rim (card, agent, ✨)                                                                                                             |
| `scrollbar-none`       | Hidden scrollbar                                                                                                                                                           |

The `ring-*` utilities and the glass utilities each set `box-shadow`; never stack two of them on
one element — use the combined utility instead.

## 4. Typography

Plus Jakarta Sans Variable (`@fontsource-variable/plus-jakarta-sans`, as on the website). Weights: 400, 500
(`font-medium`), 600 (`font-semibold`).

| Class          | Size | Role                                                |
| -------------- | ---- | --------------------------------------------------- |
| `text-display` | 28px | Page title (`PageHeader`)                           |
| `text-2xl`     | 24px | Standalone card title (login, join, no access)      |
| `text-lg`      | 18px | Dialog title                                        |
| `text-base`    | 16px | Panel / section heading                             |
| `text-sm`      | 14px | Form inputs, md/lg buttons, card subtitles          |
| `text-body`    | 13px | **UI body**: comments, menus, list rows, sm buttons |
| `text-xs`      | 12px | Labels, author lines, inline errors                 |
| `text-caption` | 11px | Timestamps, badges, kbd, meta chips, tooltips       |
| `text-tiny`    | 10px | Avatar overflow counters, mini labels               |
| `text-micro`   | 9px  | Tiny counts and chips                               |

The custom sizes carry no line height of their own (same as `text-[13px]`); pair them with
`leading-*` where needed. Use `leading-4.5` (18px) and `leading-3.5` (14px) instead of
arbitrary leading.

The UI sizes are the same at every width – no larger step on a phone (the user, 2026-12-16:
„erstmal, dass alles gleich ist“).

On a touch screen (`pointer: coarse`) every field – `input`, `textarea`, `select`, a message's
`RichField` (`.touch-field`) – is typed in at 16px at least (`index.css`): iOS zooms the page in
on a smaller one when it is tapped. A field of 16px and more keeps its size, and so does a field
A page's own text keeps its size.

## 5. Radius

Slightly boxy, concentric: inner radius = outer radius − padding.

| Class                | px  | Use                                                             |
| -------------------- | --- | --------------------------------------------------------------- |
| `rounded-panel`      | 16  | Pills, docks, cards, dialogs, menus, toasts                     |
| `rounded-control`    | 12  | Controls in a 4px-padded pill; standalone fields; md/sm buttons |
| `rounded-control-sm` | 10  | Controls in a 6px-padded pill; sm buttons                       |
| `rounded-chip`       | 8   | Chips, tags, 28px icon buttons                                  |
| `rounded-badge`      | 6   | Badges, kbd, switch tracks, 24px buttons, xs buttons            |
| `rounded-thumb`      | 4   | Thumbnails, knobs, segments inside badges                       |
| `rounded-mark`       | 3   | Frames and marquees, skeleton bars                              |
| `rounded-full`       | –   | Avatars, pin dots, swatches, spinners, round icon buttons       |

## 6. Elevation

Shadows: `shadow-float` (overlays), `shadow-mark` (marks and labels on pictures), `shadow-pin` (comment pin dots, centred so they sit on their arrow), `shadow-lift`
(live cursors and labels), `shadow-soft` (a picture lying on its card – an agent's face), `hover:shadow-card-glow` (the featured card growing a little, white rim and halo), `shadow-glow` / `hover:shadow-glow-hover` (soft white halo around the
primary button of the login page). Tailwind's `shadow-sm`/`shadow-lg` are not used.

Stacking uses named layers (`z-(--z-…)`):

| Variable             | Value | Layer                                               |
| -------------------- | ----- | --------------------------------------------------- |
| `--z-raised`         | 10    | Local lift, stretched links                         |
| `--z-overlay`        | 20    | Drawing surfaces, cursors, sticky timeline header   |
| `--z-chrome`         | 30    | Floating controls, banners, selection bar           |
| `--z-panel`          | 40    | Side panels                                         |
| `--z-popover`        | 50    | Menus, popovers, composer, mention menu             |
| `--z-popover-anchor` | 51    | A trigger its panel unfolds around (account avatar) |

## 7. Motion

Whatever moves or opens takes one of two speeds: **fast** 300ms (`--duration-fast`,
`duration-300`) – a side panel sliding in, the page giving way, a menu or popover, a row
unrolling, the side bar folding – and **medium** 500ms (`--duration-medium`, `duration-500`) – a
bigger move: a folder's flight, a segment's pick sliding over. No long ones. Every hover and
focus effect (colour, a card's lift, a folder's flap) takes 150ms – Tailwind's default, or
`duration-150`. All of it on one curve, `ease-emphasized` – quick off the mark, slowing towards the
end; it is the default of every transition (`--default-transition-timing-function`). Outside the
rule: loops (spinners, the AI's), what follows the pointer (cursors, drag, progress bars) and the
logo's and reactions' little shows. Easings are tokens:

| Class             | Curve                            | Use                  |
| ----------------- | -------------------------------- | -------------------- |
| `ease-out`        | Tailwind                         | Small fades          |
| `ease-emphasized` | `cubic-bezier(.2,.9,.25,1)`      | Panels               |
| `ease-settle`     | `cubic-bezier(.2,.9,.3,1)`       | Rise-in, slide-in    |
| `ease-overshoot`  | `cubic-bezier(.2,.9,.3,1.2)`     | Pop-in               |
| `ease-sheet`      | `cubic-bezier(.32,.72,0,1)`      | Sheets and drawers   |
| `ease-symmetric`  | `cubic-bezier(.65,0,.35,1)`      | Drawn lines          |
| `ease-exit`       | `cubic-bezier(.4,0,1,1)`         | Leaving the page     |
| `ease-hop`        | `cubic-bezier(.3,.7,.4,1)`       | Logo hop             |
| `ease-deal`       | `cubic-bezier(.16,.92,.24,1.05)` | Import stage deal-in |

JS-coupled timings live in `lib/motion.ts`; `motionMs(ms)` returns 0 under reduced motion.

### Catalog: Cloud and Sender

Cloud and Sender move in these named ways and no others – each one class in `index.css`, still
under „Bewegung reduzieren“. A new effect goes into this table and the Office page „Animationen
und Hover“ first, then into code; `styles/motion-catalog.test.ts` fails on any `transition-*`,
`duration-*`, `ease-*`, `animate-*`, `.animate(` or hover outside it (scripted exceptions are
listed there, each with its reason). It reads class names and script in `.ts`/`.tsx` only: a
transition or keyframes inside a class of `index.css`, `view-transition-name` and smooth
scrolling it does not see – those stay in this table by hand.

| Effect               | Class                           | What moves                                                    |
| -------------------- | ------------------------------- | ------------------------------------------------------------- |
| Panel kommt          | `motion-panel`                  | a side panel slides in and out (`SidePanel`)                  |
| Seite weicht         | `page-gives-way`, `motion-give` | the page's column and what stands on it make room for a panel |
| (Seite weicht)       | `motion-morph`                  | a toolbar's segments and search narrow with the column        |
| Seitenleiste falten  | `motion-fold`                   | the side bar folds to its icons                               |
| Abschnitt folgt      | `motion-follow`                 | the settings' highlight runs to the section being read        |
| Formular springt auf | `motion-pop`                    | a form opening in its place rises in (settings' server form)  |

`motion-give` eases only while a panel is there or goes (`data-panel-moves`, `lib/page-give.ts`):
any other change of a margin – a picture's credit arriving late – is there at once, no jolt on load.

Hover, no motion: **Aktionen zeigen** (`opacity-0 group-hover:opacity-100`, shown on touch),
**Abdunkeln** (`hover:opacity-80`, a link or picture that is itself the button), **Bildnachweis**
(`hover:text-fg`).

## 8. Icons

`<Icon size>` takes a step of the scale `xs 12 · sm 14 · md 16 · lg 18 · xl 20 · 2xl 24`
(`ICON_SIZE`) or px; its own default is 24. Inside a shadcn `Button` an svg without a `size-*`
class is 16 (14 at `sm`, 12 at `xs`/`icon-xs`) – give the `Icon` a `size-*` class where a row needs another
(e.g. `size-[18px]` in the side bar's rows).

## 9. States

| State    | Ghost / list controls                                                               | Glass / soft controls         | Primary            |
| -------- | ----------------------------------------------------------------------------------- | ----------------------------- | ------------------ |
| Rest     | transparent, `text-fg-muted`                                                        | `glass-control` / `surface-2` | `bg-primary`       |
| Hover    | `bg-hover`, `text-fg`                                                               | `bg-selected`                 | `bg-primary-hover` |
| Selected | `bg-selected`, `text-fg`                                                            | `bg-selected`                 | –                  |
| Open     | `aria-expanded:bg-hover`                                                            | `aria-expanded:bg-selected`   | –                  |
| Disabled | `opacity-40`, no pointer                                                            | `opacity-40`, no pointer      | `opacity-40`       |
| Focus    | global `:focus-visible` outline (`focus`, white 0.7, 2px); fields use `focus-field` |

## 10. Components

shadcn's own files (aria-nova style, on React Aria) live in `components/ui/` and are imported
directly – `import { Button } from '@/components/ui/button'`; there is no wrapper or barrel around
them. Pieces composed from them for the product live in `components/` (kebab-case files),
behaviour in `hooks/`, helpers in `lib/`. Props are shadcn's and React Aria's own (`onPress`,
`isDisabled`, `isPending`, `isSelected`, `isOpen`/`onOpenChange` …); defaults are **bold**. A look
shadcn lacks is a cva variant inside its file (marked „Ours“ there), never a layer on top. `cn`
(`lib/utils.ts`) is shadcn's: clsx + tailwind-merge, the later of two clashing classes wins.

### shadcn files (`components/ui/*`)

| File                                                                                    | What it is, and what we added                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `button` – `Button`, `LinkButton`, `buttonVariants`                                     | React Aria `Button`/`Link`. `variant` **default** · secondary · outline · ghost · destructive · link; `size` xs 24 · sm 28 · **default 32** · lg 36 · xl 44 (ours: a start screen's main action) · icon 32 · icon-xs 24 · icon-sm 28 · icon-lg 36 · icon-xl 40 (ours: the call's round buttons). Icons are children (`data-icon="inline-start"`/`"inline-end"`; an svg without a `size-*` is 16). Native extras React Aria drops – `title`, `tabIndex`, raw `onKeyDown`/`onPointerDown`/`onMouseDown` (a drag handle's pointer capture survives the press) – via `lib/aria-native.tsx`; presses bubble as from a native button. `aria-pressed` for an on/off tool |
| `link` – `Link`, `InlineButton`, `linkVariants`                                         | Ours, shadcn-style (shadcn's `link` button is a box that never wraps): React Aria `Link` (`href`, client-side through `app/AriaRouter.tsx`) and the same look on a `Button` for an action in text. `variant` **quiet** · underline · inline · mention; `size` **inherit** · xs · sm · body. A full page load (`reloadDocument`) is a plain `<a className={linkVariants()}>`                                                                                                                                                                                                                                                                                       |
| `file-trigger` – `FileTrigger`                                                          | React Aria `FileTrigger` around a `Button`: `accept`, `multiple`, `onFiles(files)` (the same file again counts), `disabled`; opened from a menu or key by `ref.click()` – never an own `<input type="file">`                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `toggle`, `toggle-group`, `tabs`                                                        | shadcn's toggle (`aria-pressed`) and toggle group, tabs (`variant` default · line). App code takes them through `SegmentedControl`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `switch`, `checkbox`, `radio-group` (`RadioGroupCard`), `slider`                        | React Aria `Switch`, `Checkbox` (`isSelected`), `RadioGroup` (cards: a picture or description per choice, its dot at the end), `Slider` – never a native `type="checkbox"`/`"range"`. A switch row: `Field orientation="horizontal"` + `FieldContent` (`FieldLabel`, `FieldDescription`) + `Switch`                                                                                                                                                                                                                                                                                                                                                               |
| `color` – `ColorSwatchPicker`, `ColorArea`, `ColorSlider`, `ColorField` …               | React Aria's colour pickers in shadcn's manner; app code takes them through `ColorSwatches`/`ColorMixer`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `select` – `Select`, `SelectTrigger`, `SelectValue`, `SelectContent`, `SelectItem` …    | Composed at the call site (`<Select value onChange><SelectTrigger size><SelectValue/></SelectTrigger><SelectContent><SelectGroup><SelectItem id>…`). `SelectTrigger` `size` sm 28 · **default 32** · lg 36 (ours), `variant` **default** · bare (ours: a field drawn by its place); `title`, raw `onKeyDown`. Counts as an open menu, opens in fullscreen; `SelectValue` as wide as the widest option                                                                                                                                                                                                                                                             |
| `text-field`, `input`, `input-group`, `textarea`, `field`, `label`                      | `TextField` (React Aria) + `Label` + `Input` + `FieldDescription` + `FieldError` where a field has a label, hint or error; else a bare `Input` (`autoFocus` → `data-autofocus`) or `InputGroup` + `InputGroupAddon` + `InputGroupInput` for icon/trailing. `Textarea` `variant` **default** · bare (ours, a composer draws the box), `autoResize` + `maxHeight` (`hooks/use-auto-resize.ts`). `FieldError` inside a React Aria field shows our text or the browser's; always `role="alert"`                                                                                                                                                                       |
| `number-field` – `NumberField`, `ScrubHandle`                                           | Ours: every number (pt, %, °, cm) as shadcn's `input-group` (React Aria's NumberField takes a number only on Enter/blur): `value`, `onChange`, `min`, `max`, `step`, `bigStep`, `wrap`, `unit`, `mark`, `decimals`, `size` sm · md. Typed, ↑ ↓, wheel, the handle dragged sideways (⇧ ×10, ⌥ ÷10); `hooks/use-scrub.ts`                                                                                                                                                                                                                                                                                                                                           |
| `date-field` (`DateField`, `TimeField`), `date-picker`, `calendar`                      | React Aria's date/time fields in shadcn's input (TT.MM.JJJJ, 24-hour; values via `lib/date-values.ts` `dayValue`/`timeValue`); `DatePicker` + `DatePickerButton` + `DatePickerContent` (shadcn's calendar in its popover, an open menu, fullscreen-aware); `Calendar` picks the picked day again, `isDateMarked` draws a dot. German via the root's `I18nProvider`                                                                                                                                                                                                                                                                                                |
| `dialog`, `alert-dialog`, `sheet`                                                       | React Aria `Modal` in shadcn's look (`isOpen`, `onOpenChange`; `DialogHeader`/`Title`/`Description`/`Footer`, shadcn's close button). The roots use `hooks/use-modal.ts`: Esc only for the modal holding focus (after popovers inside), `data-modal`, `data-autofocus`, counted as open. `sheet` is the panel form (right; bottom on phones)                                                                                                                                                                                                                                                                                                                      |
| `popover` – `Popover`, `PopoverInline`, `PopoverScope`                                  | `Popover` (React Aria, fullscreen container, `data-popover-panel`); `PopoverInline` an in-page panel (`variant` **default** · bare); `PopoverScope` React Aria's overlay + focus scope around a panel of one's own (Esc and a press outside close it, focus in and back). With `hooks/use-popover.ts` (`popoverProps`, `triggerProps` with `onPress` + `aria-expanded`)                                                                                                                                                                                                                                                                                           |
| `dropdown-menu`, `context-menu`                                                         | `DropdownMenu` wraps itself in `MenuLayer` (top layer, a press or right click outside closes, Tab leaves to the next stop after the trigger, fullscreen); `ContextMenu` takes `at` (viewport point). App code mostly through `ActionMenu`                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `tooltip` – `TooltipTrigger`, `Tooltip`                                                 | `<TooltipTrigger [decorative] [isDisabled] [showOnFocus]>{child}<Tooltip placement className="max-w-64">…`: one at a time, 500ms warm-up, hover/focus-visible, press/key/Esc close, `aria-describedby`; **max-w-48**, `max-w-none whitespace-nowrap` for one line                                                                                                                                                                                                                                                                                                                                                                                                 |
| `sonner` – `Toaster`, `showToast`                                                       | One region in `<body>` (top layer: over dialogs and fullscreen); `showToast(text, tone, action)` (`tone` neutral · danger, `action` „Rückgängig“). Mounted once in `app/App.tsx`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `command`                                                                               | shadcn's command on React Aria (Modal + Autocomplete + ListBox); app code through `command-palette`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `list-box`, `tag-group`, `combobox`, `autocomplete-editor`                              | Ours, shadcn-style (no registry file): `ListBox`/`ListBoxItem` (rows `option`, ticked while selected; `ListBoxSection` + `ListBoxHeader`), `TagGroup`/`TagList`/`Tag` (chips, ✕ and ⌫ remove). A field filtering a list: React Aria `Autocomplete` around a `TextField` and the `ListBox` (focus stays in the field, ↵ takes). `AutocompleteEditor`: a rich text editor (Lexical, Tiptap) as an `Autocomplete`'s field                                                                                                                                                                                                                                            |
| `grid-list` – `GridList`, `GridListItem`, `GridListDragHandle`, `GridListDropIndicator` | Ours (React Aria `GridList`, `layout="grid"` for tiles): arrow keys, selection, actions, reorder via React Aria's `useDragAndDrop`; `itemControlProps`/`itemFieldProps`, `SELECT_ID`. A page's lists as the Finder's: `hooks/use-grid-selection.tsx`                                                                                                                                                                                                                                                                                                                                                                                                              |
| `tree` – `Tree`, `TreeItem`, `TreeLink`, `TreeExpandButton`, `TreeCount`                | Ours: React Aria `NavigationTree` in shadcn's sidebar-menu look (`sidebar.tsx`): the side bars' nested links; one Tab stop, ↑ ↓, → ← open/close, ↵ follows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `table`                                                                                 | shadcn's table on React Aria `Table` – a table to read across („Kontakte“), not a list to pick from                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `toolbar` – `Toolbar`, `ToolbarSeparator`                                               | Ours, shadcn-style (no registry file): React Aria `Toolbar` in a `Card` box; `role` **toolbar** · group · `false` (plain pill), `aria-label`; ←/→ (↑/↓ when `flex-col`) between its buttons, not in fields. A page's tool row: `p-1` + 28px `icon-sm` buttons = **36px**                                                                                                                                                                                                                                                                                                                                                                                          |
| `card`, `item`, `empty`, `alert`, `badge`, `kbd`                                        | `Card` (+ `CardHeader`/`Title`/`Description`/`Action`/`Content`; a settings section is a `Card role="region" aria-label`); `Item` rows (`variant` **default** · outline · muted, `size` **default** · sm · xs) in an `ItemGroup`; `Empty` (+ `EmptyHeader`/`Media`/`Title`/`Description`/`Content`); `Alert` (`variant` **default** · destructive · success · warning · info – the tone on the icon; no `role` of its own); `Badge` (`variant` **default** · secondary · destructive · outline · ghost · link · success · warning · info); `Kbd` + `ReturnKey` (nothing while key hints are off)                                                                  |
| `avatar`, `separator`, `spinner`, `progress`, `collapsible`, `button-group`, `sidebar`  | As shipped; `Spinner` is `role="status"` „Lädt“ (size by `size-*`); `Progress` React Aria `ProgressBar` (`value` 0–100, `isIndeterminate`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

### App components (`components/*`)

| File – export                                                                        | Props                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `icon` – `Icon`, `ICON_SIZE`, `iconPx`, `AI_ICON`                                    | Material Symbols Rounded: `name`, `size` (scale step `xs`…`2xl` or px, **24**), `label` (otherwise decorative)                                                                                                                                                                                                                                                                                                                      |
| `segmented-control` – `SegmentedControl`                                             | **The one row of choices** (filters, tabs, segments, grid/list) on shadcn's toggle-group (`mode` **radio**: `radiogroup`) or tabs (`mode` tabs: `tablist`): `segments` (`{ value, label, count?, icon?, lead?, iconOnly?, disabled?, title?, shortcut? }[]`), `value`, `onChange(value)`, `label`; `bare` only in a pill that holds more (`true` a `Toolbar`, `pill` 28), `fill`, `iconOnly`, `size` sm · **md**. Segments **28px** |
| `action-menu` – `ActionMenu`, `ActionContextMenu`, `ActionMenuPopover`, `MenuAction` | The data-driven menu on shadcn's dropdown/context menu: `label`, `actions` (`{ label, icon, onSelect, tone? default · danger, disabled?, title?, divider?, heading? }[]`), trigger `triggerSize` (a `Button` icon size), `triggerVariant`, `triggerText`/`triggerIcon`; the context menu at `at` (`{ x, y }`) with `onClose`                                                                                                        |
| `confirm-dialog` – `ConfirmDialog`                                                   | `alert-dialog` with „Abbrechen“ + action: `open` (**true**), `onClose`, `title`, `description`, `confirmLabel`, `confirmIcon`, `tone` **danger** · primary, `onConfirm`, `form`, `pending`, `confirmDisabled`, `error`, `extraActions`, `cancelLabel`, `placement` **center** · panel                                                                                                                                               |
| `command-palette` – `PaletteDialog`, `PaletteBody`                                   | ⌘K and Cloud's search on `command`: `entries` (`PaletteEntry[]`), `query`/`onQuery`, `pick`, `onModEnter`, `hints`; ↵ runs the picked row, else the first; focus returns after close                                                                                                                                                                                                                                                |
| `page-header` – `PageHeader`                                                         | `title`, `subtitle`, `subtitleSize` sm · body, `back` (`{ to, label? }`), `leading`, `actions`, `truncate`, `align` start · center, `layout` stacked · inline, `titleRow`                                                                                                                                                                                                                                                           |
| `selection-bar` – `SelectionBar`; `selection-marks` – `SelectedMark`, `SelectionBox` | Several picked, one bar (36px, `role="toolbar"`): `count`, `actions` (`MenuAction[]`), `onClear` (Esc), `label`, `backdrop`, `labelClassName`; the tick on a picked tile and the drag box                                                                                                                                                                                                                                           |
| `side-panel` – `SidePanel`, `SidePanelHeader`                                        | The page's side panel (`motion-panel`): `side` left · **right** · bottom, aside props                                                                                                                                                                                                                                                                                                                                               |
| `list-header` – `ListHeader`, `ColumnLabel`                                          | A list's 36px header row with sortable column labels (`sort`: `{ on, reversed, onSort }`)                                                                                                                                                                                                                                                                                                                                           |
| `color-swatches` – `ColorSwatches`; `color-mixer` – `ColorMixer`                     | The swatches: `value`, `onChange(color)`, `colors` (**the six accents**), `label`/`labelledBy`, `swatchLabel`, `swatchTitle`, `disabled`, `size` **28** · 32, `variant` **fill** · dot, `ringOffset`. „Eigene“: `ColorMixer` (`ColorArea` + hue/opacity `ColorSlider` + hex field + pipette): `value`, `onChange(hex)`, `opacity`/`onOpacity`, `trailing`                                                                           |
| `user-avatar` – `UserAvatar`, `AvatarStack`, `AvatarOverflow`                        | On shadcn's avatar: `author`, `size` 16 · 18 · 20 · 24 · 28 · 32 · 36 · 64, `picture`, `ring`, `nativeTitle`; a stack with `max` and a „+n“ chip                                                                                                                                                                                                                                                                                    |
| `ai-button` – `AiButton`                                                             | The AI's round button (`Button` props, `size` icon · **icon-xl**): `name`, `calling`, `working`, `waiting`                                                                                                                                                                                                                                                                                                                          |
| `icon-tile`, `loading-state`, `floating-panel`, `page-strip`, `crop-panel`           | `IconTile` (`size` 32 · 36 · 40 · 56, `tone`, `tint`, `dimmed`); `LoadingState` (spinner centred: `fullPage`, `height`, `padding`, `size`); `FloatingPanel` (`anchor` ref, `side`, `align`: no popover, nothing outside closes it); `PageStrip` (a page preview's pages); `CropPanel` (crop a picture: `image`, `onApply`, `onClose`)                                                                                               |
| `logo` – `Logo`, `LogoMark`; `brand/*`                                               | `withText` (**true**), `onAnimationEnd`; `GoogleMark`, `MicrosoftMark`, `PasskeyMark`                                                                                                                                                                                                                                                                                                                                               |

Hooks (`hooks/*`, kebab-case files): `usePopover`, `useMenuButton`, `useModal`, `useGridSelection` +
`gridSelectionProps`, `useDragSort`, `useFocusLoop`, `useScrub`, `useAutoResize`, `usePickAgain`,
`usePointerSpot`, `useRowMenu`, `useMediaQuery`/`useIsNarrow`, `useCopyToClipboard`, `useDebounced`.
Row helpers (`lib/page-row.ts`): `pageRowClass`, `pageRowsClass`, `rowMarkClass` – one 36px row for
every page's list (mails, agents, files, notes, to-dos, drafts, the trash), its mark 24px.

App chrome lives in `shell/` (not `components/`): `SettingsLayout` (`docTitle`, `title`, `subtitle`,
`leading`, `back`, `actions`, `width` default · wide, `truncate`, `header` app · logo, `toast`), `CenteredLayout` (`docTitle`,
`logoLink`, `headerEnd`) with `CenteredCard` (`icon`, `eyebrow`, `title`, `message`,
`headingLevel`, `density`, `titleId`) and `CenteredMessage`.

### Fields

Two kinds of field, nothing else. **At a page's top**, beside its buttons and button groups: as high
(36 px) and as round (`rounded-control`, 12 like every 36 px button) as they are (`SegmentedControl` md, `Button` lg),
`glass` with the `focus-field` ring – `Composer top`: the to-dos', notes' and areas' fields, and
`AgentComposer top` where one writes to an agent (`Agenten`, „Zuletzt“, an area's agents, Sender's
„Neu“). The page's search (`ViewSearch`, a `TextField`) shows no field there, only its magnifier. **Under a conversation**
(chat, an agent's chat, a mail's reply): the slim 36 px `glass-elevated` composer – Sender's
`Composer` and `AgentComposer` without `top` (`flat`/`inline` where a column would cut its shadow).

### How to pick a control

1. **Does it navigate?** To another route → `LinkButton` (looks like a button) or `Link`
   (looks like text). Anything that _does_ something is a `Button` (React Aria: `onPress`), or
   `InlineButton` in running text.
2. **Text or only an icon?** Visible label → `Button` with the icon as a child
   (`data-icon="inline-start"`). Icon only → `Button size="icon*"` with `aria-label` (and `title`).
3. **Which variant?** One `default` per view (the main action). `outline` beside it on glass,
   `secondary` on cards and in lists, `ghost` for low-emphasis actions („Abbrechen“, rows in a
   panel), `destructive` only for destructive actions – and confirm those with `ConfirmDialog`.
4. **Which size?** Match the row: `lg` / `icon-lg` (36) at a page's top and in dialogs and
   settings, `sm` / `icon-sm` (28) inside a page's 36px `Toolbar` or `SelectionBar`, `default` /
   `icon` (32) in panels, `xs` / `icon-xs` (24) in dense comment rows, `xl` (44) for a start
   screen's main action.
5. **A choice, not an action?** One of a few, always visible → `SegmentedControl`
   (`mode="tabs"` when it switches panels) – every row of choices, grid/list too, so all look
   alike: same pill, segment, picked state, type. No button group of one's own – no `Card`
   around it, no track of its own, no hand-made tab buttons; variants only for meaning (icon,
   count, `sm` in a dense panel, `bare` in a toolbar). The page title's tabs („Alle | Meine |
   Workspace“, the mailboxes: `ScopeTabs`) are a title, not a row of choices. On/off → `Switch`.
   An on/off tool in a toolbar → `Button size="icon-sm" aria-pressed`. A colour →
   `ColorSwatches`. Many options → `Select`.
6. **More actions than fit?** A „…“ → `ActionMenu` (right click: `ActionContextMenu`). Free
   content in a floating panel → `usePopover` + `Popover`, rows as ghost `Button`s. A blocking
   question → `ConfirmDialog`; a form → `Dialog`.
7. **Feedback, not a control?** Inline message → `Alert`; field error → `FieldError`; short
   confirmation → `showToast`; status chip → `Badge`; hover hint → `Tooltip` (or the button's
   `title`).

## 11. File structure (`apps/web/src`)

```
app/            router, App, RouteError, NotFoundPage — only wiring; nothing imports app/
shell/          AppHeader, CenteredMessage, layouts/ (SettingsLayout, CenteredLayout,
                LogoHeader) – app chrome shared by several features
components/     app pieces built from ui/ (SegmentedControl, ConfirmDialog, ActionMenu, Icon …);
                never imports features or shell/
  ui/           shadcn's own files (`npx shadcn add`, aliases in components.json) and
                shadcn-style files of ours straight on React Aria (link, toolbar, list-box …)
  brand/        provider marks (Google, Microsoft, Passkey)
hooks/          generic UI hooks (usePopover, useModal, useGridSelection, useMediaQuery, …)
lib/            pure, app-wide code: utils (cn), aria-native, api-client, api/ (query hooks per domain, one barrel
                api/index.ts), routes (typed URL builders), return-to, format, dom, motion,
                accent, palette, platform, passkeys, generated-avatar, preferences/
styles/         index.css (tokens), token tests, raw-colour allowlist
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

## 12. Guards and migration status

**Migration status: complete.** Every feature folder (`account`, `auth`, `cloud`, `sender`,
`setup`, `workspaces`, …), `app/` and `shell/` uses the tokens and the
components above. There is no pending-migration list any more; new code starts clean.

Exceptions to rule 1 (raw colours) and to literal values (`text-[Npx]`, arbitrary radii,
numeric z-indices, `cubic-bezier(`) are kept to this list, each with its reason:

| File                 | Values                      | Why                                          |
| -------------------- | --------------------------- | -------------------------------------------- |
| `components/brand/*` | brand hex, `text-white`     | Google / Microsoft marks                     |
| `lib/accent.ts`      | `text-black` · `text-white` | `onAccentClass` – the one on-accent decision |
| `lib/palette.ts`     | hex, `rgb(`                 | TS mirror of `@theme`                        |

Never add an entry for something a token or utility can express; add the token here first.
