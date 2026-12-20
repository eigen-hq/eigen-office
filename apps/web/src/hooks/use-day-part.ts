import { useEffect, useState } from 'react';
import { dayPartAt, type DayPart } from '@/lib/cover-banner';

/** The part of the day now, looked at again every minute (`dayPartAt`). */
export function useDayPart(): DayPart {
  const [part, setPart] = useState(() => dayPartAt(new Date()));
  useEffect(() => {
    const timer = window.setInterval(() => setPart(dayPartAt(new Date())), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return part;
}
