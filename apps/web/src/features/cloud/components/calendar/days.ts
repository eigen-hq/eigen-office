import { locale, t } from '@/lib/i18n';

/** Days as kept and shown: `YYYY-MM-DD` in local time, weeks from Monday (as in Germany). */

export const iso = (day: Date) => day.toLocaleDateString('sv-SE');
/** Noon: no clock change moves it to another day. */
export const at = (day: string) => new Date(`${day}T12:00:00`);
const noon = (year: number, month: number, date = 1) => new Date(year, month, date, 12);
export const plus = (day: Date, days: number) =>
  noon(day.getFullYear(), day.getMonth(), day.getDate() + days);
/** Whole days from one noon to another. */
export const between = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 86_400_000);
export const sameMonth = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
export const startOfMonth = (day: Date) => noon(day.getFullYear(), day.getMonth());
export const addMonths = (month: Date, by: number) =>
  noon(month.getFullYear(), month.getMonth() + by);
export const todayNoon = () => {
  const now = new Date();
  return noon(now.getFullYear(), now.getMonth(), now.getDate());
};
/** The days one likely means, by name. */
export const quickDays = (): [string, Date][] => {
  const today = todayNoon();
  return [
    [t('Heute'), today],
    [t('Morgen'), plus(today, 1)],
    [t('Nächsten Montag'), plus(today, (8 - today.getDay()) % 7 || 7)],
    [t('In einer Woche'), plus(today, 7)],
  ];
};

export const WEEKDAYS = [t('Mo'), t('Di'), t('Mi'), t('Do'), t('Fr'), t('Sa'), t('So')];
export const monthFormat = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' });

/** The month's weeks, Monday first: as many as it reaches into (four to six). */
export function monthDays(month: Date) {
  const first = startOfWeek(month);
  const days = Array.from({ length: 42 }, (_, index) => plus(first, index));
  while (days.length > 28 && days.slice(-7).every((day) => !sameMonth(day, month))) days.splice(-7);
  return days;
}

/** The Monday of the day's week. */
export const startOfWeek = (day: Date) => plus(day, -((day.getDay() + 6) % 7));

/** The ISO week („KW“): the week holding the year's first Thursday is the first. */
export function weekNumber(day: Date) {
  const thursday = plus(day, 3 - ((day.getDay() + 6) % 7));
  const firstThursday = noon(thursday.getFullYear(), 0, 4);
  return (
    1 +
    Math.round(
      (startOfWeek(thursday).getTime() - startOfWeek(firstThursday).getTime()) / (7 * 86_400_000),
    )
  );
}

/** Midnight at the start of the day, local – where its hours begin. */
export const midnight = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate());
export { formatTime as clock } from '@/lib/format';
