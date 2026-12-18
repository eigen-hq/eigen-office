/**
 * The form both sides compare in: lower case, without accents (`é` → `e`), so "Umsatz" finds
 * "umsätze" as the title filter does.
 */
export const searchFold = (text: string): string =>
  text.toLocaleLowerCase('de').normalize('NFKD').replace(/\p{M}/gu, '');
