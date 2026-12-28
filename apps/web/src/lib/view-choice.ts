import { useState } from 'react';
import { readString, writeString } from './storage';

/**
 * How a page with „Liste“ / „Kacheln“ opens, the same for every such page and kept in this browser
 * („Einstellungen“ → Darstellung): `auto` as one had it there last, else always as rows or tiles –
 * switched on the page, it stays so until one leaves it.
 */
export const VIEW_DEFAULT_KEY = 'slider.view.default';
export const VIEW_DEFAULTS = ['auto', 'list', 'tiles'] as const;
export type ViewDefault = (typeof VIEW_DEFAULTS)[number];
export const VIEW_DEFAULT_UNSET: ViewDefault = 'auto';

const oneOf = <T extends string>(options: readonly T[], value: string | null): value is T =>
  value !== null && (options as readonly string[]).includes(value);

export function readViewDefault(): ViewDefault {
  const stored = readString(VIEW_DEFAULT_KEY);
  return oneOf(VIEW_DEFAULTS, stored) ? stored : VIEW_DEFAULT_UNSET;
}

/**
 * The view a page opens with: the setting's rows or tiles where the page has them; on `auto` the
 * first of `stored` the page knows; else its `fallback`.
 */
export function openingView<T extends string>(
  options: readonly T[],
  fallback: T,
  setting: ViewDefault,
  stored: readonly (string | null)[],
): T {
  const fixed =
    setting === 'list'
      ? options.find((option) => option === 'list')
      : setting === 'tiles'
        ? options.find((option) => option === 'tiles')
        : undefined;
  if (fixed) return fixed;
  if (setting === 'auto') {
    const last = stored.find((value) => oneOf(options, value));
    if (last !== undefined && oneOf(options, last)) return last;
  }
  return fallback;
}

/**
 * A page's „Liste“ / „Kacheln“ (and whatever else its switch offers), remembered for that page
 * under `key` – read as the setting says when the page opens, written on every switch, so „Wie
 * zuletzt“ finds it again.
 */
export function useViewChoice<T extends string>(key: string, options: readonly T[], fallback: T) {
  const [value, setValue] = useState(() =>
    openingView(options, fallback, readViewDefault(), [readString(key)]),
  );
  const update = (next: T) => {
    setValue(next);
    writeString(key, next);
  };
  return [value, update] as const;
}
