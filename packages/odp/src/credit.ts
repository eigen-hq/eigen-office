import type { ImageCredit, PhotoProvider } from '@slider/shared';
import { childrenOf, element, removeChild, tagOf, textNode, textOf, type XmlNode } from './xml';

/*
 * Stock photos keep their credit in the file: the frame's description (`svg:desc`, the „Alt
 * text“ of office suites) names the photographer and links the photo, so it travels with the
 * picture wherever the file goes – and Slider reads it back to show the credit.
 */

/** Each photo service by the name its credits carry, and the host its links lead to. */
const SOURCES = {
  unsplash: { name: 'Unsplash', host: String.raw`unsplash\.com` },
  pexels: { name: 'Pexels', host: String.raw`(?:www\.)?pexels\.com` },
} as const satisfies Record<PhotoProvider, { name: string; host: string }>;

const CREDITS = Object.entries(SOURCES).map(([source, { name, host }]) => {
  const link = String.raw`(https://${host}/[^\s)]+)`;
  return {
    source: source as PhotoProvider,
    pattern: new RegExp(String.raw`^Foto von (.+) \(${link}\) auf ${name} \(${link}\)$`),
  };
});
/** A description Slider wrote: it goes when the picture changes. */
const isOwn = (text: string) => CREDITS.some(({ pattern }) => pattern.test(text));

const creditText = (credit: ImageCredit): string =>
  `Foto von ${credit.name} (${credit.profileUrl}) auf ${SOURCES[credit.source ?? 'unsplash'].name} (${credit.photoUrl})`;

const descriptionsOf = (frame: XmlNode) =>
  childrenOf(frame).filter((child) => tagOf(child) === 'svg:desc');

const textIn = (node: XmlNode) =>
  childrenOf(node)
    .map((child) => textOf(child) ?? '')
    .join('');

/** The stock photo credit of a picture frame, if it has one. */
export function readCredit(frame: XmlNode): ImageCredit | null {
  for (const description of descriptionsOf(frame)) {
    const text = textIn(description).trim();
    for (const { source, pattern } of CREDITS) {
      const match = pattern.exec(text);
      if (!match) continue;
      const credit = { name: match[1]!, profileUrl: match[2]!, photoUrl: match[3]! };
      // Unsplash's credits stay as they were before there were others.
      return source === 'unsplash' ? credit : { ...credit, source };
    }
  }
  return null;
}

/**
 * Sets a frame's credit when its picture changed: an old one goes; a new one comes after the
 * picture and its title – where ODF puts the description – and replaces any description (it was
 * about the old picture). Without one, descriptions written by people stay.
 */
export function writeCredit(frame: XmlNode, credit: ImageCredit | null): void {
  const text = credit ? creditText(credit) : null;
  for (const description of descriptionsOf(frame)) {
    if (text || isOwn(textIn(description).trim())) removeChild(frame, description);
  }
  if (!text) return;
  const children = childrenOf(frame);
  const after = children.findLastIndex((child) =>
    ['draw:image', 'svg:title', 'draw:text-box'].includes(tagOf(child) ?? ''),
  );
  children.splice(after + 1, 0, element('svg:desc', {}, [textNode(text)]));
}
