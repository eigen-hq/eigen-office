/*
 * „Später“ (inbox zero): the times a mail can be put off to – local time, as the clock on the wall.
 */

const atHour = (from: Date, days: number, hour: number) => {
  const day = new Date(from);
  day.setDate(day.getDate() + days);
  day.setHours(hour, 0, 0, 0);
  return day;
};

/**
 * „In 3 Stunden“, „Heute Abend“ (before 17:00), „Morgen früh“, „Am Wochenende“ (Saturday 9:00,
 * not on a weekend), „Nächste Woche“ (Monday 9:00).
 */
export function snoozeChoices(now = new Date()): { label: string; at: Date }[] {
  const weekday = now.getDay();
  const toSaturday = (6 - weekday + 7) % 7 || 7;
  const toMonday = (8 - weekday) % 7 || 7;
  return [
    { label: 'In 3 Stunden', at: new Date(now.getTime() + 3 * 3_600_000) },
    ...(now.getHours() < 17 ? [{ label: 'Heute Abend', at: atHour(now, 0, 18) }] : []),
    { label: 'Morgen früh', at: atHour(now, 1, 8) },
    ...(weekday >= 1 && weekday <= 4
      ? [{ label: 'Am Wochenende', at: atHour(now, toSaturday, 9) }]
      : []),
    ...(toMonday > 1 ? [{ label: 'Nächste Woche', at: atHour(now, toMonday, 8) }] : []),
  ];
}
