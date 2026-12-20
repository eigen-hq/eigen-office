/**
 * A mail's closing line – what the reply parser does not know: „Beste Grüße“, „Mit freundlichen
 * Grüßen“, „LG“, „VG“, „MfG“, „Danke“, „Tschüss“ … and the English ones it misses („Best“,
 * „Thanks“, „Kind regards“).
 */
export const CLOSING =
  /^((mit|und)\s+)?((freundlichen|freundliche|besten|beste|viele|vielen|liebe|lieben|herzliche|herzlichen|schöne|schönen|sonnige|sonnigen)\s+)?(grüße|grüßen|gruß|grüsse|grüssen|gruss)(?=$|[\s,!.])|^(lg|vg|mfg|bg|best|cheers|thanks|danke|ciao|tschüss)(?=$|[\s,!.])|^((best|kind|warm|warmest)\s+)?regards(?=$|[\s,!.])/i;

/** A closing is a short line: a longer one that starts so is a sentence („Danke für …“). */
export const MAX_CLOSING_LENGTH = 40;

export const isClosing = (line: string): boolean =>
  line.length <= MAX_CLOSING_LENGTH && CLOSING.test(line);
