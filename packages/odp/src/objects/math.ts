import { MATH_ATTRIBUTES, MATH_ELEMENTS, type MathNode } from '@slider/shared';
import { attr, childrenOf, tagOf, textOf, type XmlNode, type XmlPart } from '../xml';

/*
 * A formula object (`Object 1/content.xml` holding `math:math`, LibreOffice Math) as a tree of
 * MathML Core elements the browser draws (`FormulaView`) – rebuilt from what is allowed, never
 * the file's markup itself: no other element, attribute, link or event gets through.
 */

const ELEMENTS = new Set<string>(MATH_ELEMENTS);
const ATTRIBUTES = new Set<string>(MATH_ATTRIBUTES);
/** Elements whose first child is the formula and the rest its other forms (StarMath source). */
const WRAPPERS = new Set(['semantics']);
const MAX_NODES = 5000;
const MAX_DEPTH = 64;

/** The formula of an object's content, `null` when it holds none. */
export function readFormula(content: XmlPart): MathNode | null {
  const root = content.nodes.find((node) => localName(node) === 'math');
  if (!root) return null;
  const budget = { left: MAX_NODES };
  const math = mathOf(root, budget, 0);
  return math && typeof math !== 'string' && math.children.length > 0 ? math : null;
}

/** Its tag without a prefix (`math:mi`, `mi`), or `null` for text. */
function localName(node: XmlNode): string | null {
  const tag = tagOf(node);
  return tag === null ? null : tag.slice(tag.indexOf(':') + 1);
}

function mathOf(node: XmlNode, budget: { left: number }, depth: number): MathNode | null {
  if (budget.left-- <= 0 || depth > MAX_DEPTH) return null;
  let name = localName(node);
  let source = node;
  // `semantics`: the formula is its first element, the rest annotations.
  while (name && WRAPPERS.has(name)) {
    const first = childrenOf(source).find((child) => localName(child) !== null);
    if (!first) return null;
    source = first;
    name = localName(first);
  }
  if (!name || !ELEMENTS.has(name)) return null;
  const attributes: MathNode['attributes'] = {};
  for (const key of ATTRIBUTES) {
    const value = attr(source, key);
    if (value !== undefined && value.length <= 100)
      attributes[key as keyof typeof attributes] = value;
  }
  const children: MathNode['children'] = [];
  for (const child of childrenOf(source)) {
    const text = textOf(child);
    if (text !== null) {
      if (text.trim()) children.push(text.slice(0, 2000));
      continue;
    }
    const inner = mathOf(child, budget, depth + 1);
    if (inner) children.push(inner);
    if (children.length >= 500) break;
  }
  return {
    tag: name as MathNode['tag'],
    ...(Object.keys(attributes).length > 0 && { attributes }),
    children,
  };
}
