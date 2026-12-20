# Plan: React Aria Components unter den eigenen ui-Komponenten

> **Endstand 2026-12-18 – dieser Plan ist erledigt und überholt.** Der Nutzer hat sich gegen die
> `ui/`-Fassaden entschieden („clean“, ohne Hüllen, shadcns Namen): `apps/web/src/ui/` gibt es nicht
> mehr. shadcns eigene Dateien (aria-nova, auf React Aria) liegen in `apps/web/src/components/ui/`
> und werden direkt importiert (`@/components/ui/button`), mit shadcns Varianten und Größen und
> React Arias Props (`onPress`, `isDisabled` …); was shadcn fehlt, steht als shadcn-artige Datei
> daneben (`link`, `toolbar`, `list-box`, `tree`, `grid-list` …). Zusammengesetzte Teile
> (`SegmentedControl`, `ConfirmDialog`, `ActionMenu` …) liegen in `components/`, Icons sind Phosphor regular (`@phosphor-icons/react`, vorher Tabler, davor lucide), Verhalten
> in `hooks/`, Hilfen in `lib/` (`lib/aria-native.tsx`, `lib/utils.ts`). Aktuelle Übersicht:
> [`apps/web/design-system.md`](../apps/web/design-system.md) §10. Der Text unten ist der
> Stand vom 2026-12-17 und nennt Pfade, die es nicht mehr gibt.

Stand 2026-12-17. Frage: shadcn, Radix, Base UI oder React Aria unter `apps/web/src/ui/` legen,
damit Barrierefreiheit (Fokus, Tastatur, Rollen, Schließen) nicht mehr selbst gebaut wird? Das
Aussehen (Glas, Vorlagen-Farben, Animationen) und die Props bleiben in jedem Fall unsere.

## Entscheidung: React Aria Components – nach dem Zielbild, nicht dem Bestand

Entschieden nach dem, was eine Büro-Suite braucht, nicht danach, was der heutige Code zulässt
(der Nutzer, 2026-12-17). Die Verträge unten (`dialog[open]`-Proben u. a.) sind Notlösungen,
die beim Umstieg ohnehin durch richtigen Zustand ersetzt werden.

- **shadcn auf React Aria** (Nachtrag, der Nutzer am selben Tag: „versuch alles erstmal auf die
  base components zu ändern“, Basis „shadcn auf React Aria“): shadcns Komponenten (Preset Nova,
  `components.json`, Dateien unter `ui/shadcn/`) mit **shadcns Standard-Look** – Farben, Radien,
  Abstände wie geliefert. Unsere Abstände, Radien, Glas besprechen wir erst danach. Die
  `ui/`-Fassaden behalten Namen und Props. Icons: eine Familie, Material Symbols Rounded als
  Umriss (`ui/icon-symbols.ts`) – seit 2026-12-19 ersetzt durch shadcns lucide.
- **Nicht Base UI.** Modern und schlank, für eine schlichte App die richtige Wahl. Aber ihm fehlt,
  was diese App ausmacht: kein Kalender/Datumsfeld, keine Farbauswahl, kein Baum, keine Tabelle,
  kein Drag & Drop für Sammlungen.
- **Nicht Radix.** Gleiche Lücken, für neue Arbeit nicht mehr erste Wahl.
- **React Aria Components** (Adobe) deckt das Ganze: Menü mit Untermenüs, Dialog/Modal, Popover,
  Tooltip, Select/ComboBox, Tabs, RadioGroup/ToggleButtonGroup, Toolbar, **Calendar/DatePicker,
  ColorPicker/ColorArea/ColorSwatchPicker, GridList/Table/Tree mit Mehrfachauswahl und
  Tastatur, Drag & Drop in und zwischen Sammlungen, Virtualizer**. Die gründlichste
  Barrierefreiheit, auch mit mobilen Screenreadern, und deutsche Datums-/Zahlformate von Haus aus.
  Ungestylt, Zustände als `data-*`-Attribute – passt zu Tailwind und unseren Tokens.

Was die App davon braucht (Dateien unter `features/`): Kalender (Monatsraster, Datumsfelder),
Farben 18, Drag & Drop 50, Kacheln/Listen mit Auswahl 14, Werkzeugleisten (FormatBar). Das
alles ist heute selbst gebaut.

**Zielbild:** `ui/` bleibt unsere Schicht – gleiche Namen, vorerst shadcns Look –,
aber jede Überlagerung, jede Auswahl-Sammlung und jedes Eingabe-Steuerelement ist darin eine
gestylte React-Aria-Komponente. Kein eigener Fokus-/Tastatur-/Dismiss-Code mehr (`useDismiss`,
`useFocusLoop`, `tabStep`, eigene `menu-position`-Rechnung). Was offen ist, fragt man einen
Zustand, nicht das DOM.

## Bestandsaufnahme (`apps/web/src/ui/`)

Alles ist von Hand gebaut, 51 Komponenten. Was die Überlagerungen heute können:

| Komponente | Kann schon | Fehlt (WAI-ARIA) | Eigenes, das bleiben muss |
|---|---|---|---|
| `Menu` | `menu`/`menuitem`, roving tabIndex, ↑↓ mit Umlauf, Home/End, Tab schließt, Esc/außen, Fokus zurück | Typeahead, Untermenüs | Portal in `fullscreenElement`, eigene Platzierung (`menu-position.ts`), `data-floating-menu` |
| `ContextMenu` | gesteuert über `at:{x,y}`, im Fenster gehalten, schließt bei Scroll | wie Menu | `useRowMenu`: langes Drücken, ⇧F10/Menütaste, ⇧-Rechtsklick = Browser-Menü |
| `usePopover`/`PopoverPanel`/`FloatingPanel` | `aria-expanded/controls/haspopup`, Esc-Stapel (`useDismiss`), Tab-Kreis-Stapel (`useFocusLoop`) | kein Anfangsfokus | Panel **nicht** portaliert (bleibt in der Seite), `keepInView`, Portal in Dialog/Top-Layer |
| `Tooltip` | zeigt bei Hover **und** Tastaturfokus, `role="tooltip"` | Auslöser ohne `aria-describedby`, kein Esc (WCAG 1.4.13), keine Kollision | Wrapper kann selbst die Box sein |
| `Dialog` | natives `<dialog>`+`showModal()`, Top-Layer, Fokus-Kreis, Fokus zurück, `data-autofocus`, Backdrop nur bei Klick dort begonnen | – | `placement="panel"` |
| `ConfirmDialog` | über `Dialog`, Fehler `role="alert"` | kein `role="alertdialog"` | `pending`, `extraActions` |
| `Select` | Fokus bleibt auf Knopf + `aria-activedescendant`, Pfeile/Home/End/Bild, Typeahead, Buchstaben wählen geschlossen | – (gut) | so breit wie das längste Label, öffnet im offenen `<dialog>` |
| `SidePanel` | `<aside tabIndex=-1>` | – (Aufrufer regeln Esc) | Schließ-Animation per Klon, `data-side-panel`, Seite weicht aus |
| `Toast` | `role="status"`, `aria-live` | Pause bei Hover/Fokus | Top-Layer (über Dialog-Backdrop) |
| `SegmentedControl` | `radiogroup`/`radio` bzw. `tablist`/`tab`, roving, Pfeile, Home/End | Tabs ohne `aria-controls`/tabpanel | Morph-Animation, feste Breite |

## Verträge, die beim Umstieg durch Zustand ersetzt werden

| Vertrag | Dateien außerhalb `ui/` |
|---|---|
| `dialog[open]` als Probe (Kürzel-Wächter, Select) | 22 |
| `closest('dialog…')` | 13 |
| `role="menu"` als Probe (`dialog[open], [role="menu"]`) | 23 |
| `data-popover-panel` (gesetzt und gelesen, auch CSS) | 11 |
| `data-cloud-panel` | 14 |
| `data-side-panel` | 3 |

Nutzung der Komponenten (Dateien): ConfirmDialog 49, Menu 44, ContextMenu 38,
SegmentedControl 37, `usePopover` 27, Select 26, SidePanel 17, Dialog 16, Tooltip 16.

e2e (`e2e/specs`, 14 Dateien) fragt nach Rollen: `radio` 27, `menuitem` 20, `tab` 8,
`combobox` 7, `option` 7, `dialog` 5, `listbox` 4. Diese Rollen müssen nach jedem Schritt gleich
bleiben – dann sichern die Specs ihn ab.

## Die drei Kandidaten (Stand Ende 2026)

| | Radix | Base UI | React Aria Components |
|---|---|---|---|
| Stand | gepflegt, für Neues nicht mehr erste Wahl | 1.0 seit Dez. 2025, shadcn-Standard seit Juli 2026 | stabil seit 2023, Adobe-Produkte darauf, shadcn-Basis seit Juli 2026 |
| Überlagerungen, Menü, Select, Tabs | ja | ja | ja |
| Kalender, Datumsfeld | nein | nein | **ja** |
| Farbauswahl | nein | nein | **ja** |
| Baum, Tabelle, GridList mit Auswahl | nein | nein | **ja** |
| Drag & Drop in Sammlungen | nein | nein | **ja** |
| Barrierefreiheit | gut | gut | **am gründlichsten** (auch mobil) |
| Kosten | – | schlank | größer, ausführlichere API |

## Weg dahin

Schrittweise, jede Komponente ein eigener Commit, die Props bleiben wo möglich, `bun run e2e`
vor und nach. Die Rollen, nach denen e2e fragt (`menuitem`, `radio`, `option` …), liefert React
Aria ebenso.

| Schritt | Was | Wofür |
|---|---|---|
| 1 | Paket `react-aria-components` (mit Zustimmung). Ein Zustand „was ist offen“ (Context/Store) ersetzt die DOM-Proben `dialog[open]`, `[role="menu"]`, `closest('dialog')` (rund 60 Stellen) | Grundlage für alles Weitere |
| 2 | `Dialog`, `ConfirmDialog` (als `alertdialog`), `Toast` → Modal/Dialog, Toast-Region | Fokus, Scroll-Sperre, Stapel |
| 3 | `Menu`, `ContextMenu` → Menu/MenuTrigger (Kontextmenü über virtuellen Anker), `useRowMenu` darauf | Typeahead, Untermenüs; 82 Dateien |
| 4 | `Tooltip`, `Popover`/`usePopover`/`FloatingPanel` → Tooltip, Popover, DialogTrigger; `useDismiss`, `useFocusLoop` fallen weg | ein Dismiss- und Fokusmodell |
| 5 | `Select` → Select/ComboBox; `SegmentedControl` → ToggleButtonGroup/RadioGroup bzw. Tabs | Eingaben einheitlich |
| 6 | Sammlungen: Dateien-Kacheln/-Liste, Aufgaben, Mails → GridList/Table mit Auswahl und Drag & Drop; Ordner → Tree | eigene Auswahl- und DnD-Logik weg |
| 7 | Kalender → Calendar/RangeCalendar, Datumsfelder → DatePicker; Farben → ColorPicker/ColorSwatchPicker; FormatBar → Toolbar | Datum und Farbe barrierefrei |

Stand der Umsetzung: Schritt 1 fertig (`lib/overlays.ts`). Button, IconButton, SegmentedControl,
TextField, Toggle, Badge, Kbd, Divider tragen shadcns Klassen, sind aber noch unsere Bauteile
(nur umgefärbt); Tooltip, Select, Menü, Popover, Toast werden auf React Aria bzw. sonner
umgestellt. Der Dialog kommt zuletzt: solange er ein natives `<dialog>` (oberste Ebene, Rest
inert) ist, portalen React-Aria-Overlays in ihn (`UNSTABLE_portalContainer`).

Bleiben eigen, weil sie Gestaltung sind und kein Verhalten: `SidePanel` (Seite weicht aus,
Schließ-Animation), die Panels in der Seite selbst (in einem React-Aria-Popover ohne Portal bzw.
als nicht-modaler Dialog prüfen), Glas, Morph-Animation.

Größenordnung: Schritte 1–5 einige Tage bis zwei Wochen, 6–7 je nach Sammlung mehrere Tage.
Schritt 6 bringt am meisten (Auswahl und Drag & Drop sind der größte selbst gebaute Teil).

Quellen: [Base UI v1](https://base-ui.com/react/overview/releases/v1-0-0.md),
[shadcn: Base UI Standard](https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default),
[shadcn: React Aria](https://ui.shadcn.com/docs/changelog/2026-07-react-aria),
[InfoQ: Base UI v1](https://www.infoq.com/news/2026/02/baseui-v1-accessible). Verhalten im Einzelnen
(Toast-Stand, Popover ohne Portal, Kontextmenü-Anker) vor jedem Schritt an der React-Aria-Doku prüfen.

## Stand 2026-12-17 (abends)

- main ist auf Cloud und Sender reduziert; der Gesamtstand liegt auf Branch `new-product`.
- Das Kit rendert shadcn-Komponenten auf React Aria: Button/IconButton/Links/Toolbar, Felder,
  Switch/Checkbox/Radio/Slider, SegmentedControl (ToggleGroup/Tabs), Select, Menu, Popover, Tooltip,
  Toast (sonner), Dialog/AlertDialog/Sheet, Palette (Command), Avatar/Badge/Alert/Empty/Card/Item,
  Spinner/Progress, Calendar/DateField/DatePicker/TimeField, Farbwahl, ListBox/Autocomplete/TagGroup,
  Table, GridList mit Drag & Drop.
- Runde 4: alle Listen mit Auswahl auf `GridList` (Finder-Verhalten: Klick wählt, Doppelklick/Enter
  öffnet, Mails und Aufgaben öffnen daneben), Picker auf `ListBox`/`Select`, @-Liste und „/“-Menü auf
  `Autocomplete` + `ListBox` (`AutocompleteEditor`), Seitenleiste auf `NavigationTree` (`ui/Tree.tsx`) mit
  React Arias `RouterProvider`. `collection-selection` und `multi-select` sind gelöscht.
- Bleibt eigen, weil keine Bibliothek es hat: Rahmenauswahl (`marquee-select`), Ablegen auf die
  Seitenleiste (`useRowDrop`, `NavigationTree` hat kein Drag & Drop), Monats-/Wochenraster im Kalender.
