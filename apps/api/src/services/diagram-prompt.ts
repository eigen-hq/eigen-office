/**
 * What a page draws of Mermaid – said to the AI that writes a page without Cloud's tools (the
 * document AI): it cannot make a diagram file, so it draws in the page. The page draws it itself
 * (apps/web `features/pages/lib/diagram`), „In Diagramm umwandeln“ makes it a file; anything else
 * of Mermaid stays a code block. AIs with Cloud's tools get `DIAGRAM_FILE_NOTE`.
 */
export const DIAGRAM_NOTE = [
  'A page draws a flow or dependency diagram from a ```mermaid code block in Mermaid flowchart',
  'syntax – use one wherever a flow, a structure or dependencies are clearer drawn than written.',
  'Drawn: the header `flowchart TD` (or `graph`; TD/TB/BT/LR/RL); boxes `A[Text]`, `A(Text)`,',
  '`A([Text])`, `A[[Text]]`, `A[(Text)]`, `A((Text))`, `A{Text}`, `A{{Text}}`, `A[/Text/]`,',
  '`A>Text]`; arrows `-->`, `---`, `-.->`, `==>`, `--o`, `--x`, `<-->`, with words as `-->|Text|`',
  'or `-- Text -->`; chains `A --> B --> C` and `A & B --> C`; groups `subgraph id [Title] …',
  'end` (nested, `direction LR` inside); colours by `classDef`, `class`, `:::name` and `style`;',
  'a title by front matter (`---` / `title: …` / `---`); `%%` comments; `<br>` for a new line in a',
  'box. Text with ( ) [ ] { } | " # ; : in it goes in quotes: `A["Text (x)"]`. Ids are short',
  "(A, B, … or words without spaces); a box's text is written once, where it is first named.",
  'Keep one diagram to about 25 boxes – more is split into an overview and one diagram per',
  'part. Other Mermaid diagrams (sequence, class, state, gantt …) are only shown as code.',
].join(' ');
