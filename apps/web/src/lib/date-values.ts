import { parseDate, parseTime, type CalendarDate, type Time } from '@internationalized/date';

/*
 * The app keeps days as `2026-11-25` and times as `09:30`; React Aria's date and time fields and
 * its calendar take `CalendarDate`/`Time`. Both ways here.
 */

/** A day as the fields keep it (`2026-11-25`), `null` where it is none or not one. */
export function dayValue(value: string | null | undefined): CalendarDate | null {
  if (!value) return null;
  try {
    return parseDate(value);
  } catch {
    return null;
  }
}

/** A time as the fields keep it (`09:30`), `null` where it is none or not one. */
export function timeValue(value: string | null | undefined): Time | null {
  if (!value) return null;
  try {
    return parseTime(value);
  } catch {
    return null;
  }
}

/** `09:30` – what the fields keep (React Aria's `Time` says `09:30:00`). */
export const hhmm = (time: Time) =>
  `${String(time.hour).padStart(2, '0')}:${String(time.minute).padStart(2, '0')}`;
