import { $generateHtmlFromNodes, $generateNodesFromDOM } from '@lexical/html';
import {
  $createParagraphNode,
  $getRoot,
  $isDecoratorNode,
  $isElementNode,
  $isTextNode,
  type ElementNode,
  type LexicalNode,
  TextNode,
  type DOMConversionMap,
  type LexicalEditor,
} from 'lexical';

/*
 * A mail's words as written with fonts, colours and places (`MailSend.html`), as the editor holds
 * them and back: Lexical's own HTML both ways (`@lexical/html`). Its `markup` stays the same
 * words without them (the plain part, the list's snippet, the AI).
 */

/** What of a text's own style a mail keeps: its font, size and colours. */
const KEPT = ['font-family', 'font-size', 'color', 'background-color'] as const;

/** The tags Lexical reads text formats from: their style is kept on the words as well. */
const STYLED = ['span', 'b', 'strong', 'em', 'i', 'u', 's', 'code', 'mark', 'sub', 'sup', 'font'];

/**
 * Lexical's own reading of these tags (bold, italic …), and their font, size and colours kept on
 * the words – it drops those on its own.
 */
export function styledImport(): DOMConversionMap {
  const own = TextNode.importDOM?.() ?? {};
  return Object.fromEntries(
    STYLED.map((tag) => [
      tag,
      (element: HTMLElement) => {
        const inner = own[tag]?.(element) ?? null;
        return {
          priority: 4 as const,
          conversion: (dom: HTMLElement) => {
            const out = inner ? inner.conversion(dom) : { node: null };
            const css = KEPT.map((name) => [name, dom.style.getPropertyValue(name)] as const)
              .filter(([, value]) => value)
              .map(([name, value]) => `${name}: ${value}`)
              .join('; ');
            if (!css || !out) return out;
            const before = out.forChild;
            return {
              ...out,
              forChild: (child, parent) => {
                const node = before ? before(child, parent) : child;
                if (node && $isTextNode(node))
                  node.setStyle([node.getStyle(), css].filter(Boolean).join('; '));
                return node;
              },
            };
          },
        };
      },
    ]),
  );
}

/** The words as HTML for a mail: the field's own classes left out (they mean nothing there). */
export function $getHtml(editor: LexicalEditor): string {
  const dom = new DOMParser().parseFromString($generateHtmlFromNodes(editor, null), 'text/html');
  for (const element of dom.body.querySelectorAll('[class]')) element.removeAttribute('class');
  return dom.body.innerHTML;
}

/** Puts `html` (a mail's words as written) into the field in place of what it holds. */
export function $setHtml(editor: LexicalEditor, html: string): void {
  const dom = new DOMParser().parseFromString(html, 'text/html');
  const root = $getRoot().clear();
  // Words outside a paragraph (HTML without one): into one – the root holds blocks only.
  let loose: ElementNode | null = null;
  for (const node of $generateNodesFromDOM(editor, dom) as LexicalNode[]) {
    const block = ($isElementNode(node) && !node.isInline()) || $isDecoratorNode(node);
    if (block) {
      loose = null;
      root.append(node);
    } else {
      if (!loose) root.append((loose = $createParagraphNode()));
      loose.append(node);
    }
  }
  if (root.getChildrenSize() === 0) root.append($createParagraphNode());
}
