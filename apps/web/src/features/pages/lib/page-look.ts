import type { PageCardSize } from '@slider/shared/page';
import type { EditorState, Transaction } from '@tiptap/pm/state';
import { cardInstead } from './web-links';

/** How a page is shown on another: its link in the text, or a widget of a size on its own line. */
export type PageLook = 'link' | PageCardSize;

/** The page at `pos` (its link or its widget) shown the other way; `null`: as it is already. */
export function setPageLook(state: EditorState, pos: number, look: PageLook): Transaction | null {
  const node = state.doc.nodeAt(pos);
  const { nodes } = state.schema;
  if (!node) return null;
  const { target, name } = node.attrs;
  const { tr } = state;
  if (node.type === nodes.pageCard) {
    if (look === node.attrs.size) return null;
    if (look !== 'link') return tr.setNodeAttribute(pos, 'size', look);
    const link = nodes.pageLink!.create({ kind: 'file', target, name });
    return tr.replaceWith(pos, pos + node.nodeSize, nodes.paragraph!.create(null, link));
  }
  if (node.type !== nodes.pageLink || look === 'link') return null;
  const card = nodes.pageCard!.create({ target, name, size: look });
  return cardInstead(tr, pos, pos + node.nodeSize, card);
}
