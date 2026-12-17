import { OdpDocument, OdpError } from '@slider/odp';
import { notAPowerPoint } from '../http/errors';

/*
 * An ODP (OpenDocument presentation, from a link or an upload) as a deck that stays an ODP
 * and can be edited in Slider (BER-177). For the import it reads like a PDF review deck: every
 * slide a page without a slide id (matched by what it shows), its elements the boxes.
 * The server Chrome draws its pictures (`services/eigen-slides.ts`).
 */

/**
 * An ODP as Slider keeps it: every element with an id, without links a drawing could follow
 * out of the file. A file that is no readable presentation is `not_a_powerpoint`.
 */
export async function prepareOdp(bytes: Uint8Array): Promise<Uint8Array> {
  try {
    const document = await OdpDocument.open(bytes);
    document.ensureIds();
    document.removeExternalLinks();
    return document.changed ? await document.toBytes() : bytes;
  } catch (error) {
    if (error instanceof OdpError) {
      throw notAPowerPoint(
        error.code === 'unsupported'
          ? 'Das ist keine Präsentation – Slider öffnet ODP-Präsentationen, aber keine Texte oder Tabellen im ODF-Format.'
          : 'Slider konnte die Präsentation nicht lesen – ist sie beschädigt oder passwortgeschützt?',
      );
    }
    throw error;
  }
}
