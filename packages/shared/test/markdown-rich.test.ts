import { describe, expect, it } from 'vitest';
import { markdownToRich } from '../src/markdown-rich';

type Node = {
  type: string;
  children?: Node[];
  text?: string;
  format?: number;
  [key: string]: unknown;
};
const blocks = (markdown: string) => (markdownToRich(markdown) as { root: Node }).root.children!;

describe('Markdown as rich text', () => {
  it('turns headings, lists, emphasis and links into Lexical nodes', () => {
    const [heading, para, bullets, numbers] = blocks(
      '# Ergebnis\n\nUmsatz **4,2 Mio.** und *kursiv*, siehe [Quelle](https://example.org).\n\n- eins\n  - darin\n- zwei\n1. erstens\n2. zweitens',
    );
    expect(heading).toMatchObject({ type: 'heading', tag: 'h1' });
    expect(
      para!.children!.map((child) => [child.type, child.text ?? '', Number(child.format) || 0]),
    ).toEqual([
      ['text', 'Umsatz ', 0],
      ['text', '4,2 Mio.', 1],
      ['text', ' und ', 0],
      ['text', 'kursiv', 2],
      ['text', ', siehe ', 0],
      ['link', '', 0],
      ['text', '.', 0],
    ]);
    expect(para!.children![5]).toMatchObject({ url: 'https://example.org' });
    // A list of another kind is its own list, the bullets kept; a nested one sits in its item.
    expect(bullets).toMatchObject({ type: 'list', listType: 'bullet' });
    expect(bullets!.children).toHaveLength(3);
    expect(bullets!.children![1]!.children![0]).toMatchObject({ type: 'list' });
    expect(numbers).toMatchObject({ type: 'list', listType: 'number' });
    expect(numbers!.children).toHaveLength(2);

    // Words with underscores stay words; a bare address is a link.
    const [snake] = blocks('file_name_v2 auf https://slider.app/x');
    expect(snake!.children!.map((child) => child.type)).toEqual(['text', 'link']);
    expect(snake!.children![0]!.text).toBe('file_name_v2 auf ');
    // A task list's box is the item's `checked`, its words without the box; others have none.
    const [tasks] = blocks('- [x] fertig\n- [ ] offen\n- normal');
    expect(tasks!.children!.map((item) => [item.checked, item.children![0]!.text])).toEqual([
      [true, 'fertig'],
      [false, 'offen'],
      [undefined, 'normal'],
    ]);
  });
});
