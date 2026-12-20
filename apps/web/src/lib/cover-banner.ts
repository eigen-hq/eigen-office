/**
 * Our banners' pictures (`scripts/cover-images.ts`). Most have one light and one dark picture; the
 * banners of the hour (`isTimed`) have both for each part of the day, and the head shows the
 * one of the hour (the user, 2026-12-20).
 */
export type DayPart = 'morgen' | 'vormittag' | 'mittag' | 'nachmittag' | 'abend' | 'nacht';

/** Banners that follow the hour: every motif's `<motif>-tag`. */
const isTimed = (preset: string) => preset.endsWith('-tag');

/** The part of the day at a time: morning from 5, forenoon 8, noon 11, afternoon 14, evening 17, night 21. */
export function dayPartAt(date: Date): DayPart {
  const hour = date.getHours();
  if (hour >= 21 || hour < 5) return 'nacht';
  if (hour < 8) return 'morgen';
  if (hour < 11) return 'vormittag';
  if (hour < 14) return 'mittag';
  if (hour < 17) return 'nachmittag';
  return 'abend';
}

/** A banner's picture – `small` the menu's preview – in the light or the dark, at a part of the day. */
export function bannerUrl(
  preset: string,
  mode: 'hell' | 'dunkel',
  part: DayPart,
  small = false,
): string {
  const name = isTimed(preset) ? `${preset}-${part}` : preset;
  return `/covers/${small ? 'klein/' : ''}${name}-${mode}.webp`;
}
