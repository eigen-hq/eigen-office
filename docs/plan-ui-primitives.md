# Plan: Eine Bibliothek unter die eigenen ui-Komponenten?

Stand 2026-12-17. Frage: shadcn, Radix, Base UI oder React Aria unter `apps/web/src/ui/` legen,
damit Barrierefreiheit (Fokus, Tastatur, Rollen, Schließen) nicht mehr selbst gebaut wird? Das
Aussehen (Glas, Vorlagen-Farben, Animationen) und die Props bleiben in jedem Fall unsere.

## Ergebnis vorweg

- **Kein shadcn.** Es liefert Vorlagen zum Kopieren, die wir sofort auf unseren Look umbauen
  würden. Der Gewinn liegt in der Schicht darunter.
- **Keine Komponenten-Bibliothek (Radix, Base UI) als Ersatz.** Beide bauen Dialoge als
  portalierte `div role="dialog"`. Bei uns ist der Dialog ein natives `<dialog>` in der Top-Layer,
  und daran hängen viele Stellen (siehe Verträge). Ein Umstieg müsste alle auf einmal umstellen.
- **Empfehlung: React-Aria-Hooks (`react-aria`) gezielt in unsere Komponenten**, dort wo die
  Lücken liegen (Menü, Kontextmenü, Tooltip, Select prüfen). Hooks bringen Verhalten und
  ARIA, kein Markup: native `<dialog>`, Top-Layer, `role="menu"` und unsere Positionierung bleiben.
- **Kleine Lücken zuerst ohne Bibliothek schließen** (Schritt 0) – das bringt am meisten pro Stunde.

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

## Verträge, an denen ein Umstieg hängt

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

| | Radix | Base UI | React Aria |
|---|---|---|---|
| Stand | gepflegt, nicht abgekündigt; für neue Projekte nicht mehr erste Wahl | 1.0 seit Dez. 2025, festes Team (Radix-/MUI-Leute), shadcn-Standard seit Juli 2026 | stabil seit 2023, Adobe-Produkte darauf, shadcn-Basis seit Juli 2026 |
| Form | Komponenten | Komponenten (render props) | **Hooks** (`react-aria`) und Komponenten (`react-aria-components`) |
| Dialog | portaliertes `div` | portaliertes `div` | Hook auf beliebigem Element – auch unserem `<dialog>` |
| Passt zu uns | schlecht (Dialog-/Top-Layer-Vertrag) | schlecht (gleicher Grund) | **gut**: Verhalten in unsere Komponenten, Markup bleibt |
| Stärke | verbreitet | modern, schlank | gründlichste Barrierefreiheit (auch mobile Screenreader), Datum/Farbe |

Zu prüfen beim ersten Spike: Ob `useSelect` den Fokus auf dem Knopf lässt (bei uns gewollt) oder in
die Liste schiebt; ob `useMenu` mit eigener Positionierung und Portal-Ziel ohne Umbau geht.

## Reihenfolge

| Schritt | Was | Aufwand | Risiko | Abgesichert durch |
|---|---|---|---|---|
| 0 | Ohne Bibliothek: Tooltip `aria-describedby` + Esc; ConfirmDialog `role="alertdialog"`; Toast pausiert bei Hover/Fokus; Tabs `aria-controls` | ½–1 Tag | klein | e2e `dialog`, `tab`; Unit-Tests |
| 1 | Spike: `react-aria` `useMenuTrigger`/`useMenu` hinter `Menu`, Props und `role="menu"` gleich, eigene Platzierung bleibt. Bringt Typeahead | 1–2 Tage | mittel | e2e `menuitem` (20) |
| 2 | `ContextMenu` auf `useMenu` (ohne Trigger), `useRowMenu` bleibt | 1 Tag | mittel | e2e `menuitem`, Kontextmenü-Specs |
| 3 | `Tooltip` auf `useTooltipTrigger` (Verzögerung, Esc, describedby) – falls Schritt 0 nicht reicht | ½ Tag | klein | – |
| 4 | `Select` nur, wenn der Spike zeigt, dass `useSelect` unser Fokusverhalten hält; sonst bleibt er (er ist schon gut) | 1 Tag | mittel | e2e `combobox`/`option`/`listbox` |
| – | **Bleiben eigen:** `Dialog` (nativ, schon gut), `SidePanel`, `SegmentedControl` (korrekt), `usePopover` (Panels in der Seite), `tabStep` | – | – | – |

Jeder Schritt ein eigener Commit; `bun run e2e` vor und nach. Neues Paket (`react-aria`) erst
mit Zustimmung.

## Lohnt es sich?

Ja, aber klein: Schritt 0 schließt die echten Lücken fast ohne Risiko. Schritte 1–2 bringen
Typeahead und ein geprüftes Menü-Verhalten für die meistgenutzten Überlagerungen (82 Dateien),
ohne dass eine Aufrufstelle sich ändert. Ein Komplettwechsel auf eine Komponenten-Bibliothek
lohnt sich nicht – er bricht die Dialog-, Top-Layer- und Probe-Verträge für wenig Gewinn.

Quellen: [Base UI v1](https://base-ui.com/react/overview/releases/v1-0-0.md),
[shadcn: Base UI Standard](https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default),
[shadcn: React Aria](https://ui.shadcn.com/docs/changelog/2026-07-react-aria),
[InfoQ: Base UI v1](https://www.infoq.com/news/2026/02/baseui-v1-accessible). Verhalten von Radix,
Base UI und React Aria im Einzelnen vor Schritt 1 an deren Doku prüfen.
