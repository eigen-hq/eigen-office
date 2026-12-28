import { locale, t } from '@/lib/i18n';

/** Times, days, sizes and counts in words – short, relative, like the Figma design ("vor 5 Min.", "gestern"). */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

const shortDate = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' });
export const longDate = new Intl.DateTimeFormat(locale, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
/** „Montag, 3. Oktober“ */
export const dayFormat = new Intl.DateTimeFormat(locale, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
/** „Montag, 3. Oktober 2025“ */
export const fullDayFormat = new Intl.DateTimeFormat(locale, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' });
const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });

export function formatRelativeTime(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const diff = now.getTime() - date.getTime();

  if (diff < MINUTE) return t('jetzt');
  if (diff < HOUR) return t('vor {{floor}} Min.', { floor: Math.floor(diff / MINUTE) });
  if (diff < DAY) return t('vor {{floor}} Std.', { floor: Math.floor(diff / HOUR) });
  if (diff < 2 * DAY) return t('gestern');
  if (diff < 7 * DAY) return t('vor {{floor}} Tagen', { floor: Math.floor(diff / DAY) });
  if (diff < 14 * DAY) return t('vor 1 Woche');
  return formatDay(date, now);
}

/** "3. Okt." – "3. Okt. 2025" outside the year of `now`. */
export function formatDay(at: Date | number | string, now: Date = new Date()): string {
  const date = new Date(at);
  return date.getFullYear() === now.getFullYear() ? shortDate.format(date) : longDate.format(date);
}

/** Absolute timestamp for tooltips (`title` attributes). */
export const formatDateTime = (iso: string): string => dateTime.format(new Date(iso));

/** „14:32“, local. */
export const formatTime = (at: Date | string): string => time.format(new Date(at));

export function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/**
 * An action on several selected items that applies to only some of them: „Archivieren (2)“ –
 * agents, to-dos alike.
 */
export const withCount = (label: string, count: number, selected: number) =>
  count > 0 && count < selected ? `${label} (${count})` : label;

/**
 * Made once: a formatter per call (`toLocaleString` with options) cost ~1ms each – the side bar's
 * storage drew it at every fold.
 */
const sizeNumber = [0, 1].map(
  (digits) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits }),
) as [Intl.NumberFormat, Intl.NumberFormat];

/**
 * Recording and storage sizes from bytes up to GB; one decimal below 10 of a unit –
 * `512` → `512 B`, `1_536_000` → `1,5 MB`.
 */
export function formatFileSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 || value >= 10 ? 0 : 1;
  return `${sizeNumber[digits].format(value)} ${units[unit]}`;
}

/** Media clock: `83_000` → `1:23`; negative → `0:00`. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
