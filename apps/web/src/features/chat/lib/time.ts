/** Times and days of messages, in German. */
const clock = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
const weekday = new Intl.DateTimeFormat('de-DE', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const full = new Intl.DateTimeFormat('de-DE', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

export const timeOf = (iso: string) => clock.format(new Date(iso));

const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

/**
 * When, in a list's „Datum“ column: the time before the day, and only what one needs of it (the
 * user, 2026-12-24) – „14:32“ today, „14:32 17. Dez“ this year, „17. Dez 25“ before it; what is still
 * to come in another year keeps both. The day two digits, the month its three letters without a dot.
 */
export function dateTimeOf(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const { day, time } = dateAndTimeOf(iso);
  if (date.toDateString() === now.toDateString()) return time;
  // An en space between the two: a plain one is so narrow that „10:15 20. Dez“ reads as one number.
  if (date.getFullYear() === now.getFullYear()) return `${time}\u2002${day.slice(0, -3)}`;
  return date < now ? day : `${time}\u2002${day}`;
}

/** „17. Dez 26“ and „14:32“, whole: an open mail's. */
export function dateAndTimeOf(iso: string): { day: string; time: string } {
  const date = new Date(iso);
  const day = String(date.getDate()).padStart(2, '0');
  const year = String(date.getFullYear() % 100).padStart(2, '0');
  return { day: `${day}. ${MONTHS[date.getMonth()]} ${year}`, time: clock.format(date) };
}

/** The day a message stands under: „Heute“, „Gestern“, else the date (with the year when not this one). */
export function dayOf(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const start = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const days = Math.round((start(now) - start(date)) / 86_400_000);
  if (days === 0) return 'Heute';
  if (days === 1) return 'Gestern';
  return date.getFullYear() === now.getFullYear() ? weekday.format(date) : full.format(date);
}

export const dayKey = (iso: string) => new Date(iso).toDateString();

/** The full time, for the tooltip of a message's time. */
export const stampOf = (iso: string) =>
  `${full.format(new Date(iso))}, ${clock.format(new Date(iso))}`;
