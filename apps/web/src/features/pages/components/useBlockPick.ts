import type { Node as PMNode } from '@tiptap/pm/model';
import { NodeSelection } from '@tiptap/pm/state';
import type { NodeViewProps } from '@tiptap/react';
import { createContext, useContext } from 'react';

/** The page typable now („Schreiben“ or a drawing tool) – what its blocks may offer goes by it. */
export const PageEditingContext = createContext(false);
/** One may change the page, whatever tool is in hand – what its menus offer goes by it. */
export const PageMayEditContext = createContext(false);
export const usePageMayEdit = () => useContext(PageMayEditContext);
const usePageEditing = () => useContext(PageEditingContext);

/** The drawing's key a block's view holds (`registerInk`); null for anything else. */
export const InkKeyContext = createContext<string | null>(null);

export function useInkKey(): string {
  const key = useContext(InkKeyContext);
  if (!key) throw new Error('useInkKey outside a drawing');
  return key;
}

/** The node a block's view draws (its Tiptap node view's props). */
export const PageNodeContext = createContext<NodeViewProps | null>(null);

export function usePageNode(): NodeViewProps {
  const props = useContext(PageNodeContext);
  if (!props) throw new Error('usePageNode outside a page node view');
  return props;
}

/**
 * A block that is not text (a live block, a table, what is kept as written): on a page one may
 * change a click picks it whole, ⌫ or Entf deletes it – as a picture in a text. Read only, nothing.
 */
export function useBlockPick() {
  const props = usePageNode();
  const editable = usePageEditing();
  const { editor, getPos, selected } = props;

  const at = () => {
    const pos = getPos();
    return typeof pos === 'number' ? pos : null;
  };
  const pick = (_event?: { shiftKey: boolean }) => {
    const pos = at();
    if (!editable || pos === null) return;
    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)));
    editor.view.focus();
  };
  /** Its attributes changed (the text kept as written, typed in its own field). */
  const setAttrs = (attrs: Record<string, unknown>) => props.updateAttributes(attrs);
  /** Something else in its place, picked as it. */
  const replace = (node: PMNode) => {
    const pos = at();
    if (pos === null) return;
    const tr = editor.state.tr.replaceWith(pos, pos + props.node.nodeSize, node);
    tr.setSelection(NodeSelection.create(tr.doc, pos));
    editor.view.dispatch(tr);
  };
  return {
    editable,
    picked: editable && selected,
    pick,
    editor,
    node: props.node,
    setAttrs,
    replace,
    remove: () => props.deleteNode(),
  };
}
