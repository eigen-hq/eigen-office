/**
 * Who draws each element of the corpus (`corpus.ts`) and why not the browser – the work list of
 * Phase 3 in docs/plan-eigenes-format.md, whose gate is 0 elements not drawn by the browser.
 * Decides as the editor does (`OdpDocument.census`, `paintOf`'s refusals, `explainLive().why`).
 * Master pages are counted apart: today their decoration is in LibreOffice's picture of each
 * slide; the census says who would draw it by the same rules.
 *
 *   bun apps/web/scripts/census.ts [--json out.json]
 *
 * Prints Markdown: overall by group, per deck, reasons, custom-shape types, master pages.
 */
import { writeFile } from 'node:fs/promises';
import { OdpDocument, type OdpCensusEntry } from '../../../packages/odp/src/index';
import { loadCorpus, type CorpusFile } from './corpus';

type Deck = { file: CorpusFile; slides: number; entries: OdpCensusEntry[]; error?: string };

const args = process.argv.slice(2);
const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : undefined;

const decks: Deck[] = [];
for (const file of await loadCorpus()) {
  try {
    const document = await OdpDocument.open(file.bytes);
    decks.push({ file, slides: document.slides().length, entries: document.census() });
  } catch (error) {
    decks.push({ file, slides: 0, entries: [], error: String(error).slice(0, 120) });
  }
}

const pct = (part: number, whole: number) =>
  whole ? `${((100 * part) / whole).toFixed(1).replace('.', ',')} %` : '–';
const tally = <T>(items: T[], key: (item: T) => string) => {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
};
const lines: string[] = [];
const say = (line = '') => lines.push(line);
const table = (head: string[], rows: (string | number)[][]) => {
  say(`| ${head.join(' | ')} |`);
  say(`| ${head.map(() => '---').join(' | ')} |`);
  for (const row of rows) say(`| ${row.join(' | ')} |`);
  say();
};
const split = (entries: OdpCensusEntry[]) => ({
  all: entries.length,
  browser: entries.filter((e) => e.drawnBy === 'browser').length,
  text: entries.filter((e) => e.drawnBy === 'browser-text').length,
  lo: entries.filter((e) => e.drawnBy === 'libreoffice').length,
});

const onSlides = (deck: Deck) => deck.entries.filter((e) => !e.master);
const onMasters = (deck: Deck) => deck.entries.filter((e) => e.master && !e.shown);
/** What the slides show of their masters, composed (`masterElements`). */
const shownOfMasters = (deck: Deck) => deck.entries.filter((e) => e.shown);

say('## Folien: wer zeichnet');
say();
const groups = [...new Set(decks.map((deck) => deck.file.group))];
table(
  [
    'Gruppe',
    'Dateien',
    'Folien',
    'Elemente',
    'Browser ganz',
    'Browser-Text auf LO-Bild',
    'nur LibreOffice',
    'Fehler',
  ],
  [...groups, 'alle'].map((group) => {
    const own = decks.filter((deck) => group === 'alle' || deck.file.group === group);
    const s = split(own.flatMap(onSlides));
    return [
      group,
      own.length,
      own.reduce((sum, deck) => sum + deck.slides, 0),
      s.all,
      `${s.browser} (${pct(s.browser, s.all)})`,
      `${s.text} (${pct(s.text, s.all)})`,
      `${s.lo} (${pct(s.lo, s.all)})`,
      own.filter((deck) => deck.error).length,
    ];
  }),
);

say('## Je Deck (nur Folien, ohne Master)');
say();
table(
  ['Gruppe', 'Deck', 'Folien', 'Elemente', 'nicht ganz Browser', 'häufigste Gründe'],
  decks
    .filter((deck) => onSlides(deck).length > 0 || deck.error)
    .map((deck) => {
      const entries = onSlides(deck);
      const not = entries.filter((e) => e.drawnBy !== 'browser');
      return [
        deck.file.group,
        deck.file.name,
        deck.slides,
        entries.length,
        `${not.length} (${pct(not.length, entries.length)})`,
        deck.error ??
          tally(not, (e) => e.why ?? '?')
            .slice(0, 3)
            .map(([why, n]) => `${why} ${n}`)
            .join(' / '),
      ];
    }),
);

const slideEntries = decks.flatMap((deck) => onSlides(deck).map((entry) => ({ deck, entry })));
const notBrowser = slideEntries.filter(({ entry }) => entry.drawnBy !== 'browser');
say('## Gründe (Folien, nicht ganz vom Browser)');
say();
table(
  ['Grund', 'Elemente', 'davon Text live', 'Decks'],
  tally(notBrowser, ({ entry }) => entry.why ?? '?').map(([why, n]) => {
    const own = notBrowser.filter(({ entry }) => (entry.why ?? '?') === why);
    return [
      why,
      n,
      own.filter(({ entry }) => entry.drawnBy === 'browser-text').length,
      new Set(own.map(({ deck }) => deck.file.name)).size,
    ];
  }),
);

say('## Warum Text nicht live (`explainLive`)');
say();
table(
  ['Grund', 'Elemente'],
  tally(
    slideEntries.filter(({ entry }) => entry.liveWhy),
    ({ entry }) => entry.liveWhy!,
  ),
);

say('## Sonderformen nach `draw:type` (Folien, nicht ganz vom Browser)');
say();
table(
  ['draw:type', 'Elemente', 'Decks'],
  tally(
    notBrowser.filter(({ entry }) => entry.shapeType),
    ({ entry }) => entry.shapeType!,
  ).map(([type, n]) => [
    type,
    n,
    new Set(
      notBrowser.filter(({ entry }) => entry.shapeType === type).map(({ deck }) => deck.file.name),
    ).size,
  ]),
);

const masterEntries = decks.flatMap((deck) => onMasters(deck).map((entry) => ({ deck, entry })));
const decoration = masterEntries.filter(({ entry }) => !entry.role);
const placeholders = masterEntries.filter(({ entry }) => entry.role);
const d = split(decoration.map(({ entry }) => entry));
say('## Master-Seiten');
say();
say(
  `${new Set(masterEntries.map(({ deck, entry }) => `${deck.file.name}/${entry.page}`)).size} Master mit Elementen. ` +
    `Schmuck (ohne Platzhalter-Rolle): ${d.all} Elemente, Browser könnte ${d.browser} (${pct(d.browser, d.all)}) ganz zeichnen, ` +
    `${d.lo} nur LibreOffice. Platzhalter: ${placeholders.length} (${tally(
      placeholders,
      ({ entry }) => entry.role!,
    )
      .map(([role, n]) => `${role} ${n}`)
      .join(', ')}).`,
);
say();
table(
  ['Grund (Schmuck)', 'Elemente', 'Decks'],
  tally(
    decoration.filter(({ entry }) => entry.drawnBy !== 'browser'),
    ({ entry }) => entry.why ?? '?',
  ).map(([why, n]) => [
    why,
    n,
    new Set(decoration.filter(({ entry }) => entry.why === why).map(({ deck }) => deck.file.name))
      .size,
  ]),
);
table(
  ['draw:type (Schmuck, nicht Browser)', 'Elemente'],
  tally(
    decoration.filter(({ entry }) => entry.drawnBy !== 'browser' && entry.shapeType),
    ({ entry }) => entry.shapeType!,
  ),
);

const shown = decks.flatMap((deck) => shownOfMasters(deck).map((entry) => ({ deck, entry })));
const s = split(shown.map(({ entry }) => entry));
say('## Master auf den Folien (zusammengesetzt, `masterElements`)');
say();
say(
  `${s.all} Teile von Mastern auf ${new Set(shown.map(({ deck, entry }) => `${deck.file.name}/${entry.page}`)).size} Folien: ` +
    `Browser ${s.browser} (${pct(s.browser, s.all)}), LibreOffice-Bild je Teil ${s.lo} (${pct(s.lo, s.all)}).`,
);
say();
table(
  ['Grund (LibreOffice-Teil)', 'Teile', 'Decks'],
  tally(
    shown.filter(({ entry }) => entry.drawnBy !== 'browser'),
    ({ entry }) => entry.why ?? '?',
  ).map(([why, n]) => [
    why,
    n,
    new Set(
      shown
        .filter(({ entry }) => entry.drawnBy !== 'browser' && entry.why === why)
        .map(({ deck }) => deck.file.name),
    ).size,
  ]),
);
table(
  ['Deck', 'Folien', 'Folien mit LibreOffice-Teil vom Master'],
  decks
    .filter((deck) => shownOfMasters(deck).some((entry) => entry.drawnBy !== 'browser'))
    .map((deck) => [
      deck.file.name,
      deck.slides,
      new Set(
        shownOfMasters(deck)
          .filter((entry) => entry.drawnBy !== 'browser')
          .map((entry) => entry.page),
      ).size,
    ]),
);

console.info(lines.join('\n'));
if (jsonOut)
  await writeFile(
    jsonOut,
    JSON.stringify(
      decks.map((deck) => ({
        group: deck.file.group,
        name: deck.file.name,
        slides: deck.slides,
        error: deck.error,
        entries: deck.entries,
      })),
    ),
  );
