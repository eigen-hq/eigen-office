const UMLAUTS: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };
const ACCENTS = new RegExp('[\\u0300-\\u036f]', 'g');

/** Lower case, without accents: `Glühbirne` → `gluehbirne`, `Straße` → `strasse`, `é` → `e`. */
export const fold = (text: string) =>
  text
    .toLowerCase()
    .replace(/[äöüß]/g, (letter) => UMLAUTS[letter] ?? letter)
    .normalize('NFD')
    .replace(ACCENTS, '');
