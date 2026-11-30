import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  createEditor,
  type ElementNode,
  type LexicalEditor,
  type TextNode,
} from 'lexical';
import { $createCodeNode } from '@lexical/code-core';
import { $createListItemNode, type ListItemNode } from '@lexical/list';
import { describe, expect, it } from 'vitest';
import { $pageMarkdown, PageCodec } from './codec';
import {
  addStrokes,
  INK_HEIGHT,
  lassoHolds,
  parseInk,
  parseStroke,
  replaceStrokes,
  setHeight,
  setTranscript,
  strokeLines,
  strokesMark,
  wipePoints,
} from './ink';
import { recognize } from './shapes';
import { inkLines } from './ink-read';
import { pencilTap, penState, setPen } from './pen';
import { moveInk } from './ink-keep';
import {
  $isCalloutNode,
  $isLiveBlockNode,
  $isPageLinkNode,
  $isRawBlockNode,
  $createWebCardNode,
  $createWebChipNode,
  $isWebChipNode,
} from './nodes';
import { PAGE_NODES } from './transformers';
import { $pasteWebAddress } from './web-links';
import { loneUrl } from '@/lib/links';
import type { Line } from '@slider/shared/page';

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

function opened(texts: readonly string[]): { editor: LexicalEditor; codec: PageCodec } {
  const editor = createEditor({
    nodes: PAGE_NODES,
    onError: (error) => {
      throw error;
    },
  });
  const codec = new PageCodec();
  editor.update(() => codec.$read(lines(texts)), { discrete: true });
  return { editor, codec };
}

const written = (editor: LexicalEditor, codec: PageCodec) =>
  editor.getEditorState().read(() => codec.$lines());

describe('page codec', () => {
  it('gives an untouched file back line for line, ids and all, and reads its blocks', () => {
    const { editor, codec } = opened(FILE);
    expect(written(editor, codec)).toEqual(lines(FILE));
    const kinds = editor.getEditorState().read(() =>
      $getRoot()
        .getChildren()
        .map((node) =>
          $isRawBlockNode(node)
            ? `raw:${node.__raw}`
            : $isCalloutNode(node)
              ? `callout:${node.__tone}`
              : $isLiveBlockNode(node)
                ? `live:${node.__live}`
                : node.getType(),
        ),
    );
    expect(kinds).toEqual([
      'heading',
      'paragraph',
      'list',
      'list',
      'quote',
      'callout:NOTE',
      'code',
      // A flowchart is drawn; any other Mermaid stays a code block.
      'raw:diagram',
      'code',
      'raw:table',
      'raw:raw',
      'raw:raw',
      'live:unterseiten',
      'paragraph',
      // A diagram's link alone on its line: the diagram, drawn.
      'page-diagram-embed',
      'horizontalrule',
      'paragraph',
    ]);
    // The page link is a link inside its paragraph, written as the agents write it.
    const link = editor
      .getEditorState()
      .read(() => $getRoot().getChildAtIndex(13)!.getTextContent());
    expect(link).toBe('Protokolle');
    expect(
      editor
        .getEditorState()
        .read(() =>
          $isPageLinkNode(
            ($getRoot().getChildAtIndex(13) as never as { getFirstChild(): never }).getFirstChild(),
          ),
        ),
    ).toBe(true);
    expect(codec.frontMatter.map((line) => line.text)).toEqual(['---', 'icon: notes', '---']);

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
    const tight = opened(TIGHT);
    expect(written(tight.editor, tight.codec)).toEqual(lines(TIGHT));
    // A diagram's line right under a text line, or the file's last, is the diagram all the same.
    const CLOSE = ['Text', `[[file:${ID}|A.diagram]]`, 'Mehr', '', `[[file:${ID}|B.diagram]]`];
    const close = opened(CLOSE);
    expect(written(close.editor, close.codec)).toEqual(lines(CLOSE));
    expect(
      close.editor.getEditorState().read(() =>
        $getRoot()
          .getChildren()
          .map((node) => node.getType()),
      ),
    ).toEqual(['paragraph', 'page-diagram-embed', 'paragraph', 'page-diagram-embed']);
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
    const web = opened(WEB);
    expect(written(web.editor, web.codec)).toEqual(lines(WEB));
    expect(
      web.editor.getEditorState().read(() =>
        $getRoot()
          .getChildren()
          .map((node) => {
            const chips = (node as ElementNode)
              .getChildren?.()
              .filter((child) => $isWebChipNode(child))
              .map((chip) => chip.getUrl());
            return chips?.length ? `${node.getType()}:${chips.join(',')}` : node.getType();
          }),
      ),
    ).toEqual([
      'paragraph:https://a.example/x,https://b.example',
      'page-web-card',
      'paragraph:https://d.example',
      'paragraph',
      'list',
      'paragraph:https://g.example/a,https://de.wikipedia.org/wiki/Foo_(Bar)',
      'page-web-card',
    ]);
    // A line is a card by the same rule in free text (to-dos, notes, Sender).
    expect(loneUrl('https://de.wikipedia.org/wiki/Foo_(Bar)')).toEqual({
      url: 'https://de.wikipedia.org/wiki/Foo_(Bar)',
      pointy: false,
    });
    expect([loneUrl('https://x.example/a)'), loneUrl('https://x.example/a.')]).toEqual([
      null,
      null,
    ]);
    // Written so it reads back as itself: words right after a chip, an address not bare-readable.
    web.editor.update(
      () => {
        $getRoot().append(
          $createParagraphNode().append(
            $createWebChipNode('https://x.example'),
            $createTextNode('-Seite, '),
            $createWebChipNode('https://x.example/a.'),
            $createTextNode(' und '),
            $createWebChipNode('https://x.example'),
            $createTextNode('. '),
            $createWebChipNode('https://y.example'),
            $createWebChipNode('https://z.example'),
            $createTextNode('.').toggleFormat('bold'),
          ),
          $createWebCardNode('https://x.example/a.'),
        );
      },
      { discrete: true },
    );
    expect(web.editor.getEditorState().read($pageMarkdown).split('\n').slice(-3)).toEqual([
      '<https://x.example>-Seite, <https://x.example/a.> und https://x.example. <https://y.example><https://z.example>**.**',
      '',
      '<https://x.example/a.>',
    ]);
    // ⌘V of an address: over words their link, in code nothing of its own, on an empty line a
    // card only where it reads back as one.
    const pasted = opened(['Mehr hier lesen']);
    const results = [] as boolean[];
    pasted.editor.update(
      () => {
        const words = $getRoot().getFirstChild() as ElementNode;
        const empty = $createParagraphNode();
        const code = $createCodeNode().append($createTextNode('code'));
        $getRoot().append(empty, code);
        const text = words.getFirstDescendant() as TextNode;
        results.push($pasteWebAddress(text.select(5, 9), 'https://x.example'));
        results.push($pasteWebAddress(code.selectEnd(), 'https://x.example'));
        results.push($pasteWebAddress(empty.selectStart(), 'https://x.example/a.'));
      },
      { discrete: true },
    );
    expect(results).toEqual([true, false, true]);
    expect(pasted.editor.getEditorState().read($pageMarkdown).split('\n').slice(0, 3)).toEqual([
      'Mehr [hier](https://x.example) lesen',
      '',
      '<https://x.example/a.>',
    ]);
  });

  it('writes only what changed: the same line ids, new ones for new blocks, none for gone ones', () => {
    const { editor, codec } = opened(FILE);
    // A word typed into the heading: its line keeps its id, everything else stays as it was.
    editor.update(
      () => {
        $getRoot()
          .getFirstChildOrThrow<ElementNode>()
          .getFirstDescendant()!
          .replace($createTextNode('Hallo Team'));
      },
      { discrete: true },
    );
    const after = written(editor, codec);
    expect(after[4]).toEqual({ id: 'L5', text: '# Hallo Team' });
    expect(after.filter((line, index) => line.text !== FILE[index])).toHaveLength(1);

    // A paragraph put in after the heading: its line and a blank one, both new.
    editor.update(
      () => {
        $getRoot()
          .getFirstChild()!
          .insertAfter($createParagraphNode().append($createTextNode('Neu')));
      },
      { discrete: true },
    );
    const added = written(editor, codec);
    expect(added.slice(4, 8).map((line) => line.text)).toEqual(['# Hallo Team', '', 'Neu', '']);
    expect(added[6]!.id).toMatch(/^p[a-z0-9]{6,}$/);
    expect(added).toHaveLength(FILE.length + 2);

    // The table deleted: its lines and the blank one after it go, the rest stays.
    editor.update(
      () => {
        $getRoot()
          .getChildren()
          .find((node) => $isRawBlockNode(node) && node.__raw === 'table')!
          .remove();
      },
      { discrete: true },
    );
    const less = written(editor, codec);
    expect(less.some((line) => line.text.includes('| A | B |'))).toBe(false);
    expect(less).toHaveLength(FILE.length + 2 - 4);
    expect(less.at(-2)).toEqual({ id: `L${FILE.length - 1}`, text: 'Ende' });

    // Written whole, the page is Markdown others read: the callout, the live block, the link.
    const markdown = editor.getEditorState().read($pageMarkdown);
    expect(markdown).toContain('> [!NOTE]\n> Ein **Hinweis**');
    expect(markdown).toContain('{{unterseiten}}');
    expect(markdown).toContain(`[[file:${ID}|Protokolle]]`);
    expect(markdown).toContain(`\n[[file:${ID}|Ablauf.diagram]]\n`);

    // Everything deleted (the live block alone, or with the text over it): one blank line stays,
    // the first one – the server keeps a text's last line, a remove of it was dropped and the
    // block came back.
    for (const file of [['{{dateien}}'], ['ASD', '', '{{dateien}}']]) {
      const emptied = opened(file);
      emptied.editor.update(() => $getRoot().clear(), { discrete: true });
      expect(written(emptied.editor, emptied.codec)).toEqual([{ id: 'L1', text: '' }]);
    }

    // A line put in above a list's lines: they keep their ids (no set-text for each of them).
    const list = opened(['- [ ] offen', '- [x] erledigt', '']);
    list.editor.update(
      () => {
        const first = $getRoot()
          .getFirstChildOrThrow<ElementNode>()
          .getFirstChildOrThrow<ListItemNode>();
        first.insertBefore($createListItemNode(false).append($createTextNode('neu')));
      },
      { discrete: true },
    );
    const listed = written(list.editor, list.codec);
    expect(listed.map((line) => line.text)).toEqual([
      '- [ ] neu',
      '- [ ] offen',
      '- [x] erledigt',
      '',
    ]);
    expect(listed.slice(1).map((line) => line.id)).toEqual(['L1', 'L2', 'L3']);

    // Once sent (`$commit`), what was written anew is measured against what went out: typing
    // elsewhere writes it as it is, its next change keeps the ids it was sent with.
    const sent = opened(['- a', '']);
    const $items = () => $getRoot().getFirstChildOrThrow<ElementNode>().getChildren<ListItemNode>();
    const typeInto = (index: number, text: string) =>
      sent.editor.update(
        () => {
          $items()[index]!.getFirstDescendant()!.replace($createTextNode(text));
        },
        { discrete: true },
      );
    sent.editor.update(
      () => {
        $items()[0]!.insertAfter($createListItemNode().append($createTextNode('b')));
      },
      { discrete: true },
    );
    const first = sent.editor.getEditorState().read(() => sent.codec.$commit());
    expect(first.map((line) => line.text)).toEqual(['- a', '- b', '']);
    expect(written(sent.editor, sent.codec)).toEqual(first);
    typeInto(0, 'a2');
    const second = written(sent.editor, sent.codec);
    expect(second.map((line) => line.text)).toEqual(['- a2', '- b', '']);
    expect(second.map((line) => line.id)).toEqual(first.map((line) => line.id));

    // A block that made two nodes (a list switching from - to 1.): each is its own once sent.
    const mixed = opened(['- x', '1. y', '']);
    const $lists = () => $getRoot().getChildren<ElementNode>();
    const typeList = (index: number, text: string) =>
      mixed.editor.update(
        () => {
          $lists()[index]!.getFirstDescendant()!.replace($createTextNode(text));
        },
        { discrete: true },
      );
    expect(mixed.editor.getEditorState().read(() => $lists().length)).toBe(2);
    typeList(1, 'y2');
    const once = mixed.editor.getEditorState().read(() => mixed.codec.$commit());
    typeList(0, 'x2');
    const twice = written(mixed.editor, mixed.codec);
    expect(twice.map((line) => line.text)).toEqual(['- x2', '', '1. y2', '']);
    expect(twice.find((line) => line.text === '1. y2')!.id).toBe(
      once.find((line) => line.text === '1. y2')!.id,
    );

    // A diagram changed on its drawing (a box renamed): only its line is new text, the fence as
    // written (`~~~ mermaid`), every id kept; a ```mermaid typed is the same block once reopened.
    const drawn = opened(['~~~ mermaid', 'graph TD', '  A --> B', '~~~', '', 'Nach', '']);
    drawn.editor.update(
      () => {
        const node = $getRoot().getFirstChild();
        if ($isRawBlockNode(node)) node.setText('~~~ mermaid\ngraph TD\n  A --> B[Zwei]\n~~~');
      },
      { discrete: true },
    );
    const renamed = written(drawn.editor, drawn.codec);
    expect(renamed.map((line) => line.text)).toEqual([
      '~~~ mermaid',
      'graph TD',
      '  A --> B[Zwei]',
      '~~~',
      '',
      'Nach',
      '',
    ]);
    expect(renamed.map((line) => line.id)).toEqual(['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7']);
    const typed = opened([]);
    typed.editor.update(
      () => {
        $getRoot()
          .clear()
          .append($createCodeNode('mermaid').append($createTextNode('flowchart TD\n  A --> B')));
      },
      { discrete: true },
    );
    const typedText = typed.editor.getEditorState().read($pageMarkdown);
    const reopened = opened(typedText.split('\n'));
    expect(
      reopened.editor.getEditorState().read(() => {
        const node = $getRoot().getFirstChild();
        return $isRawBlockNode(node) ? node.__raw : node?.getType();
      }),
    ).toBe('diagram');

    // A drawing by hand (```ink): a stroke drawn is one line more before its fence, every other
    // line and id kept; a stroke wiped is that line gone; a stroke longer than a line holds goes
    // on in a line of its own, from where the one before ended.
    const inked = opened(['```ink 300', 'pen text 4 10 10 20 20', '```', '', 'Nach', '']);
    expect(
      inked.editor.getEditorState().read(() => {
        const node = $getRoot().getFirstChild();
        return $isRawBlockNode(node) ? node.__raw : node?.getType();
      }),
    ).toBe('ink');
    const stroke = {
      tool: 'marker',
      color: 'yellow',
      width: 22,
      points: [
        [5, 5],
        [50, 6],
      ],
    } as const;
    inked.editor.update(
      () => {
        const node = $getRoot().getFirstChild();
        if ($isRawBlockNode(node))
          node.setText(addStrokes(node.getText(), [{ ...stroke, points: [...stroke.points] }]));
      },
      { discrete: true },
    );
    const drawnInk = written(inked.editor, inked.codec);
    expect(drawnInk.map((line) => line.text)).toEqual([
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
    const ink = parseInk(drawnInk.map((line) => line.text).join('\n'));
    expect(ink.height).toBe(300);
    // Ink over the text (```ink 0, before the block it lies on): read and written as it stands,
    // no room of its own ever (`setHeight`); a fence without a height has the old room.
    const over = opened([
      'Vor',
      '',
      '```ink 0',
      'draw pen text 4 10 -40 0 900 30 0',
      '```',
      'Nach',
      '',
    ]);
    expect(written(over.editor, over.codec).map((line) => line.text)).toEqual([
      'Vor',
      '',
      '```ink 0',
      'draw pen text 4 10 -40 0 900 30 0',
      '```',
      'Nach',
      '',
    ]);
    const overInk = '```ink 0\ndraw pen text 4 10 -40 0 900 30 0\n```';
    expect(parseInk(overInk).height).toBe(0);
    expect(parseInk(overInk).strokes[0]?.stroke.points[0]).toEqual([10, -40]);
    expect(setHeight(overInk, 600)).toBe(overInk);
    // Moved with its words (⌫ joining lines, `$carry`): no further than the sheet's edge – a
    // stroke in the margin, not moved sideways, stays out there.
    const margin = '```ink 0\ndraw pen text 4 -56 10 0 300 40 0\n```';
    expect(moveInk(margin, 0, 20, 100)).toBe('```ink 0\ndraw pen text 4 -56 30 0 300 60 0\n```');
    expect(moveInk(margin, 2000, 0, 100)).toBe('```ink 0\ndraw pen text 4 698 10 0 1054 40 0\n```');
    expect(moveInk(margin, -100, 0, 100)).toBe(margin);
    expect(moveInk(margin, 2000, 0, 5)).toBe(margin);
    expect(parseInk('```ink\n```').height).toBe(INK_HEIGHT);
    expect(ink.strokes.map(({ lines }) => lines)).toEqual([[1], [2]]);
    expect(
      replaceStrokes(
        drawnInk
          .map((line) => line.text)
          .slice(0, 4)
          .join('\n'),
        new Map([[0, []]]),
      ),
    ).toBe('```ink 300\ndraw marker yellow 22 5 5 0 50 6 0\n```');
    // The pen's press is kept per point (1–100), a mouse's stroke without; a stroke longer than a
    // line holds goes on in `more` lines – one stroke still, wiped whole.
    expect(parseStroke('draw pen red 5 1 2 50 3 4 0')?.points).toEqual([
      [1, 2, 0.5],
      [3, 4],
    ]);
    const long = strokeLines({
      tool: 'pen',
      color: 'text',
      width: 4,
      points: Array.from({ length: 2400 }, (_, at) => [at, at, 0.5] as const),
    });
    expect(long).toHaveLength(2);
    expect(long[1]!.startsWith('more ')).toBe(true);
    expect(long.every((line) => line.length < 20_000)).toBe(true);
    const longInk = ['```ink 300', 'pen text 4 10 10 20 20', ...long, '```'].join('\n');
    const longParsed = parseInk(longInk);
    expect(longParsed.strokes.map(({ lines }) => lines)).toEqual([[1], [2, 3]]);
    expect(longParsed.strokes[1]!.stroke.points).toHaveLength(2400);
    expect(replaceStrokes(longInk, new Map([[1, []]]))).toBe(
      '```ink 300\npen text 4 10 10 20 20\n```',
    );
    expect(parseStroke('pen text 4 1 2 3')).toBeNull();
    expect(parseStroke('draw pen text 4 1 2 3 4')).toBeNull();
    // A form drawn true is its corners; what the handwriting says is a line of its own, before
    // the fence – new strokes go above it, its mark says which strokes it was read from.
    expect(parseStroke('shape pen blue 4 0 0 100 0')).toEqual({
      tool: 'pen',
      color: 'blue',
      width: 4,
      points: [
        [0, 0],
        [100, 0],
      ],
      exact: true,
    });
    const said = setTranscript('```ink 300\npen text 4 10 10 20 20\n```', 'abc', 'Milch\n Eier ');
    expect(said).toBe('```ink 300\npen text 4 10 10 20 20\ntext abc Milch / Eier\n```');
    expect(parseInk(said).transcript).toEqual({ line: 2, mark: 'abc', text: 'Milch / Eier' });
    expect(addStrokes(said, [{ ...stroke, points: [...stroke.points] }]).split('\n')[2]).toMatch(
      /^draw /,
    );
    expect(setTranscript(said, 'abc', '')).toBe(
      '```ink 300\npen text 4 10 10 20 20\ntext abc\n```',
    );
    expect(parseInk(setTranscript(said, 'abc', '')).transcript).toEqual({
      line: 2,
      mark: 'abc',
      text: '',
    });
    expect(setTranscript(said, '', '')).toBe('```ink 300\npen text 4 10 10 20 20\n```');
    expect(strokesMark(parseInk(said))).not.toBe(
      strokesMark(parseInk(addStrokes(said, [{ ...stroke, points: [...stroke.points] }]))),
    );
    // The precise eraser cuts a stroke in two; the lasso holds what lies inside its loop.
    const line = {
      tool: 'pen',
      color: 'text',
      width: 2,
      points: [0, 10, 20, 30, 40].map((x) => [x, 0] as const),
    } as const;
    expect(
      wipePoints({ ...line, points: [...line.points] }, [20, 0], 3).map(
        (piece) => piece.points.length,
      ),
    ).toEqual([2, 2]);
    const loop = [
      [-5, -5],
      [15, -5],
      [15, 5],
      [-5, 5],
    ] as const;
    expect(lassoHolds({ ...line, points: [...line.points] }, [...loop])).toBe(false);
    expect(lassoHolds({ ...line, points: line.points.slice(0, 3) }, [...loop])).toBe(true);
    // Read on the device, line by line: pen strokes in the order drawn, a line those whose middles
    // lie within its height; the marker and a form drawn true are no writing.
    const page = parseInk(
      [
        '```ink 300',
        'draw pen text 4 60 100 0 80 120 0',
        'draw pen text 4 10 10 0 30 40 0',
        'draw pen text 4 40 15 0 50 35 0',
        'draw marker yellow 22 0 20 0 90 20 0',
        'shape pen text 4 200 10 300 10 300 60',
        '```',
      ].join('\n'),
    );
    expect(inkLines(page.strokes)).toEqual([
      [
        [
          { x: 10, y: 10 },
          { x: 30, y: 40 },
        ],
        [
          { x: 40, y: 15 },
          { x: 50, y: 35 },
        ],
      ],
      [
        [
          { x: 60, y: 100 },
          { x: 80, y: 120 },
        ],
      ],
    ]);
    // The Pencil's double tap (the installed app): the eraser and back to the tool before; the
    // tool before; what the iPad may offer besides, nothing.
    setPen({ tool: 'marker' });
    pencilTap('eraser');
    expect(penState().tool).toBe('eraser');
    pencilTap('eraser');
    expect(penState().tool).toBe('marker');
    setPen({ tool: 'lasso' });
    pencilTap('previous');
    expect(penState().tool).toBe('marker');
    pencilTap('showColorPalette');
    expect(penState().tool).toBe('marker');
    setPen({ tool: 'pen' });
    // Held at its end, a stroke drawn nearly straight is a line, nearly round a circle, nearly a
    // box a box; a scribble stays as drawn.
    const wobbly = Array.from({ length: 30 }, (_, at) => [at * 10, (at % 2) * 3] as const);
    const straight = recognize(wobbly)!;
    expect(straight).toHaveLength(2);
    expect(straight[1]![1]).toBeCloseTo(0);
    expect(straight[1]![0]).toBeCloseTo(290, 0);
    const round = Array.from({ length: 60 }, (_, at) => {
      const t = (at / 59) * Math.PI * 2;
      return [200 + Math.cos(t) * (100 + (at % 3)), 200 + Math.sin(t) * (98 + (at % 2))] as const;
    });
    const circle = recognize(round)!;
    expect(circle.length).toBeGreaterThan(30);
    expect(Math.abs(Math.hypot(circle[5]![0] - 200, circle[5]![1] - 200) - 100)).toBeLessThan(4);
    const edge = (from: readonly [number, number], to: readonly [number, number]) =>
      Array.from(
        { length: 10 },
        (_, at) =>
          [
            from[0] + ((to[0] - from[0]) * at) / 10 + (at % 2),
            from[1] + ((to[1] - from[1]) * at) / 10,
          ] as const,
      );
    const boxed = recognize([
      ...edge([0, 0], [200, 2]),
      ...edge([200, 2], [201, 120]),
      ...edge([201, 120], [1, 118]),
      ...edge([1, 118], [0, 4]),
    ]);
    expect(boxed).toHaveLength(5);
    expect(boxed![2]![0]).toBeCloseTo(201, -1);
    expect(boxed![2]![1]).toBe(120);
    expect(boxed![0]).toEqual(boxed![4]);
    const scribble = Array.from(
      { length: 80 },
      (_, at) => [at * 4 + Math.sin(at) * 30, Math.cos(at * 1.7) * 40] as const,
    );
    expect(recognize(scribble)).toBeNull();
    expect(setHeight('```ink 300\n```', 540)).toBe('```ink 540\n```');
  });
});
