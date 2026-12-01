import type { ElementLink } from '@slider/shared';
import { isTiltMark } from './tilt';
import { attr, childrenOf, decode, tagOf, textOf, type XmlNode } from './xml';

/*
 * Where a click on a shape goes when presenting (`EditableElement.link`), and its text for
 * assistive technology (`EditableElement.alt`). ODF gives a shape a link two ways: a hyperlink
 * around it (`draw:a`, `xlink:href`) or a click action of its own (`office:event-listeners` ›
 * `presentation:event-listener` on `dom:click`). Only what a show may follow: the web, mail, a
 * slide of the deck, the next, previous, first or last one – never a program, file or script.
 */

const WEB = /^(?:https?:|mailto:)/i;

const STEPS: Record<string, Extract<ElementLink, { step: unknown }>['step']> = {
  'next-page': 'next',
  'previous-page': 'previous',
  'first-page': 'first',
  'last-page': 'last',
};

/** A link's target among the deck's pages (`#name`, LibreOffice's `#page2` / `#Slide 2` too). */
function targetOf(href: string, pageNames: readonly string[]): ElementLink | undefined {
  const value = href.trim();
  if (WEB.test(value)) return { url: value };
  if (!value.startsWith('#')) return undefined;
  const name = value.slice(1);
  const named = pageNames.indexOf(name);
  if (named >= 0) return { slide: named };
  const numbered = /^(?:page|slide|folie)\s*(\d+)$/i.exec(name);
  const index = numbered ? Number(numbered[1]) - 1 : -1;
  return index >= 0 && index < pageNames.length ? { slide: index } : undefined;
}

/**
 * Where a click on `shape` goes: the hyperlink around it (`link`, its `draw:a`), else its own
 * click action. `undefined`: nowhere a show follows.
 */
export function elementLinkOf(
  shape: XmlNode,
  link: XmlNode | undefined,
  pageNames: readonly string[],
): ElementLink | undefined {
  const href = link && attr(link, 'xlink:href');
  if (href) return targetOf(decode(href), pageNames);
  const listeners = childrenOf(shape).find((child) => tagOf(child) === 'office:event-listeners');
  for (const listener of listeners ? childrenOf(listeners) : []) {
    if (tagOf(listener) !== 'presentation:event-listener') continue;
    if (attr(listener, 'script:event-name') !== 'dom:click') continue;
    const action = attr(listener, 'presentation:action') ?? 'none';
    const step = STEPS[action];
    if (step) return { step };
    const target = attr(listener, 'xlink:href');
    if (action === 'show' && target) return targetOf(decode(target), pageNames);
  }
  return undefined;
}

/** At most this long: an alternative text, not a document. */
const MAX_ALT = 2_000;

/**
 * Its text for assistive technology: `svg:title`, then `svg:desc` – Slider's own tilt mark
 * (`tilt.ts`) is none.
 */
export function elementAltOf(shape: XmlNode): string | undefined {
  const read = (tag: string) =>
    childrenOf(shape)
      .filter((child) => tagOf(child) === tag)
      .map((child) => childrenOf(child).map(textOf).join('').trim())
      .find((text) => text && !isTiltMark(text));
  const alt = [read('svg:title'), read('svg:desc')].filter(Boolean).join(' – ');
  return alt ? alt.slice(0, MAX_ALT) : undefined;
}
