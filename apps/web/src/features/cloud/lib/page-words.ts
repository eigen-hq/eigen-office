/* What a page on screen says, read from its text as it stands. */

/** Not the page's own words: others' carets with their names, lists that fill themselves, diagrams, code. */
const NOT_WORDS = '.page-caret, .page-live, .page-diagram, .page-diagram-embed, pre, svg, button';
/** As much as the server gives of a page in a list (`EXCERPT_CHARS`). */
const MOST = 600;

/** A block's own words. */
function textOf(block: Element): string {
  const walk = document.createTreeWalker(
    block,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    (node) =>
      !(node instanceof Element)
        ? NodeFilter.FILTER_ACCEPT
        : node.matches(NOT_WORDS)
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_SKIP,
  );
  if (block.matches(NOT_WORDS)) return '';
  let text = '';
  let last: Element | null = null;
  while (walk.nextNode()) {
    // Lines of their own inside a block (a list's items): a space between them.
    const line = walk.currentNode.parentElement?.closest('p, li, td, th, h1, h2, h3, h4') ?? null;
    if (last && line !== last) text += ' ';
    last = line;
    text += walk.currentNode.nodeValue ?? '';
  }
  return text.trim();
}

/** What is written on a block by hand, once it is read (`InkReader`). */
const saidIn = (block: Element) => block.querySelector('[data-said]')?.getAttribute('data-said');

/**
 * The first line with words in it, as it reads – where a block says nothing, what is written on it by
 * hand (`InkReader`): that ink stands before its block.
 */
export function firstLineOf(root: HTMLElement): string {
  const said = (block: Element) => saidIn(block)?.split(' / ')[0]?.trim() ?? '';
  let over = '';
  for (const block of root.querySelectorAll('.page-body > *')) {
    if (block.matches('.page-ink-over')) {
      over ||= said(block);
      continue;
    }
    const line = textOf(block) || said(block) || over;
    if (line) return line;
  }
  return over;
}

/** The top of the page's words, as the list has them from the server (`excerpt`). */
export function topWordsOf(root: HTMLElement): string {
  let words = '';
  for (const block of root.querySelectorAll('.page-body > *')) {
    words += ` ${textOf(block) || (saidIn(block)?.replaceAll(' / ', ' ') ?? '')}`;
    if (words.length > MOST) break;
  }
  return words.replace(/\s+/g, ' ').trim().slice(0, MOST);
}
