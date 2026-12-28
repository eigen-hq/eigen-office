import { t } from '@/lib/i18n';

/*
 * „Später“ (inbox zero): the times a mail can be put off to – local time, as the clock on the wall.
 */

/** The hour on the day `days` after `from`. */
export const atHour = (from: Date, days: number, hour: number) => {
  const day = new Date(from);
  day.setDate(day.getDate() + days);
  day.setHours(hour, 0, 0, 0);
  return day;
};

/**
 * „In 3 Stunden“, „Heute um 18:00“ (before 17:00), „Morgen um 9:00“, „Samstag um 9:00“ (not on a
 * weekend), „Montag um 9:00“ – 9:00 as „Später senden“'s (`laterChoices`).
 */
export function snoozeChoices(now = new Date()): { label: string; at: Date }[] {
  const weekday = now.getDay();
  const toSaturday = 6 - weekday;
  const toMonday = (8 - weekday) % 7 || 7;
  return [
    { label: t('In 3 Stunden'), at: new Date(now.getTime() + 3 * 3_600_000) },
    ...(now.getHours() < 17 ? [{ label: t('Heute um 18:00'), at: atHour(now, 0, 18) }] : []),
    { label: t('Morgen um 9:00'), at: atHour(now, 1, 9) },
    ...(weekday >= 1 && weekday <= 4
      ? [{ label: t('Samstag um 9:00'), at: atHour(now, toSaturday, 9) }]
      : []),
    ...(toMonday > 1 ? [{ label: t('Montag um 9:00'), at: atHour(now, toMonday, 9) }] : []),
  ];
}
