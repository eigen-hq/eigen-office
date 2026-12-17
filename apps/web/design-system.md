# Eigen Office design system

One source of truth for how the web app looks and how its code is laid out. Tokens live in
`apps/web/src/styles/index.css` (`@theme`), primitives in `apps/web/src/ui/`. If a value or a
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
2. **No hand-rolled controls.** A clickable thing is a `Button`, `IconButton`, `TextLink`,
   `ButtonLink`, `MenuItem`, `SegmentedControl`, `Toggle` or `ColorSwatches`. Surfaces that are
   clickable as a whole (file tiles, thumbnails, pins) stay bespoke but use the state tokens.
3. **Tailwind scale first, tokens second, arbitrary values last.** An arbitrary value
   (`h-[88px]`) is fine for one-off geometry, never for colours, font sizes, radii, z-index or
   easings (exceptions in §12).
4. **`cn` is plain `clsx`** — there is no tailwind-merge. A `className` override only wins by CSS
   order or `!`. Kit components therefore expose props (variant, size, tone) instead of relying
   on callers overriding classes.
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
(`ICON_SIZE`) or px. Defaults: Button 2xs → 16, xs → 14, all other sizes → 18; IconButton
xs/compact → 18, sm/lg → 20, md → 24 (`iconSize` overrides, e.g. 16 for dense rows).

## 9. States

| State    | Ghost / list controls                                                               | Glass / soft controls         | Primary            |
| -------- | ----------------------------------------------------------------------------------- | ----------------------------- | ------------------ |
| Rest     | transparent, `text-fg-muted`                                                        | `glass-control` / `surface-2` | `bg-primary`       |
| Hover    | `bg-hover`, `text-fg`                                                               | `bg-selected`                 | `bg-primary-hover` |
| Selected | `bg-selected`, `text-fg`                                                            | `bg-selected`                 | –                  |
| Open     | `aria-expanded:bg-hover`                                                            | `aria-expanded:bg-selected`   | –                  |
| Disabled | `opacity-40`, no pointer                                                            | `opacity-40`, no pointer      | `opacity-40`       |
| Focus    | global `:focus-visible` outline (`focus`, white 0.7, 2px); fields use `focus-field` |

## 10. Components (`apps/web/src/ui`)

Everything is exported from `@/ui`. Defaults are **bold**. `cn` is plain `clsx` (no class
merging), so pick a size/variant prop instead of overriding classes with `className`.

### Actions

| Component    | Props (variants · sizes)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`     | `variant` **primary** · secondary · soft · ghost · danger; `size` 2xs 20 · xs 24 · segment 28 (in a page's 36 pill: `SelectionBar`) · sm 32 · **md 36** · field 36 (beside a field) · lg 44 · toolbar 36 (panel radius); `tone` **default** · subtle (ghost) · strong · warning (soft); `weight` **medium** · normal; `icon`, `trailingIcon`, `iconSize` (default 16 at 2xs, 14 at xs, 18 otherwise); `loading` (spinner, disabled, `aria-busy`); `expanded` (`aria-expanded` + open fill); `ref`; native button props (`type` defaults to `button`). Class helper: `buttonClasses({ variant, size, tone, weight })` – shadcn `Button` (React Aria `Button`): native props kept (`ui/aria-native.tsx`: `disabled` → `isDisabled`, `onClick` on a pointer's click and on Enter/Space key up with `detail` 0, other props/handlers on the element, presses bubble as from a native button) |
| `ButtonLink` | Router `LinkProps` + `variant` `size` `tone` `weight` `icon` `trailingIcon` `iconSize` – navigation that looks like a `Button` – shadcn `LinkButton` (React Aria `Link`) drawn as the router's `Link`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `IconButton` | `icon`, `label` (required, `aria-label`); `variant` **ghost** · subtle · glass · primary · danger; `size` xs 24 · compact 28 · sm 32 · lg 36 · **md 40** (icon 18 · 18 · 20 · 20 · 24); `shape` **square** · round; `active` (`aria-pressed`, `bg-selected`; a caller's own `aria-pressed` wins); `expanded` (`aria-expanded` only); `title` (defaults to `label`, `false` for none); `iconTone="success"`; `disabledStyle` **fade** (40 %) · dim (`fg-faint`); `iconSize`; `ref`; on a touch screen sizes under md take taps 4px around. Class helper: `iconButtonClasses()` – shadcn `Button` at an icon size, as `Button`                                                                                                                                                                                                                                                             |
| `TextLink`   | Renders a router `Link` for `to`, an `<a>` for `href`, otherwise a `<button>`; `variant` **quiet** · underline · inline · mention; `tone` **subtle** · muted (quiet only); `size` **inherit** · xs · body · sm; `weight` **normal** · medium; `icon`, `trailingIcon`, `iconSize` (**16**). Class helper: `textLinkClasses()` – React Aria `Link`/`Button` in text's look (shadcn has no text link)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `BackLink`   | `to`, `label`, `className` – the arrow link above a page title                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

### Selection

| Component          | Props                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SegmentedControl` | **The one row of choices** (filters, tabs, segments, grid/list): shadcn's `toggle-group` (`mode` **radio**: React Aria `ToggleButtonGroup`, single select → `radiogroup`/`radio`) or `tabs` (`mode` tabs: React Aria `Tabs` → `tablist`/`tab`), both in shadcn's tab-list look (`ui/shadcn/tabs.tsx` `tabsListVariants`/`tabsTriggerClasses`). `segments` (`{ value, label, count?, icon?, lead?, iconOnly?, disabled?, title?, shortcut? }[]`), `value`, `onChange(value)` (also on a pick of the picked), `label` (group name); `bare` only in a pill that holds more (`true` a `Toolbar`, 32; `pill` 28); `fill`, `iconOnly` (label → `aria-label` + `title`), `data-*` (each segment carries `data-segment`). One Tab stop; ←/→/↑/↓/Home/End pick and skip disabled. `size` kept, no difference yet |
| `FilterChip`       | A filter on or off, alone (several in a `role="group"`): shadcn's `toggle` (React Aria `ToggleButton`, `aria-pressed`): `selected`, `onClick`, `children` (string); `icon`, `lead`, `count`, `disabled`, `title`, `shortcut`, `size`, `iconOnly` – never a hand-made row of single choices                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `Toggle`           | shadcn's `switch` (React Aria `Switch`, `role="switch"`) after a label row (`Label htmlFor`; the row clicks it): `checked`, `onChange(checked)`, `label`, `description`, `icon`, `disabled`, `size` sm 24×14 · **md 32×18**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `ColorSwatches`    | React Aria's `ColorSwatchPicker` in shadcn's manner (`ui/shadcn/color.tsx`, a listbox: ←/→ move, Space/↵ pick, a press on the picked one picks again): `value`, `onChange(color)`, `colors` (**the six accents**), `labelledBy` or `label`, `swatchLabel`, `swatchTitle`, `disabled` (wait cursor), `size` **28** · 32; `variant` **fill** (check mark) · dot (pen colour in a tool bar); `ringOffset` canvas · glass-solid (fill default) · placeholder (dot default) · well-dark · scrim                                                                                                                                                                                                                                                                                                              |
| `ColorMixer`       | React Aria's `ColorArea` (saturation × brightness), `ColorSlider` hue and opacity, `ColorField` hex (`HexField`, „Farbe als Hex“, taken at six digits), `PercentField`, pipette: `value`, `onChange(hex)` (every drag step), `opacity` + `onOpacity`, `trailing`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `Select`           | shadcn's select on React Aria (`ui/shadcn/select.tsx`): `value`, `onChange(value)`, `options` (`{ value, label }[]`), `size` sm 28 · **md** 36 · toolbar 36; `bare` + `triggerClassName`/`style` for a field drawn by its place (`PickField`, a PDF's field), `shown` for its own face; `aria-label`/`aria-labelledby`/`id` (a `<label htmlFor>`), `title`, `disabled`, `onKeyDown`, `data-*`. Keys from React Aria: ↑/↓ open and step, ↵/Space pick, Esc, letters (closed too), ←/→ step a closed one; the list counts as an open menu (`useOpenOverlay`), in a modal dialog it opens in it                                                                                                                                                                                                            |

### Menus, popovers, dialogs

| Component                     | Props                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Menu`                        | `label` (trigger name), `actions` (`MenuAction[]`: `label`, `icon`, `onSelect`, `tone` default · danger, `disabled`, `title`), `triggerSize` (IconButton size, **sm**), `triggerVariant` (IconButton variant, **ghost**; `glass` over images), `triggerClassName`, `className` – menu button pattern (Enter/Space/↓ open, ↑/↓/Home/End, Escape/Tab close); the panel is portalled to `<body>` below/above the trigger, so glass cards can't cover it                     |
| `ContextMenu`                 | `label`, `actions`, `at` (`{ x, y }`), `onClose` – the same menu at the pointer, portalled to `<body>`                                                                                                                                                                                                                                                                                                                                                                   |
| `MenuItem`                    | `as` (**button** · `a` · router `Link` · `div` static row); `icon` (icon name or node); `trailing`; `selected` (`bg-surface-2`, `aria-current`); `tone` **default** · danger; `size` **sm** (13px) · md (14px); `inset` 4 (`rounded-control`) · **6** (`rounded-control-sm`); `disabled`, `dimDisabled` (**true**), `focusableWhenDisabled`; `truncate`; hover = `bg-hover`, keyboard focus adds an inset 2px `focus` ring                                               |
| `MenuDivider` `MenuHeading`   | Hairline between groups; uppercase caption above a group (give it an `id` to label the group)                                                                                                                                                                                                                                                                                                                                                                            |
| `usePopover`                  | Options `returnFocus` (**true**), `loopFocus` (**true**), `autoFocus` (**true**), `hasPopup`, `onOpenChange`, `initialOpen` → `{ open, setOpen, toggle, close, wrapperRef, triggerRef, panelRef, panelId, triggerProps, popover, popoverProps }` – spread `popoverProps` onto `PopoverPanel`; behaviour is React Aria's (Escape / press outside close, the topmost first; focus in, round, back to the trigger)                                                          |
| `PopoverPanel`                | shadcn's `Popover` (React Aria) at the trigger (the wrapper, else the trigger), in `<body>`: `popover` (from `usePopover`); `side` **bottom** · top; `align` **start** · end, or `placement` (React Aria's); `offset` sm 4 · **md 8** · lg 12; `matchWidth`; `tone` **elevated** · default · bare; `padding` **none** · sm 4 · md 6 · lg 12; `ref`. `position="none"`: in place, placed by `className`, same behaviour (`PopoverScope`); without `popover` only the look |
| `FloatingPanel`               | `anchor` (ref), `side`, `align`: no popover – nothing outside closes it; portalled to `<body>`, fixed at the anchor, follows scroll and growth (the composer's recorder)                                                                                                                                                                                                                                                                                                 |
| `PopoverScope`                | `popover` – React Aria's overlay + focus scope around a panel of one's own (a side bar's rows, the account panel, a crop panel, a field and its suggestions): Escape and a press outside close it, focus in, round and back; no box of its own                                                                                                                                                                                                                           |
| `Tooltip`                     | `label`, `children`; `side` **top** · bottom; `align` **center** · start · end; `maxWidth` **48** · 64 · none; `showOnFocus` (**true**); `animated` (**true**); `decorative` (`aria-hidden` instead of `role="tooltip"`); `disabled`; `display` **inline-flex** · flex                                                                                                                                                                                                   |
| `Dialog`                      | `open`, `onClose`, `title`, `description`, `children`, `footer`, `className`, `placement` **center** · panel, `role` **dialog** · alertdialog – React Aria Modal in shadcn's look: `dialog` (center), `alert-dialog` (center + alertdialog), `sheet` (panel: right, bottom on phones); Esc last (after popovers inside), a press beside it closes (not on toasts or floating panels), box carries `data-modal` + `data-overlay`                                          |
| `ConfirmDialog`               | `Dialog` as `alertdialog` with ghost „Abbrechen“ + action: `open` (**true**), `onClose`, `title`, `description`, `confirmLabel`, `confirmIcon`, `tone` **danger** · primary, `onConfirm`, `form` (confirm becomes that form's submit), `pending`, `confirmDisabled`, `error` (alert), `extraActions`, `cancelLabel` (**"Abbrechen"**), `children`, `className`, `placement` (danger without form: **panel** = sheet, else center = alert dialog)                         |
| `Toolbar`                     | `label`, `role` **toolbar** · group · `false` (plain pill), `tone` (GlassPanel), div props – `toolbar`: React Aria `Toolbar` (←/→, ↑/↓ when `flex-col`, between its buttons; not in fields, nested groups or with a modifier; Tab as before)                                                                                                                                                                                                                             |
| `ToolbarDivider`              | `size` sm 16 · **md 20**; `tone` **strong** · subtle; `spacing` none · **sm** · md – shadcn `ButtonGroupSeparator` (`role="separator"`)                                                                                                                                                                                                                                                                                                                                  |
| `GlassPanel`                  | shadcn's card as a bare box (no padding, gap or column of its own; the caller lays out its row): `tone` **default** · elevated (same look for now); div props                                                                                                                                                                                                                                                                                                            |
| `Toast` / `useToast`          | shadcn's sonner in one region in `<body>` (manual popover raised per message, `data-react-aria-top-layer`: above modals and fullscreen); `useToast()` → `[null, show]`, `showToast(text, tone, action)`                                                                                                                                                                                                                                                                  |
| `PaletteDialog` `PaletteBody` | ⌘K and Cloud's search: shadcn's `command` on React Aria (Modal + Autocomplete + ListBox, rows `option`): `open`, `onClose`, `label` (dialog name); body `label`, `query`, `onQuery`, `entries` (`PaletteEntry[]`, grouped as they come), `icon`, `pick`, `onModEnter`, `hints`, `children`. ↵ runs the row picked with ↑ ↓, else the first (marked ↵); a pick closes first (focus and selection back), then runs                                                         |

### Layout and content

| Component                                                                                                                                                 | Props                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Section`                                                                                                                                                 | shadcn's card (`role="region"`, heading `CardTitle` level 2, `aside` its `CardAction`, children in `CardContent`): `title`, `id`, `icon`, `description`, `aside`, `asideOnPhones` **right** · below, `tone` **default** · danger, `density` (kept, one spacing for now), `children`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `PageHeader`                                                                                                                                              | `title`, `subtitle`, `subtitleSize` sm · body, `back` (`{ to, label? }`), `leading`, `actions`, `truncate`, `align` start · center, `layout` stacked · inline, `titleRow`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `RowList`                                                                                                                                                 | shadcn's item group (`role="list"`): `variant` **divided** · hover · flush; div props                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `ListRow`                                                                                                                                                 | shadcn's item (`listitem`; `leading` its media, `trailing` its actions): `title`, `leading`, `badge`, `subtitle`, `subtitleTitle`, `trailing`, `actionSlot`; `variant` divided (a rule between rows) · hover · flush; `padding` sm · md · wide · header (shadcn's item sizes); `textGap` none · tight; `size` sm · body; `titleWeight` medium · normal; `titleTone` fg · muted · subtle; `dimmed`; `as` li · div                                                                                                                                                                                                                                                                                                                                                             |
| `ListBox`, `ListBoxItem`, `Autocomplete` (`ui/ListBox.tsx`)                                                                                               | Pick lists (people pickers, address suggestions): shadcn's combobox list and item (React Aria `ListBox`/`ListBoxItem`, rows `option`, ticked while selected). A field filtering them: `Autocomplete` around a `TextField` and the list – ↑ ↓ move the pick, the focus stays in the field, ↵ takes it; the caller filters (`items`), no `filter` of its own                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `AutocompleteEditor` (`ui/AutocompleteEditor.tsx`)                                                                                                        | A rich text editor (Lexical, Tiptap) as an `Autocomplete`'s field, the way React Aria's TokenField takes one: render prop `field` – `ref` and `aria` for the editable element, `onKeyDownCapture` for a wrapper (↑ ↓ ↵ to the `ListBox` while `open`, ⇥ takes as ↵, ↵/⇥ with nothing moved to: the first, Esc `onEscape`; every other key stays the editor's). `list`: the ListBox's ref. The @ list in Sender's composer, the „/“ list of a page                                                                                                                                                                                                                                                                                                                            |
| `TagGroup`, `Tag` (`ui/ListBox.tsx`)                                                                                                                      | Chips in a row (a mail's recipients): React Aria `TagGroup` with shadcn's combobox chips; `label`, `items` (`{ id }`), `onRemove(keys)`; `Tag` `id`, `textValue`, `removeLabel` (its ✕), `className`. ←/→ between chips, ⌫/Entf removes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `Table` … `TableCell` (`ui/Table.tsx`)                                                                                                                    | A table to read across („Kontakte“): shadcn's table on React Aria `Table` (`TableHeader` + `TableHead` (one `isRowHeader`), `TableBody` `items`, `TableRow` `id`, `TableCell`); arrow keys between rows and cells. Not for lists one picks from or opens rows of                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `GridList`, `GridListItem`, `GridListDragHandle`, `GridListDropIndicator`, `useDragAndDrop`, `useGridSelection`, `gridSelectionProps` (`ui/GridList.tsx`) | Rows or tiles with arrow keys, selection, actions and dragging – React Aria GridList (`layout="grid"` for tiles); reorder via `useDragAndDrop` with `renderDropIndicator` → `GridListDropIndicator`; handle `GridListDragHandle` (`slot="drag"`), or the whole item with `GridListItem` `dragLabel` (a hidden drag button for keys). A page's lists as the Finder's (Cloud's files): `useGridSelection(ids, container, scroller)` – one set over all its lists, ⌘A/Esc where no list has the focus, a box over empty space (items carry `SELECT_ID`), `selected`/`selectedIds`/`clear` for the `SelectionBar` and ⌫; each list spreads `gridSelectionProps(selection, ids)` – a click picks, ⌘/⇧-click adds, a double click or Enter is `onAction`                           |
| `Tree`, `TreeItem`, `TreeLink`, `TreeExpandButton`, `TreeCount` (`ui/Tree.tsx`)                                                                           | A side bar's links, nested (Cloud's and Sender's bar: places, pins, areas under areas, chats): React Aria `NavigationTree` in shadcn's sidebar menu look (`ui/shadcn/sidebar.tsx`, no hover). `selectedRoute` (the current row's `href`, `aria-current`), `expandedKeys`/`onExpandedChange`; `TreeItem` `id`, `href`, `textValue`, `row` (node or by state: `isCurrent`, `isExpanded`, `hasChildItems`), `className` (by state), the rows under it as children; `TreeLink` the row's link, `TreeExpandButton` (`slot="chevron"`), `TreeCount`. One Tab stop, ↑ ↓ rows, → ← open/close, ↵ follows; links client-side through React Aria's `RouterProvider` (`app/AriaRouter`). Drops, menus, fields: on an element of the row's own (React Aria passes no drag or key events) |
| `pageRowClass`, `pageRowsClass`, `rowMarkClass`                                                                                                           | One row for every page's list – mails, agents, files, notes, to-dos, drafts, the trash: 36 px as the side bar's rows, 2 px apart; inset `PAGE_ROW_INSET` (mark 6 px from the edge, menu 4 px); its mark in `rowMarkClass` (24 px: a 24 px picture or a 20 px icon), `gap-3` to the title, columns on the right, its menu `compact`. Rows led by words, not a mark (`plain` notes, to-dos' „#12“): `PLAIN_ROW_INSET`, 10 px as the head's words. `ListHeader` takes the same inset; `ColumnLabel afterMark` puts the first column's name over the titles.                                                                                                                                                                                                                     |
| `IconTile`                                                                                                                                                | `children`, `size` 32 · 36 · 40 · 56; `tone` muted · fg · inherit · danger; `tint` surface-1 · hover; `dimmed`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `Notice`                                                                                                                                                  | shadcn's alert (`danger` its `destructive`; the tone colours the icon): `tone` info · success · warning · danger · neutral; `variant` glass · tinted · plain (shadcn's box for now) · inline (no box); `size` (kept); `title`, `icon` (name or `false`; a tone default otherwise), `onDismiss` + `dismissLabel` (its action), `footer`, `role` alert · status (none unless given)                                                                                                                                                                                                                                                                                                                                                                                            |
| `EmptyState`                                                                                                                                              | shadcn's empty (title `role="heading"`): `title`, `message`, `action`, `illustration`, `size` md · lg, `headingLevel` 1 · 2 · 3                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `LoadingState`                                                                                                                                            | shadcn's spinner centred: `fullPage`, `height` full · screen, `padding` sm · md · lg, `size` (spinner px)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `ErrorText`                                                                                                                                               | shadcn's field-error text (`text-destructive`), a line not a box: `size` **body** · xs; `p` props                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `Divider`                                                                                                                                                 | shadcn's separator (React Aria `Separator`): `label` (e.g. "oder"; without it a `role="separator"` hairline), `labelPosition` **center** · start, `aria-hidden`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `Badge`                                                                                                                                                   | shadcn's badge (`neutral` its secondary, `danger` its destructive, the others tinted alike): `tone` **neutral** · success · warning · info · danger · powerpoint · overlay (dark scrim); `iconOnly` (24px square); span props                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `Avatar`                                                                                                                                                  | shadcn's avatar (round; image, initials as fallback, the Google Slides mark as its badge): `author`, `size` 16 · 18 · 20 · 24 · 28 · 32 · 36 · 64, `source`, `nativeTitle`, `picture`, `ring`, `children`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `AvatarStack`                                                                                                                                             | shadcn's avatar group: `authors`, `max`, `size`, `interactive` (names in a `Tooltip`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `AvatarOverflow`                                                                                                                                          | shadcn's avatar group count – the "+n" chip: `count`, `size`, `title`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

App chrome lives in `shell/` (not `ui/`): `SettingsLayout` (`docTitle`, `title`, `subtitle`,
`leading`, `back`, `actions`, `width` default · wide, `truncate`, `header` app · logo, `toast`), `CenteredLayout` (`docTitle`,
`logoLink`, `headerEnd`) with `CenteredCard` (`icon`, `eyebrow`, `title`, `message`,
`headingLevel`, `density`, `titleId`) and `CenteredMessage`.

### Inputs, misc, hooks

Two kinds of field, nothing else. **At a page's top**, beside its buttons and button groups: as high
(36 px) and as round (`rounded-control`, 12 like every 36 px button) as they are (`SegmentedControl` md, `Button` toolbar), `glass`
with the `focus-field` ring – `Composer top`: the to-dos', notes' and areas' fields, and
`AgentComposer top` where one writes to an agent (`Agenten`, „Zuletzt“, an area's agents, Sender's
„Neu“). The page's search (`ViewSearch`, a `TextField`) shows no field there, only its magnifier. **Under a conversation**
(chat, an agent's chat, a mail's reply): the slim 36 px `glass-elevated` composer – Sender's
`Composer` and `AgentComposer` without `top` (`flat`/`inline` where a column would cut its shadow).

| Component                 | Props                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TextField`               | shadcn's `input` (with `icon`/`trailing`: `input-group`) in React Aria's `TextField` (label, hint, error wired): `label`, `icon`, `error`, `hint`, `trailing`, `size` **md 32** · lg 36, `fieldClassName`, `inputClassName`, `ref` (the input); input props as on `<input>` (`onChange(event)`); `autoFocus` → `data-autofocus` for `Dialog`                                                                         |
| `DateField`               | React Aria's date field in shadcn's input (`ui/shadcn/date-field.tsx`): the day typed in its parts (TT.MM.JJJJ), `value`/`onChange` as `2026-11-25` (`''` cleared), `label` or `aria-label`, `hint`, `error`, `min`, `required`, `disabled`, `autoFocus`, `onBlur` (focus left all parts), `onKeyDown`                                                                                                               |
| `DatePicker`              | `DateField` with a calendar button: the month (shadcn's calendar) in shadcn's popover, an open menu (`useOpenOverlay`); same props                                                                                                                                                                                                                                                                                   |
| `TimeField`               | React Aria's time field in shadcn's input, 24-hour clock: `value`/`onChange` as `09:30` (`''` cleared); `DateField`'s other props                                                                                                                                                                                                                                                                                    |
| `Calendar`                | shadcn's calendar on React Aria (`ui/shadcn/calendar.tsx`), every small month to pick a day from: `value` (`2026-11-25` or `null`), `onPick(day)` (also the picked day again), `marked` (a dot under a day), `min`, `label`, `fill` (as wide as its place). German via the root's `I18nProvider` (`App.tsx`)                                                                                                         |
| `NumberField`             | Every number (pt, %, °, cm), drawn as shadcn's `input-group` (not React Aria's NumberField: that takes a number only on Enter/blur): `value`, `onChange`, `min`, `max`, `step`, `bigStep`, `wrap`, `unit`, `mark` (handle letter), `decimals`, `size` sm · md. Typed, ↑ ↓, wheel while hovered, its handle dragged sideways (⇧ ×10, ⌥ ÷10) like Figma; `useScrub` + `ScrubHandle` for a field of its own (font size) |
| `AutosizeTextarea`        | shadcn's `textarea` (React Aria `TextArea`), grows to `maxHeight`: `value`, `maxHeight`, `bare` (default: no box – a composer draws it; `false` shadcn's box), `ref`; textarea props                                                                                                                                                                                                                                 |
| `Checkbox`                | shadcn's `checkbox` (React Aria `Checkbox`): `checked`, `onChange(checked)`, `disabled`, `id` for a `<label htmlFor>` beside it, aria labels – never a native `type="checkbox"`                                                                                                                                                                                                                                      |
| `RadioGroup`, `RadioCard` | shadcn's `radio-group` (React Aria `RadioGroup`/`Radio`): one of a few choices drawn as cards (shadcn's choice card, its dot at the end) – a picture or a description per choice, where a `SegmentedControl` is too small. `value`, `onChange(value)`, `readOnly` (shows the pick, stays focusable), `aria-label`; ←/→/↑/↓ pick                                                                                      |
| `FileTrigger`             | React Aria's `FileTrigger` around a kit `Button`/`IconButton`: its press opens the file picker (React Aria's own hidden input) – never an own `<input type="file">`. `accept` (MIME types), `multiple`, `onFiles(files)` (never empty; the same file again counts), `disabled` (no picker, the button stays focusable). Opened from a menu item or a shortcut: no child, `ref` (its input) `.click()`                |
| `Slider`                  | shadcn's `slider` (React Aria `Slider`), one thumb: `label` (read out), `value`, `onChange` (each move), `min`, `max`, `step`, `disabled` – never a native `type="range"`; `BareSlider`, `BareSliderTrack`, `BareSliderThumb`: React Aria's parts without shadcn's look, for thumbs drawn over a picture of their own (a video's timeline: start, end, playhead)                                                     |
| `Icon`                    | `name`, `size` (scale step `xs`…`2xl` or px, **24**), `label` (otherwise decorative); `ICON_SIZE`, `iconPx()`                                                                                                                                                                                                                                                                                                        |
| `Spinner`                 | shadcn's spinner (spins): `size` (scale step or px, **20**), `label` (**"Lädt"**, `role="status"`)                                                                                                                                                                                                                                                                                                                   |
| `ProgressBar`             | shadcn's progress on React Aria's `ProgressBar`: `value` (0–1, `null` = indeterminate: the full bar), `label`                                                                                                                                                                                                                                                                                                        |
| `Legend`                  | `items` (`{ key, label, value, color }`), `label`, `size` sm · **md** – dot, name, value under a chart                                                                                                                                                                                                                                                                                                               |
| `Kbd` `ReturnKey`         | shadcn's kbd (React Aria `Keyboard`); the ↵ glyph                                                                                                                                                                                                                                                                                                                                                                    |
| `Logo`                    | `withText` (**true**), `onAnimationEnd`                                                                                                                                                                                                                                                                                                                                                                              |
| `brand/*`                 | `MicrosoftMark` `GoogleMark` `PasskeyMark`                                                                                                                                                                                                                                                                                                                                                                           |
| `hooks/*`                 | `usePopover` `useToast` `useMediaQuery` `useIsNarrow` `useCopyToClipboard`                                                                                                                                                                                                                                                                                                                                           |

### How to pick a control

1. **Does it navigate?** To another route → `ButtonLink` (looks like a button) or `TextLink to`
   (looks like text); out of the app → `TextLink href`. Anything that _does_ something is a
   `<button>`: `Button`, `IconButton`, or `TextLink` without `to`/`href`.
2. **Text or only an icon?** Visible label → `Button`. Icon only → `IconButton` (its `label`
   is required). A quiet action inside running text or a comment row ("Aufklappen") →
   `TextLink`, or `Button variant="ghost" size="2xs"`/`"xs"`.
3. **Which `Button` variant?** One `primary` per view (the main action). `secondary` on glass
   next to it, `soft` on cards and in lists, `ghost` for low-emphasis actions ("Abbrechen"),
   `danger` only for destructive actions – and confirm those with `ConfirmDialog`.
4. **Which size?** Match the row: `toolbar` / `IconButton md` in floating pills (40), `sm` /
   `IconButton sm` inside a `Toolbar` (32), `segment` / `IconButton compact` in a page's 36 pill
   (`SelectionBar`, in the filters' place and as tall), `field` next to a `TextField` (40), `md`
   in dialogs and settings (36), `xs` / `2xs` in dense comment rows.
5. **A choice, not an action?** One of a few, always visible → `SegmentedControl`
   (`mode="tabs"` when it switches panels) – every row of choices, grid/list too, so all look
   alike: same pill, segment, picked state, type. No button group of one's own – no `GlassPanel`
   around it, no track of its own, no hand-made tab buttons; variants only for meaning (icon,
   count, `sm` in a dense panel, `bare` in a toolbar). The page title's tabs („Alle | Meine |
   Workspace“, the mailboxes: `ScopeTabs`) are a title, not a row of choices. On/off → `Toggle`.
   An on/off tool in a toolbar → `IconButton active`. A
   colour → `ColorSwatches`. Many options → `Select`.
6. **More actions than fit?** A "…" → `Menu` (right click: `ContextMenu`). Free content in a
   floating panel → `usePopover` + `PopoverPanel` with `MenuItem` rows. A blocking question →
   `ConfirmDialog`; a form → `Dialog`.
7. **Feedback, not a control?** Inline message → `Notice`; field error → `TextField error` or
   `ErrorText`; short confirmation → `useToast`; status chip → `Badge`; hover hint → `Tooltip`
   (or the `IconButton` `title`).

## 11. File structure (`apps/web/src`)

```
app/            router, App, RouteError, NotFoundPage — only wiring; nothing imports app/
shell/          AppHeader, CenteredMessage, layouts/ (SettingsLayout, CenteredLayout,
                LogoHeader) – app chrome shared by several features
ui/             design-system primitives; never imports features or shell/
  brand/        provider and app marks (Google, Microsoft, Passkey, Google Slides)
  hooks/        generic UI hooks (usePopover, useToast, useCopyToClipboard, useMediaQuery,
                useDebounced)
lib/            pure, app-wide code: api-client, api/ (query hooks per domain, one barrel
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
  router, no `@/app` from features, shell, ui or lib, and no features or shell from ui or lib.
- `lib/` holds pure functions and stores; `use*` hooks live in `hooks/`.
- Tests sit next to the module (`foo.ts` → `foo.test.ts`); component tests are `*.test.tsx`
  and run in happy-dom.

## 12. Guards and migration status

**Migration status: complete.** Every feature folder (`account`, `auth`, `cloud`, `sender`,
`setup`, `workspaces`, …), `app/` and `shell/` uses the tokens and kit
components above. There is no pending-migration list any more; new code starts clean.

Exceptions to rule 1 (raw colours) and to literal values (`text-[Npx]`, arbitrary radii,
numeric z-indices, `cubic-bezier(`) are kept to this list, each with its reason:

| File             | Values                      | Why                                          |
| ---------------- | --------------------------- | -------------------------------------------- |
| `ui/brand/*`     | brand hex, `text-white`     | Google / Microsoft / Google Slides marks     |
| `lib/accent.ts`  | `text-black` · `text-white` | `onAccentClass` – the one on-accent decision |
| `lib/palette.ts` | hex, `rgb(`                 | TS mirror of `@theme`                        |

Never add an entry for something a token or utility can express; add the token here first.
