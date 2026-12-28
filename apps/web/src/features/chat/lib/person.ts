import { locale } from '@/lib/i18n';

/** „12. März 2024“ – the day of a moment the server stored, in UTC. */
export const longDay = new Intl.DateTimeFormat(locale, {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** „12. März“ – a birthday without its year: the others see the day, not the age. */
const birthDay = new Intl.DateTimeFormat(locale, {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

/** A stored birthday (`YYYY-MM-DD`) as „12. März“. */
export const birthdayText = (birthday: string) =>
  birthDay.format(new Date(`${birthday}T00:00:00Z`));

/** Today's `MM-DD` here, to tell a birthday that is today. */
export const todayMonthDay = (now = new Date()) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/**
 * Days until the next birthday (`YYYY-MM-DD`; 0 today), counted here. 29 February comes on
 * 1 March in other years.
 */
export const daysToBirthday = (birthday: string, now = new Date()) => {
  const month = Number(birthday.slice(5, 7)) - 1;
  const day = Number(birthday.slice(8, 10));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const on = (year: number) => {
    const date = new Date(year, month, day);
    // Not a day that year (29 February): the day after.
    return date.getMonth() === month ? date : new Date(year, month + 1, 1);
  };
  let next = on(today.getFullYear());
  if (next < today) next = on(today.getFullYear() + 1);
  return Math.round((next.getTime() - today.getTime()) / 86_400_000);
};

/** A phone number as a `tel:` link: digits and a leading „+“ only. */
export const telHref = (phone: string) => `tel:${phone.replace(/(?!^\+)[^\d]/g, '')}`;
