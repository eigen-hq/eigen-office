import { attr, setAttr, tagOf, type XmlNode } from './xml';

/*
 * ODF 1.2 says an angle without a unit is in degrees; OpenOffice and LibreOffice before 7 wrote
 * tenths of a degree there. Impress reads a gradient's and a transparency gradient's
 * `draw:angle` without a unit as tenths only in a file of ODF before 1.2, or of 1.2 written by
 * those programs (tdf#89475; probed: „900“ in a file of LibreOffice 26.8 lies as 900°). The
 * reader takes tenths (`degrees` in fills.ts); in a file of the newer kind such angles are given
 * their unit on opening, so the file reads – and is written back – as Impress reads it. A hatch's
 * `draw:rotation` Impress reads as tenths in any file (probed): left as it is.
 */

/** Whether Impress reads a gradient's angle without a unit in this file as tenths of a degree. */
export function tenthAngles(version: string | undefined, generator: string | undefined): boolean {
  const odf = Number.parseFloat(version ?? '1.1');
  if (!(odf >= 1.2)) return true;
  if (odf > 1.2) return false;
  if (!generator) return false;
  if (/^(OpenOffice\.org|StarOffice|OpenOffice\/|Apache_OpenOffice)/i.test(generator)) return true;
  const libre = /^LibreOffice[^/]*\/(\d+)\./.exec(generator);
  return !!libre && Number(libre[1]) < 7;
}

/** Gives the gradients' angles without a unit in `elements` theirs: degrees (see above). */
export function unitAngles(elements: Iterable<XmlNode>): void {
  for (const node of elements) {
    const tag = tagOf(node);
    if (tag !== 'draw:gradient' && tag !== 'draw:opacity') continue;
    const angle = attr(node, 'draw:angle');
    if (angle && /^-?[\d.]+$/.test(angle.trim())) setAttr(node, 'draw:angle', `${angle.trim()}deg`);
  }
}
