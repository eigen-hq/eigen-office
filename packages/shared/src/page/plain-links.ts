import { Fragment, type Node as PMNode } from '@tiptap/pm/model';
import { pageSchema } from './schema';
import type { Line } from './units';
import { readPage, writePage } from './write';

/*
 * What an AI writes into a page asks no address by itself: a chip or a card is looked up as soon
 * as it is on screen, and words the AI read in a mail or a file could make it write an address that
 * carries what it knows to someone outside. So its addresses are written as links
 * (`[https://…](https://…)`), which only a click opens. Found with the page's own reader – what it
 * would not show as a chip or card (code, a table, a link's words) stays as written.
 */

/** The addresses a page shows as chips or cards. */
export function webAddressesOf(lines: readonly Line[]): Set<string> {
  const urls = new Set<string>();
  readPage(lines).descendants((node) => {
    if (isWeb(node)) urls.add(String(node.attrs.url));
  });
  return urls;
}

const isWeb = (node: PMNode) => node.type.name === 'webChip' || node.type.name === 'webCard';

/** The address as a link's words; what would end the link early in Markdown is encoded. */
const linkTo = (url: string) => {
  const href = url.replace(/\\/g, '%5C').replace(/`/g, '%60');
  return pageSchema.text(href, [pageSchema.marks.link!.create({ href })]);
};

function plain(node: PMNode, known: ReadonlySet<string>): PMNode {
  if (isWeb(node)) {
    const url = String(node.attrs.url);
    if (known.has(url)) return node;
    const link = linkTo(url);
    return node.type.name === 'webCard' ? pageSchema.nodes.paragraph!.create(null, link) : link;
  }
  if (node.isLeaf) return node;
  const children: PMNode[] = [];
  let changed = false;
  node.forEach((child) => {
    const next = plain(child, known);
    changed ||= next !== child;
    children.push(next);
  });
  return changed ? node.copy(Fragment.from(children)) : node;
}

/**
 * A page's lines with every address not `known` as a link instead of a chip or card; the blocks
 * without one stay as they stand. `known`: those the page showed before the AI wrote.
 */
export function withPlainLinks(lines: readonly Line[], known: ReadonlySet<string>): Line[] {
  const page = readPage(lines);
  const next = plain(page, known);
  return next === page ? [...lines] : writePage(lines, next);
}

/** The same for a page's whole text, `before` its text until now. */
export function textWithPlainLinks(text: string, before = ''): string {
  const linesOf = (from: string): Line[] =>
    from.split(/\r?\n/).map((line, index) => ({ id: `L${index + 1}`, text: line }));
  const lines = linesOf(text);
  const out = withPlainLinks(lines, webAddressesOf(linesOf(before)));
  const same =
    out.length === lines.length && out.every((line, index) => line.text === lines[index]!.text);
  return same ? text : out.map((line) => line.text).join('\n');
}
