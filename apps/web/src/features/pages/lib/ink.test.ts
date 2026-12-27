import { pageSchema, writePage } from '@slider/shared/page';
import type { Node as PMNode } from '@tiptap/pm/model';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { loneUrl } from '@/lib/links';
import {
  addStrokes,
  INK_HEIGHT,
  inkShape,
  lassoHolds,
  parseInk,
  parseStroke,
  replaceStrokes,
  setHeight,
  setTranscript,
  strokeLines,
  strokesMark,
  wipePoints,
  type InkStroke,
} from './ink';
import { moveInk } from './ink-keep';
import { inkLines } from './ink-read';
import { pencilTap, penState, setPen } from './pen';
import { pasteWebAddress } from './web-links';

const { nodes } = pageSchema;

/** ⌘V of `url` with `from`–`to` selected in `doc`: the page as Markdown after, or null if it made nothing. */
function pasted(doc: PMNode, from: number, to: number, url: string): string[] | null {
  const state = EditorState.create({ doc, selection: TextSelection.create(doc, from, to) });
  const tr = pasteWebAddress(state, url);
  return tr ? writePage([], tr.doc).map((line) => line.text) : null;
}

describe('page ink and pen', () => {
  it('draws, wipes, holds, reads and keeps strokes; pastes web addresses as Markdown reads them', () => {
    // ⌘V of an address: over words their link, in code nothing of its own, on an empty line a
    // card only where it reads back as one.
    const doc = nodes.doc!.create(null, [
      nodes.paragraph!.create(null, pageSchema.text('Mehr hier lesen')),
      nodes.paragraph!.create(),
      nodes.codeBlock!.create(null, pageSchema.text('code')),
    ]);
    expect(pasted(doc, 6, 10, 'https://x.example')?.[0]).toBe(
      'Mehr [hier](https://x.example) lesen',
    );
    expect(pasted(doc, 22, 22, 'https://x.example')).toBeNull();
    expect(pasted(doc, 18, 18, 'https://x.example/a.')?.slice(0, 3)).toEqual([
      'Mehr hier lesen',
      '',
      '<https://x.example/a.>',
    ]);
    // … on a new page's empty heading too.
    expect(
      pasted(nodes.doc!.create(null, [nodes.heading!.create()]), 1, 1, 'https://x.example'),
    ).toEqual(['https://x.example']);
    expect(loneUrl('https://de.wikipedia.org/wiki/Foo_(Bar)')).toEqual({
      url: 'https://de.wikipedia.org/wiki/Foo_(Bar)',
      pointy: false,
    });

    // A drawing by hand (```ink): a stroke drawn is one line more before its fence; a stroke
    // wiped is that line gone; a stroke longer than a line holds goes on in a line of its own.
    const stroke = {
      tool: 'marker',
      color: 'yellow',
      width: 22,
      points: [
        [5, 5],
        [50, 6],
      ],
    } as const;
    const drawnInk = addStrokes('```ink 300\npen text 4 10 10 20 20\n```', [
      { ...stroke, points: [...stroke.points] },
    ]).split('\n');
    expect(drawnInk).toEqual([
      '```ink 300',
      'pen text 4 10 10 20 20',
      'draw marker yellow 22 5 5 0 50 6 0',
      '```',
    ]);
    const ink = parseInk(drawnInk.join('\n'));
    expect(ink.height).toBe(300);
    // Ink over the text (```ink 0, before the block it lies on): no room of its own ever
    // (`setHeight`); a fence without a height has the old room.
    const overInk = '```ink 0\ndraw pen text 4 10 -40 0 900 30 0\n```';
    expect(parseInk(overInk).height).toBe(0);
    expect(parseInk(overInk).strokes[0]?.stroke.points[0]).toEqual([10, -40]);
    expect(setHeight(overInk, 600)).toBe(overInk);
    // Moved with its words (⌫ joining lines, `joinPastInk`): no further than the sheet's edge – a
    // stroke in the margin, not moved sideways, stays out there.
    const margin = '```ink 0\ndraw pen text 4 -56 10 0 300 40 0\n```';
    expect(moveInk(margin, 0, 20, 100)).toBe('```ink 0\ndraw pen text 4 -56 30 0 300 60 0\n```');
    expect(moveInk(margin, 2000, 0, 100)).toBe(
      '```ink 0\ndraw pen text 4 697.6 10 0 1053.6 40 0\n```',
    );
    expect(moveInk(margin, -100, 0, 100)).toBe(margin);
    expect(moveInk(margin, 2000, 0, 5)).toBe(margin);
    expect(parseInk('```ink\n```').height).toBe(INK_HEIGHT);
    expect(ink.strokes.map(({ lines }) => lines)).toEqual([[1], [2]]);
    expect(replaceStrokes(drawnInk.join('\n'), new Map([[0, []]]))).toBe(
      '```ink 300\ndraw marker yellow 22 5 5 0 50 6 0\n```',
    );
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
    // A Pencil's dense points keep their tenths; the outline's every control point stays by the
    // line (chained, their rounding added up: teeth all along the stroke).
    const dense: InkStroke = {
      tool: 'pen',
      color: 'text',
      width: 2,
      points: Array.from({ length: 600 }, (_, at) => [at * 1.23, 100, 0.4] as const),
    };
    const written = parseStroke(strokeLines(dense)[0]!)!;
    expect(written.points[1]).toEqual([1.2, 100, 0.4]);
    const outline = inkShape(written).d;
    expect(outline).not.toMatch(/T/i);
    const heights = [...outline.matchAll(/,(-?[\d.]+)/g)].map((match) => Number(match[1]));
    expect(Math.max(...heights.map((y) => Math.abs(y - 100)))).toBeLessThan(1.4);
    // Saved from batches that each began behind the last one's end (the Pencil's, until 0.1.22):
    // drawn as the line without the ways back; a zigzag's tips, as far back as forth, stay.
    const drawn = Array.from({ length: 80 }, (_, at) => [at * 3.1, at * 1.7, 0.4] as const);
    const chain = Array.from({ length: 20 }, (_, batch) =>
      drawn.slice(Math.max(0, batch * 4 - 2), batch * 4 + 4),
    ).flat();
    expect(inkShape({ ...dense, width: 5, points: chain }).d).toBe(
      inkShape({ ...dense, width: 5, points: drawn }).d,
    );
    const zigzag = Array.from(
      { length: 25 },
      (_, at) => [at * 2.1, Math.abs((at % 6) - 3) * 9, 0.4] as const,
    );
    const tips = [
      ...inkShape({ ...dense, points: zigzag }).d.matchAll(/ (-?[\d.]+),(-?[\d.]+)/g),
    ].filter((match) => Number(match[2]) < 3);
    expect(new Set(tips.map((match) => Math.round((Number(match[1]) - 6.3) / 12.6))).size).toBe(4);
    // A slanted line kept in whole units (an older stroke's) is a staircase: drawn, both its edges run
    // straight – they stood out at every step.
    const steps: InkStroke = {
      ...dense,
      width: 5,
      points: Array.from({ length: 180 }, (_, at) => [Math.round(at / 8), at, 0.5]),
    };
    const slant = Math.hypot(1, 8);
    const edges = [...inkShape(steps).d.matchAll(/ (-?[\d.]+),(-?[\d.]+)/g)]
      .map((match) => [Number(match[1]), Number(match[2])] as const)
      .filter(([, y]) => y > 20 && y < 160)
      .map(([x, y]) => Math.abs(x * 8 - y) / slant);
    expect(edges.length).toBeGreaterThan(40);
    expect(Math.max(...edges) - Math.min(...edges)).toBeLessThan(0.2);
    // A corner stays one: no further off than the slack.
    const corner: InkStroke = {
      ...dense,
      points: Array.from({ length: 41 }, (_, at) => [at * 2, Math.abs(at - 20) * 2, 0.5]),
    };
    const lowest = [...inkShape(corner).d.matchAll(/,(-?[\d.]+)/g)].map((match) =>
      Number(match[1]),
    );
    expect(Math.max(...lowest)).toBeLessThan(42);
    expect(Math.min(...lowest)).toBeLessThan(0.8);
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
    expect(setHeight('```ink 300\n```', 540)).toBe('```ink 540\n```');
  });
});
