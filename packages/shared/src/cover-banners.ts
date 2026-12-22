/**
 * Banners of our own to pick (`scripts/cover-images.ts`, `cover-art.ts`): drawn from seeded code,
 * long as the head, in the light of the hour – morning to night, light and dark (`bannerUrl`).
 * First the posters – one colour, its grain, one long thing in the middle –, then the art styles;
 * none looks like a photograph (the user, 2026-12-22). Those no longer offered (Wolken, Berge,
 * Meer, Gräser, Aquarell, Regen, Seide, Holzschnitt, Papierschnitt) still show where one picked
 * them; the fixed colourings are gone, their motif shows in the light of the hour instead. The
 * pictures of the pages' „Alle“ are not among them (`PAGE_COVERS` in apps/web).
 * Kept by name (`MailboxCover.preset`), not as an upload.
 */
export const COVER_BANNERS = [
  { preset: 'concorde-tag', label: 'Concorde' },
  { preset: 'zeppelin-tag', label: 'Zeppelin' },
  { preset: 'rakete-tag', label: 'Rakete' },
  { preset: 'saturn-tag', label: 'Saturn' },
  { preset: 'zug-tag', label: 'Schnellzug' },
  { preset: 'renner-tag', label: 'Rennwagen' },
  { preset: 'kreuzer-tag', label: 'Straßenkreuzer' },
  { preset: 'achter-tag', label: 'Ruderachter' },
  { preset: 'wal-tag', label: 'Blauwal' },
  { preset: 'dackel-tag', label: 'Dackel' },
  { preset: 'stift-tag', label: 'Bleistift' },
  { preset: 'bruecke-tag', label: 'Hängebrücke' },
  { preset: 'stern-tag', label: 'Sternenhimmel' },
  { preset: 'mohn-tag', label: 'Mohnfeld' },
  { preset: 'seerosen-tag', label: 'Seerosen' },
  { preset: 'tusche-tag', label: 'Tusche' },
  { preset: 'blatt-tag', label: 'Scherenschnitt' },
  { preset: 'glas-tag', label: 'Buntglas' },
  { preset: 'riso-tag', label: 'Risografie' },
  { preset: 'pixel-tag', label: 'Pixel' },
  { preset: 'bauhaus-tag', label: 'Bauhaus' },
  { preset: 'deco-tag', label: 'Art déco' },
  { preset: 'opart-tag', label: 'Op-Art' },
  { preset: 'marmor-tag', label: 'Marmor' },
  { preset: 'strom-tag', label: 'Strömung' },
] as const;

/** A banner still offered, by its name. */
export type CoverBanner = (typeof COVER_BANNERS)[number]['preset'];
export const COVER_BANNER_PRESETS = COVER_BANNERS.map((banner) => banner.preset);

/**
 * The banner a new area gets (the user, 2026-12-22): any of them, one no other wears (`worn`)
 * while there is one.
 */
export function randomCoverBanner(worn: readonly (string | null | undefined)[] = []): CoverBanner {
  const free = COVER_BANNER_PRESETS.filter((preset) => !worn.includes(preset));
  const from = free.length > 0 ? free : COVER_BANNER_PRESETS;
  return from[Math.floor(Math.random() * from.length)] ?? 'stift-tag';
}
