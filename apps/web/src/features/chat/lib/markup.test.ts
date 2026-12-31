import { createEditor } from 'lexical';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { OwnEmojiText } from '@/components/own-emoji';
import { setOwnEmoji } from '@/lib/workspace-emoji';
import { MessageText } from '../components/MessageText';
import { markupLines, markupPlain, markupRuns, markupTrim } from './markup';
import { $getMarkup, $setMarkup, RICH_MARKUP_NODES } from './rich-markup';

// The words between the @-names as they are: their chips need the chats around them.
vi.mock('../components/LinkedText', () => ({ LinkedText: ({ text }: { text: string }) => text }));

/** The text put into the editor and read back out of it. */
function throughEditor(text: string): string {
  const editor = createEditor({
    nodes: RICH_MARKUP_NODES,
    onError: (error) => {
      throw error;
    },
  });
  editor.update(() => $setMarkup(text), { discrete: true });
  return editor.getEditorState().read($getMarkup);
}

describe('Chat markup', () => {
  it('reads lines and marks as MessageText shows them', () => {
    expect(
      markupLines('# Titel\n## Teil\n> zitiert\n- a\n3. b\n```\n- kein Punkt\n```\n#tag').map(
        (line) => line.kind,
      ),
    ).toEqual(['heading', 'heading', 'quote', 'bullet', 'number', 'code', 'code', 'code', 'text']);
    expect(
      markupRuns(
        '**fett _und kursiv_** <u>unter</u> [Seite](https://a.de/x) `**roh**` snake_case_name',
      ),
    ).toEqual([
      {
        kind: 'bold',
        runs: [
          { kind: 'text', text: 'fett ' },
          { kind: 'italic', runs: [{ kind: 'text', text: 'und kursiv' }] },
        ],
      },
      { kind: 'text', text: ' ' },
      { kind: 'underline', runs: [{ kind: 'text', text: 'unter' }] },
      { kind: 'text', text: ' ' },
      { kind: 'link', url: 'https://a.de/x', runs: [{ kind: 'text', text: 'Seite' }] },
      { kind: 'text', text: ' ' },
      { kind: 'code', text: '**roh**' },
      { kind: 'text', text: ' snake_case_name' },
    ]);
    // Not a link where the address is not the web's.
    expect(markupRuns('[x](javascript:alert(1))')).toEqual([
      { kind: 'text', text: '[x](javascript:alert(1))' },
    ]);
    expect(
      markupPlain('# Plan\n**Montag** um `8`\n```js\nlet a\n```\n- [Liste](https://a.de)'),
    ).toBe('Plan\nMontag um 8\nlet a\nListe');
    // Italic inside a word as the field writes it; a list point or quote left empty is not sent.
    expect(markupRuns('wo*rt*e')[1]).toEqual({
      kind: 'italic',
      runs: [{ kind: 'text', text: 'rt' }],
    });
    expect(markupTrim('Liste:\n- a\n- \n>  \n')).toBe('Liste:\n- a');
    expect(markupTrim('Wie viele?\n3.')).toBe('Wie viele?\n3.');
    expect([markupTrim('- '), markupTrim('>')]).toEqual(['', '']);
    // Web addresses stay whole, marks and brackets in them too; lines ended \r\n read the same.
    expect(
      markupRuns('https://x.de/a*b*c und www.x.de/_next_/y [Foo](https://w.de/Foo_(bar))'),
    ).toEqual([
      { kind: 'text', text: 'https://x.de/a*b*c und www.x.de/_next_/y ' },
      { kind: 'link', url: 'https://w.de/Foo_(bar)', runs: [{ kind: 'text', text: 'Foo' }] },
    ]);
    expect(markupLines('- a\r\n> b').map((line) => line.kind)).toEqual(['bullet', 'quote']);
    // The workspace's own emoji by name; an unknown one stays as written.
    setOwnEmoji({
      urls: new Map([['party', '/files/p.png']]),
      names: ['party'],
      canAdd: false,
    });
    expect(
      renderToStaticMarkup(createElement(OwnEmojiText, { text: 'Ja:party: :weg: 10:30:15' })),
    ).toMatch(/Ja<img src="\/files\/p\.png" alt=":party:"[^>]*\/> :weg: 10:30:15$/);
    setOwnEmoji(null);

    // An agent named with @ is a link to its page – a person's name goes first, and one not
    // given (not seen) stays plain words.
    const anna = { type: 'owner', id: 'u1', name: 'Anna Berg', color: 'blue' } as const;
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(MessageText, {
          text: '@Ablage ordnen fass zusammen, @Anna schau, @Fremd',
          people: [anna],
          me: { ...anna, id: 'u2', name: 'Ben' },
          agents: [
            { title: 'Ablage ordnen', to: '/agent/1' },
            { title: 'Anna', to: '/agent/2' },
          ],
        }),
      ),
    );
    expect(html).toMatch(/<a [^>]*href="\/agent\/1"[^>]*>@Ablage ordnen<\/a>/);
    expect(html).not.toContain('/agent/2');
    expect(html).toContain('@Fremd');
  });

  it('comes out of the editor as it went in', () => {
    for (const text of [
      '',
      'Hallo',
      'zwei\nZeilen\n\nund eine leere',
      '@Anna Schmidt schau mal, anna@firma.de und https://slider.app/x?a=1.',
      'snake_case und 2 * 3 und ~ungefähr',
      '**fett** _kursiv_ <u>unter</u> ~~durch~~ `Code` **_beides_**',
      '[Seite](https://a.de/x) und https://b.de',
      '# Titel\n## Teil\ntext',
      '> eins\n> zwei\n>\ndanach',
      '- a\n- **b**\n\n1. eins\n2. zwei',
      '3. drei\n4. vier\n- dann Punkte',
      '```\n**roh** und - kein Punkt\n\n# keine Überschrift\n```\nund weiter',
      'ein ``` ohne Ende\n- Punkt',
      'wo*rt*e und *@Anna* und **_beides_**',
      '*snake_case* und **a**_b_ und [Foo](https://w.de/Foo_(bar))',
    ])
      expect(throughEditor(text)).toBe(text);
    // Ways of writing the same are written the one way.
    expect(throughEditor('* a\n• b\n*kursiv*\n### klein\n_@Anna_')).toBe(
      '- a\n- b\n_kursiv_\n## klein\n*@Anna*',
    );
  });
});
