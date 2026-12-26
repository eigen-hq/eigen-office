import type { Node as PMNode } from '@tiptap/pm/model';
import { describe, expect, it } from 'vitest';
import { backgroundOf, withBackground } from './background';
import { withoutInlineTags } from './fences';
import { serializeBlock } from './markdown';
import { textWithPlainLinks, webAddressesOf } from './plain-links';
import { pageSchema } from './schema';
import type { Line } from './units';
import { emptyPage, keepFrontMatter, lineSteps, mergeFile, readPage, writePage } from './write';

const ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

const FILE = [
  '---',
  'icon: notes',
  '---',
  '',
  '# Willkommen',
  '',
  'Ein Absatz, der',
  'über zwei Zeilen geht.',
  '',
  '* eins',
  '* zwei',
  '  * tiefer',
  '',
  '- [ ] offen',
  '- [x] erledigt',
  '',
  '> zitiert',
  '',
  '> [!NOTE]',
  '> Ein **Hinweis**',
  '',
  '```ts',
  'const a = 1;',
  '```',
  '',
  '```mermaid',
  'flowchart LR',
  '  A[Eins] -->|ja| B{Zwei?}',
  '```',
  '',
  '```mermaid',
  'sequenceDiagram',
  '  A->>B: Hallo',
  '```',
  '',
  '| A | B |',
  '|---|---|',
  '| 1 | 2 |',
  '',
  '<div align="center">roh</div>',
  '',
  'Unterstrichen',
  '=============',
  '',
  '{{unterseiten}}',
  '',
  `[[file:${ID}|Protokolle]]`,
  '',
  `[[file:${ID}|Ablauf.diagram]]`,
  '',
  '---',
  '',
  'Ende',
  '',
];

const lines = (texts: readonly string[]): Line[] =>
  texts.map((text, index) => ({ id: `L${index + 1}`, text }));

const { nodes } = pageSchema;
const children = (doc: PMNode) => {
  const out: PMNode[] = [];
  doc.forEach((child) => out.push(child));
  return out;
};
const kindOf = (node: PMNode) =>
  node.type.name === 'rawBlock'
    ? `raw:${String(node.attrs.raw)}`
    : node.type.name === 'callout'
      ? `callout:${String(node.attrs.tone)}`
      : node.type.name === 'liveBlock'
        ? `live:${String(node.attrs.live)}`
        : node.type.name;
const doc = (blocks: PMNode[]) => nodes.doc!.create(null, blocks);
const p = (text = '') => nodes.paragraph!.create(null, text ? pageSchema.text(text) : null);
const texts = (out: readonly Line[]) => out.map((line) => line.text);
const keyOfDoc = (page: PMNode) => JSON.stringify(page.toJSON());
const replaced = (page: PMNode, at: number, ...blocks: PMNode[]) => {
  const list = children(page);
  list.splice(at, 1, ...blocks);
  return doc(list);
};

describe('page file and nodes', () => {
  it('gives an untouched file back line for line, ids and all, and reads its blocks', () => {
    const page = readPage(lines(FILE));
    expect(writePage(lines(FILE), page)).toEqual(lines(FILE));
    expect(lineSteps(lines(FILE), writePage(lines(FILE), page))).toEqual([]);
    expect(children(page).map(kindOf)).toEqual([
      'heading',
      'paragraph',
      'bulletList',
      'taskList',
      'blockquote',
      'callout:NOTE',
      'codeBlock',
      // A flowchart is drawn; any other Mermaid stays a code block.
      'raw:diagram',
      'codeBlock',
      'raw:table',
      'raw:raw',
      'raw:raw',
      'live:unterseiten',
      'paragraph',
      // A diagram's link alone on its line: the diagram, drawn.
      'diagramEmbed',
      'horizontalRule',
      'paragraph',
    ]);
    // The page link is a link inside its paragraph, written as the agents write it.
    const link = children(page)[13]!.firstChild!;
    expect([link.type.name, link.attrs.name]).toEqual(['pageLink', 'Protokolle']);
    expect(children(page)[3]!.child(1).attrs.checked).toBe(true);

    // Blocks with no blank line between them stay so: opening puts none in.
    const TIGHT = [
      '---',
      'a: 1',
      '---',
      '# A',
      'Text',
      'Intro:',
      '- a',
      '- b',
      '```',
      'x',
      '```',
      'Nach',
    ];
    expect(writePage(lines(TIGHT), readPage(lines(TIGHT)))).toEqual(lines(TIGHT));
    // A diagram's line right under a text line, or the file's last, is the diagram all the same.
    const CLOSE = ['Text', `[[file:${ID}|A.diagram]]`, 'Mehr', '', `[[file:${ID}|B.diagram]]`];
    expect(children(readPage(lines(CLOSE))).map(kindOf)).toEqual([
      'paragraph',
      'diagramEmbed',
      'paragraph',
      'diagramEmbed',
    ]);
    expect(writePage(lines(CLOSE), readPage(lines(CLOSE)))).toEqual(lines(CLOSE));
    // A page as a widget: its link alone on its line with a size behind it, also right under text.
    const CARDS = ['Text', `[[file:${ID}|Plan.md]] <!-- widget: small -->`, 'Mehr'];
    const cards = readPage(lines(CARDS));
    expect(children(cards).map(kindOf)).toEqual(['paragraph', 'pageCard', 'paragraph']);
    expect(writePage(lines(CARDS), cards)).toEqual(lines(CARDS));
    const large = nodes.pageCard!.create({ target: ID, name: 'Plan.md', size: 'large' });
    expect(serializeBlock(large)).toBe(`[[file:${ID}|Plan.md]] <!-- widget: large -->`);
    // Web addresses: in a sentence a chip (the full stop is the sentence's), alone on a line a
    // card, `<…>` alone a chip, `[Text](…)` a link – each written back as it stood.
    const WEB = [
      'Siehe https://a.example/x und <https://b.example>.',
      'https://c.example/artikel?id=1',
      '',
      '<https://d.example>',
      '',
      '[https://e.example](https://e.example)',
      '',
      '- Liste mit https://f.example',
      '',
      '(siehe https://g.example/a) und https://de.wikipedia.org/wiki/Foo_(Bar).',
      '',
      'https://de.wikipedia.org/wiki/Foo_(Bar)',
    ];
    const web = readPage(lines(WEB));
    expect(writePage(lines(WEB), web)).toEqual(lines(WEB));
    const chips = (node: PMNode) => {
      const urls: string[] = [];
      node.descendants((child) => {
        if (child.type.name === 'webChip') urls.push(String(child.attrs.url));
      });
      return urls.length ? `${node.type.name}:${urls.join(',')}` : node.type.name;
    };
    expect(children(web).map(chips)).toEqual([
      'paragraph:https://a.example/x,https://b.example',
      'webCard',
      'paragraph:https://d.example',
      'paragraph',
      'bulletList:https://f.example',
      'paragraph:https://g.example/a,https://de.wikipedia.org/wiki/Foo_(Bar)',
      'webCard',
    ]);
    // Written so it reads back as itself: words right after a chip, an address not bare-readable.
    const chip = (url: string, pointy = false) => nodes.webChip!.create({ url, pointy });
    const bold = pageSchema.marks.bold!.create();
    const sentence = nodes.paragraph!.create(null, [
      chip('https://x.example'),
      pageSchema.text('-Seite, '),
      chip('https://x.example/a.'),
      pageSchema.text(' und '),
      chip('https://x.example'),
      pageSchema.text('. '),
      chip('https://y.example'),
      chip('https://z.example'),
      pageSchema.text('.', [bold]),
    ]);
    expect(serializeBlock(sentence)).toBe(
      '<https://x.example>-Seite, <https://x.example/a.> und https://x.example. <https://y.example><https://z.example>**.**',
    );
    expect(serializeBlock(nodes.webCard!.create({ url: 'https://x.example/a.' }))).toBe(
      '<https://x.example/a.>',
    );
    // An AI's text: its addresses are links, asked by nothing but a click – those the page showed
    // before stay, and so does what never was a chip or card (code, a table, a link's words).
    const written = [
      'https://alt.example',
      '',
      'Siehe https://neu.example/a_b und <https://neu.example/x&#92;>.',
      '',
      'https://neu.example/karte',
      '',
      '- [ ] https://neu.example/liste',
      '',
      '```',
      'https://code.example',
      '```',
      '',
      '| https://zelle.example |',
      '| --- |',
    ].join('\n');
    const plain = textWithPlainLinks(written, 'Vorher: https://alt.example');
    expect([...webAddressesOf(lines(plain.split('\n')))]).toEqual(['https://alt.example']);
    expect(plain).toBe(
      [
        'https://alt.example',
        '',
        'Siehe [https://neu.example/a_b](https://neu.example/a_b) und [https://neu.example/x%5C](https://neu.example/x%5C).',
        '',
        '[https://neu.example/karte](https://neu.example/karte)',
        '',
        '- [ ] [https://neu.example/liste](https://neu.example/liste)',
        '',
        '```',
        'https://code.example',
        '```',
        '',
        '| https://zelle.example |',
        '| --- |',
      ].join('\n'),
    );
    expect(textWithPlainLinks(plain)).toContain('[https://alt.example](https://alt.example)');
    // What would start another block at a line's start is escaped; a line break stays a line.
    const broken = nodes.paragraph!.create(null, [
      pageSchema.text('Erst'),
      nodes.hardBreak!.create(),
      pageSchema.text('# kein Titel {{dateien}}'),
    ]);
    expect(serializeBlock(broken)).toBe('Erst\n\\# kein Titel {{dateien}}');
    expect(serializeBlock(p('{{dateien}}'))).toBe('\\{{dateien}}');
    // Words in a colour, alone, bold in it, up to a line break, at the block's start, underlined first.
    const red = pageSchema.marks.textColor!.create({ color: 'red' });
    const underline = pageSchema.marks.underline!.create();
    const colored = nodes.paragraph!.create(null, [
      pageSchema.text('Rot', [red]),
      pageSchema.text('fett', [red, bold]),
      nodes.hardBreak!.create(null, null, [red]),
      pageSchema.text('und schwarz'),
    ]);
    expect(serializeBlock(colored)).toBe('<span style="color:red">Rot**fett**</span>\nund schwarz');
    const midWord = nodes.paragraph!.create(null, [
      pageSchema.text('Wort'),
      pageSchema.text('teil', [red, bold]),
      pageSchema.text('e', [bold]),
    ]);
    const first = nodes.paragraph!.create(null, [
      pageSchema.text('Unter', [underline]),
      pageSchema.text('strichen'),
    ]);
    const marksOf = (node: PMNode) => {
      const out: string[] = [];
      node.descendants((child) => {
        if (child.isText)
          out.push(`${child.text}:${child.marks.map((m) => m.attrs.color ?? m.type.name)}`);
      });
      return out;
    };
    // Words on a colour: alone, in a colour too, at the block's start, one ground through two colours.
    const ground = pageSchema.marks.highlight!.create({ color: 'yellow' });
    const marked = nodes.paragraph!.create(null, [
      pageSchema.text('Gelb', [ground]),
      pageSchema.text('rot', [red, ground]),
      pageSchema.text('fett', [ground, bold]),
      pageSchema.text(' ohne'),
    ]);
    expect(serializeBlock(marked)).toBe(
      '<mark style="background:yellow">Gelb</mark><span style="color:red"><mark style="background:yellow">rot</mark></span><mark style="background:yellow">**fett**</mark> ohne',
    );
    expect(withoutInlineTags(serializeBlock(marked))).toBe('Gelbrot**fett** ohne');
    for (const block of [midWord, first, marked]) {
      const again = readPage(lines([serializeBlock(block)])).firstChild!;
      expect(marksOf(again)).toEqual(marksOf(block));
    }
    // Another span, or one never closed, is text as before; other HTML stays as written.
    const FOREIGN = [
      'Ein <span style="color:#123">x</span> <span style="color:red">y',
      '',
      '<b>z</b>',
      '',
      'Auch <mark>ohne Farbe</mark> <mark style="background:#ff0">x</mark>',
    ];
    expect(children(readPage(lines(FOREIGN))).map(kindOf)).toEqual([
      'paragraph',
      'raw:raw',
      'paragraph',
    ]);
    expect(marksOf(readPage(lines(FOREIGN)))).toHaveLength(2);
    for (const block of [
      broken,
      sentence,
      colored,
      midWord,
      first,
      marked,
      p('<mark style="background:red">x</mark>'),
      p('- *nicht* [fett]'),
      p('<div>'),
      p('<span style="color:red">x</span>'),
      p('a\\b ` _x_'),
    ]) {
      const written = serializeBlock(block);
      const again = readPage(lines(written.split('\n')));
      expect(children(again)).toHaveLength(1);
      expect(serializeBlock(again.firstChild!)).toBe(written);
      expect(again.firstChild!.textContent).toBe(block.textContent);
    }
  });

  it('writes only what changed: the same line ids, new ones for new blocks, none for gone ones', () => {
    const base = lines(FILE);
    const page = readPage(base);
    // A word typed into the heading: its line keeps its id, everything else stays as it was.
    const typed = replaced(
      page,
      0,
      nodes.heading!.create({ level: 1 }, pageSchema.text('Hallo Team')),
    );
    const after = writePage(base, typed);
    expect(after[4]).toEqual({ id: 'L5', text: '# Hallo Team' });
    expect(after.filter((line, index) => line.text !== FILE[index])).toHaveLength(1);
    expect(lineSteps(base, after)).toEqual([
      {
        type: 'setParagraph',
        id: 'L5',
        paragraph: { kind: 'text', runs: [{ text: '# Hallo Team' }] },
      },
    ]);

    // A paragraph put in after the heading: its line and a blank one, both new; an empty
    // paragraph typed besides is nothing in the file.
    const added = writePage(
      base,
      doc([...children(typed).slice(0, 1), p('Neu'), p(), ...children(typed).slice(1)]),
    );
    expect(texts(added.slice(4, 8))).toEqual(['# Hallo Team', '', 'Neu', '']);
    expect(added[6]!.id).toMatch(/^p[a-z0-9]{6,}$/);
    expect(added).toHaveLength(FILE.length + 2);
    const steps = lineSteps(base, added);
    expect(steps.map((step) => step.type)).toEqual([
      'setParagraph',
      'insertParagraph',
      'insertParagraph',
    ]);

    // The table deleted: its lines and the blank one after it go, the rest stays.
    const table = children(page).findIndex((node) => node.attrs.raw === 'table');
    const less = writePage(base, replaced(page, table));
    expect(less.some((line) => line.text.includes('| A | B |'))).toBe(false);
    expect(less).toHaveLength(FILE.length - 4);
    expect(less.at(-2)).toEqual({ id: `L${FILE.length - 1}`, text: 'Ende' });
    expect(lineSteps(base, less).every((step) => step.type === 'remove')).toBe(true);

    // The table moved by its handle up under the heading, the paragraph to the end: their lines
    // move as they stood, ids and bytes – nothing set anew, nothing put in or taken out.
    const blocks = children(page);
    const [tableNode] = blocks.splice(table, 1);
    blocks.splice(1, 0, tableNode!);
    blocks.push(...blocks.splice(2, 1));
    const shifted = writePage(base, doc(blocks));
    const ids = (out: readonly Line[]) => out.filter((line) => line.text).map((line) => line.id);
    expect(new Set(ids(shifted))).toEqual(new Set(ids(base)));
    expect(texts(shifted.slice(4, 10))).toEqual([
      '# Willkommen',
      '',
      '| A | B |',
      '|---|---|',
      '| 1 | 2 |',
      '',
    ]);
    expect(texts(shifted).slice(-5)).toEqual([
      'Ende',
      '',
      'Ein Absatz, der',
      'über zwei Zeilen geht.',
      '',
    ]);
    expect(
      lineSteps(base, shifted).filter(
        (step) =>
          step.type !== 'moveBlock' &&
          !(step.type === 'insertParagraph' && step.paragraph.runs.length === 0),
      ),
    ).toEqual([]);

    // Everything deleted (the live block alone, or with the text over it): one blank line stays,
    // the first one – the server keeps a text's last line, a remove of it was dropped and the
    // block came back.
    for (const file of [['{{dateien}}'], ['ASD', '', '{{dateien}}']]) {
      expect(writePage(lines(file), doc([p()]))).toEqual([{ id: 'L1', text: '' }]);
    }

    // A line put in above a list's lines: they keep their ids (no set-text for each of them).
    const list = readPage(lines(['- [ ] offen', '- [x] erledigt', '']));
    const items = children(list.firstChild!);
    const listed = writePage(
      lines(['- [ ] offen', '- [x] erledigt', '']),
      doc([
        nodes.taskList!.create(null, [
          nodes.taskItem!.create({ checked: false }, p('neu')),
          ...items,
        ]),
      ]),
    );
    expect(texts(listed)).toEqual(['- [ ] neu', '- [ ] offen', '- [x] erledigt', '']);
    expect(listed.slice(1).map((line) => line.id)).toEqual(['L1', 'L2', 'L3']);

    // A list switching from - to 1. is two blocks, each its own.
    const mixed = readPage(lines(['- x', '1. y', '']));
    expect(children(mixed).map(kindOf)).toEqual(['bulletList', 'orderedList']);
    expect(writePage(lines(['- x', '1. y', '']), mixed)).toEqual(lines(['- x', '1. y', '']));

    // A diagram changed on its drawing (a box renamed): only its line is new text, the fence as
    // written (`~~~ mermaid`), every id kept.
    const DRAWN = ['~~~ mermaid', 'graph TD', '  A --> B', '~~~', '', 'Nach', ''];
    const drawn = readPage(lines(DRAWN));
    const renamed = writePage(
      lines(DRAWN),
      replaced(
        drawn,
        0,
        nodes.rawBlock!.create({
          raw: 'diagram',
          text: '~~~ mermaid\ngraph TD\n  A --> B[Zwei]\n~~~',
        }),
      ),
    );
    expect(texts(renamed)).toEqual([
      '~~~ mermaid',
      'graph TD',
      '  A --> B[Zwei]',
      '~~~',
      '',
      'Nach',
      '',
    ]);
    expect(renamed.map((line) => line.id)).toEqual(['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7']);
    // A ```mermaid typed is the same block once reopened.
    const typedDiagram = serializeBlock(
      nodes.codeBlock!.create({ language: 'mermaid' }, pageSchema.text('flowchart TD\n  A --> B')),
    );
    expect(kindOf(readPage(lines(typedDiagram.split('\n'))).firstChild!)).toBe('raw:diagram');

    // Blocks side by side: one row, its columns' blocks read; untouched, given back as it stood.
    const ROW = [
      '# Oben',
      '',
      '<!-- columns -->',
      '',
      'Links',
      '',
      '* eins',
      '* zwei',
      '',
      '<!-- column -->',
      '',
      'Rechts',
      '',
      '<!-- /columns -->',
      '',
      'Unten',
      '',
    ];
    const row = readPage(lines(ROW));
    expect(children(row).map(kindOf)).toEqual(['heading', 'columns', 'paragraph']);
    const cols = children(row)[1]!;
    expect(children(cols).map((column) => children(column).map(kindOf))).toEqual([
      ['paragraph', 'bulletList'],
      ['paragraph'],
    ]);
    expect(writePage(lines(ROW), row)).toEqual(lines(ROW));
    // A word typed in the left column: only its line set anew – the right column, the marker
    // lines and the list stay byte for byte, ids and all.
    const leftCol = children(cols)[0]!;
    const typedRow = nodes.columns!.create(null, [
      nodes.column!.create(null, [p('Links neu'), children(leftCol)[1]!]),
      children(cols)[1]!,
    ]);
    const rowWritten = writePage(lines(ROW), replaced(row, 1, typedRow));
    expect(lineSteps(lines(ROW), rowWritten)).toEqual([
      {
        type: 'setParagraph',
        id: 'L5',
        paragraph: { kind: 'text', runs: [{ text: 'Links neu' }] },
      },
    ]);
    // A third column put in, a new row written: read back the same.
    const third = nodes.columns!.create(null, [
      ...children(typedRow),
      nodes.column!.create(null, [p('Drei')]),
    ]);
    const grown = writePage(lines(ROW), replaced(row, 1, third));
    expect(texts(grown).slice(11, 18)).toEqual([
      'Rechts',
      '',
      '<!-- column -->',
      '',
      'Drei',
      '',
      '<!-- /columns -->',
    ]);
    expect(keyOfDoc(readPage(grown))).toBe(keyOfDoc(replaced(row, 1, third)));
    const fresh = serializeBlock(
      nodes.columns!.create(null, [
        nodes.column!.create(null, [p('A')]),
        nodes.column!.create(null, [p()]),
      ]),
    );
    expect(fresh).toBe('<!-- columns -->\n\nA\n\n<!-- column -->\n\n<!-- /columns -->');
    expect(children(readPage(lines(fresh.split('\n'))))[0]!.childCount).toBe(2);

    // A drawing by hand: a stroke drawn is one line more before its fence, every other line and
    // id kept; ink over the text (```ink 0) read and written as it stands.
    const INKED = ['```ink 300', 'pen text 4 10 10 20 20', '```', '', 'Nach', ''];
    const inked = readPage(lines(INKED));
    expect(kindOf(inked.firstChild!)).toBe('raw:ink');
    const drawnInk = writePage(
      lines(INKED),
      replaced(
        inked,
        0,
        nodes.rawBlock!.create({
          raw: 'ink',
          text: '```ink 300\npen text 4 10 10 20 20\ndraw marker yellow 22 5 5 0 50 6 0\n```',
        }),
      ),
    );
    expect(texts(drawnInk)).toEqual([
      '```ink 300',
      'pen text 4 10 10 20 20',
      'draw marker yellow 22 5 5 0 50 6 0',
      '```',
      '',
      'Nach',
      '',
    ]);
    expect(drawnInk.filter((line) => line.id.startsWith('L')).map((line) => line.id)).toEqual([
      'L1',
      'L2',
      'L3',
      'L4',
      'L5',
      'L6',
    ]);
    const OVER = ['Vor', '', '```ink 0', 'draw pen text 4 10 -40 0 900 30 0', '```', 'Nach', ''];
    expect(writePage(lines(OVER), readPage(lines(OVER)))).toEqual(lines(OVER));

    // Changed elsewhere meanwhile (the AI): its blocks come in, what is typed here stays – a
    // block typed in, the empty paragraphs after a block.
    const here = doc([...children(typed).slice(0, 1), p(), ...children(typed).slice(1)]);
    const sent = writePage(base, here);
    const next = sent.map((line) => (line.text === 'Ende' ? { ...line, text: 'Schluss' } : line));
    next.splice(5, 0, { id: 'X1', text: 'Von der KI' }, { id: 'X2', text: '' });
    const merged = children(mergeFile(sent, next, here));
    expect(merged.slice(0, 4).map((node) => node.textContent)).toEqual([
      'Hallo Team',
      '',
      'Von der KI',
      'Ein Absatz, derüber zwei Zeilen geht.',
    ]);
    expect(merged.at(-1)!.textContent).toBe('Schluss');
    expect(merged[0]).toBe(children(here)[0]);
    // Typed here and not written yet when the file changed: a block put in stays after the block
    // it followed, one taken out stays out.
    const unsent = doc([
      children(here)[0]!,
      nodes.rawBlock!.create({ raw: 'ink', text: '```ink 0\ndraw pen text 4 1 2 0 3 4 0\n```' }),
      ...children(here)
        .slice(1)
        .filter((node) => node.textContent !== 'Ende'),
    ]);
    const mergedUnsent = children(mergeFile(sent, next, unsent));
    expect(mergedUnsent.map(kindOf).slice(0, 2)).toEqual([kindOf(children(here)[0]!), 'raw:ink']);
    expect(mergedUnsent.map((node) => node.textContent)).toContain('Von der KI');
    expect(mergedUnsent.at(-1)!.textContent).toBe('Schluss');
    const untouched = sent.map((line) => (line.text === 'Hallo Team' ? { ...line } : line));
    untouched.splice(5, 0, { id: 'X1', text: 'Von der KI' }, { id: 'X2', text: '' });
    const droppedHere = children(mergeFile(sent, untouched, unsent));
    expect(droppedHere.map((node) => node.textContent)).not.toContain('Ende');
    expect(droppedHere.map((node) => node.textContent)).toContain('Von der KI');
    // A front matter with a `cover:` line (once its „Hintergrundbild“): the page opens without
    // it, and is written back with it as it stood.
    const covered = lines([...FILE.slice(0, 2), 'cover: {"fileId":"f1"}', ...FILE.slice(2)]);
    expect(readPage(covered).toJSON()).toEqual(page.toJSON());
    expect(writePage(covered, page)).toEqual(covered);
    // A page that says nothing begins with a heading, which is nothing in the file until typed in –
    // and goes when words come from elsewhere; a file's own empty heading stays.
    expect(children(readPage([])).map(kindOf)).toEqual(['heading']);
    expect(writePage([], emptyPage())).toEqual([]);
    expect(texts(writePage([], doc([emptyPage().firstChild!, p('Text')])))).toEqual(['Text']);
    expect(texts(writePage([], doc([nodes.heading!.create(null, pageSchema.text('A'))])))).toEqual([
      '# A',
    ]);
    expect(children(mergeFile([], lines(['Text']), emptyPage())).map(kindOf)).toEqual([
      'paragraph',
    ]);
    expect(writePage(lines(['#', '', 'Text']), readPage(lines(['#', '', 'Text'])))).toEqual(
      lines(['#', '', 'Text']),
    );
    // Its background is a line of the front matter: made for it, gone with it, other lines as they
    // stood; a name the page does not know is nothing and stays.
    const plain = lines(['# A', '', 'Text']);
    expect(withBackground(plain, 'none')).toEqual(plain);
    const dotted = withBackground(plain, 'dots');
    expect(texts(dotted)).toEqual(['---', 'background: dots', '---', '', '# A', '', 'Text']);
    expect(dotted.slice(4)).toEqual(plain);
    expect(readPage(dotted).toJSON()).toEqual(readPage(plain).toJSON());
    expect(texts(withBackground(dotted, 'grid-large'))[1]).toBe('background: grid-large');
    expect(withBackground(dotted, 'none')).toEqual(plain);
    const iconed = withBackground(covered, 'grid-small');
    expect(backgroundOf(iconed)).toBe('grid-small');
    expect(iconed).toHaveLength(covered.length + 1);
    expect(withBackground(iconed, 'none')).toEqual(covered);
    const unknown = lines(['---', 'background: karo', '---', 'Text']);
    expect(withBackground(unknown, backgroundOf(unknown))).toEqual(unknown);
    // A page written anew whole keeps its front matter.
    expect(keepFrontMatter('---\ncover: {"fileId":"f2"}\n---\n\n# A', '# B')).toBe(
      '---\ncover: {"fileId":"f2"}\n---\n\n# B',
    );
    expect(keepFrontMatter('---\nicon: x\n---\n# A', '---\nicon: y\n---\n# B')).toBe(
      '---\nicon: y\n---\n# B',
    );
  });
});
