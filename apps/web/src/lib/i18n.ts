import i18next from 'i18next';
import enServer from '@/locales/en-server.json';
import en from '@/locales/en.json';
import { readJson, writeJson } from './storage';

/*
 * The interface in German or English (i18next). The German text itself is the key, so German needs
 * no list; `locales/en.json` has the English for each. The same German word for two things:
 * `t('Breit', { context: 'stroke' })`, kept as `Breit_stroke`.
 *
 * The language is read once as the app starts – constants of a module are translated as it loads –,
 * so another one loads the page anew (`lib/choose-language.ts`).
 */

const LANGUAGES = ['de', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

/** Each in its own words: found by whoever reads only that one. */
export const LANGUAGE_NAMES: Record<Language, string> = { de: 'Deutsch', en: 'English' };

/** Kept in this browser, German by default (the user, 2026-12-28). */
const KEY = 'slider.language';

export const language: Language = readJson<Language>(
  KEY,
  (value) => (LANGUAGES.includes(value as Language) ? (value as Language) : 'de'),
  'de',
);

/** Of dates, times, numbers and React Aria's pickers: British, for Monday first and 24 hours. */
export const locale = language === 'en' ? 'en-GB' : 'de-DE';

const i18n = i18next.createInstance();
void i18n.init({
  lng: language,
  fallbackLng: false,
  resources: { en: { translation: en } },
  // At once, not after a tick: modules translate as they load.
  initAsync: false,
  // A key is a sentence: its „.“ and „:“ part nothing.
  keySeparator: false,
  nsSeparator: false,
  // React escapes.
  interpolation: { escapeValue: false },
});

/** The text in the language chosen: `t('Version {{number}} löschen?', { number })`. */
export const t = (german: string, values?: Record<string, unknown>): string =>
  i18n.t(german, values ?? {});

/** The German texts of a list in `@slider/shared`, in the language chosen. */
export const translated = <K extends PropertyKey>(texts: Record<K, string>): Record<K, string> =>
  Object.fromEntries(Object.entries<string>(texts).map(([key, text]) => [key, t(text)])) as Record<
    K,
    string
  >;

/** Those with something put in („Höchstens {{v1}} Dateien“), the longest first: the most exact. */
const SERVER_PATTERNS = Object.entries(enServer)
  .filter(([german]) => german.includes('{{'))
  .toSorted(([one], [other]) => other.length - one.length)
  .map(([german, english]) => ({
    pattern: new RegExp(
      `^${german
        .split(/\{\{\w+\}\}/)
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('([^]*?)')}$`,
    ),
    names: [...german.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]!),
    english,
  }));

/**
 * What the server or a schema of `@slider/shared` says, in the language chosen: both speak German
 * (`locales/en-server.json`). What is not in there – what a mail server says – stays as it is.
 */
export function said(german: string): string {
  if (language !== 'en') return german;
  const whole =
    (enServer as Record<string, string>)[german] ?? (en as Record<string, string>)[german];
  if (whole !== undefined) return whole;
  for (const { pattern, names, english } of SERVER_PATTERNS) {
    const found = pattern.exec(german);
    if (!found) continue;
    // Something put in may be a sentence itself (what a provider wants of its password); shorter
    // ones are names people gave.
    const values = new Map(
      names.map((name, at) => {
        const value = found[at + 1]!;
        return [name, value.length > 20 ? said(value) : value];
      }),
    );
    return english.replace(/\{\{(\w+)\}\}/g, (_, name: string) => values.get(name) ?? '');
  }
  return german;
}

/** Kept for the next load of the page (`chooseLanguage` loads it). */
export const keepLanguage = (next: Language) => writeJson(KEY, next);
