import { IconBase, type IconProps, type IconWeight } from '@phosphor-icons/react';
import { useEffect, useId, useState, type ReactElement } from 'react';

/** Phosphor's CalendarBlank frame, its page empty below the rings – filled, the page itself. */
const FRAME: Record<string, string> = {
  bold: 'M208,28H188V24a12,12,0,0,0-24,0v4H92V24a12,12,0,0,0-24,0v4H48A20,20,0,0,0,28,48V208a20,20,0,0,0,20,20H208a20,20,0,0,0,20-20V48A20,20,0,0,0,208,28ZM68,52a12,12,0,0,0,24,0h72a12,12,0,0,0,24,0h16V76H52V52ZM52,204V100H204V204Z',
  regular:
    'M208,32H184V24a8,8,0,0,0-16,0v8H88V24a8,8,0,0,0-16,0v8H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32ZM72,48v8a8,8,0,0,0,16,0V48h80v8a8,8,0,0,0,16,0V48h24V80H48V48ZM208,208H48V96H208V208Z',
  fill: 'M208,32H184V24a8,8,0,0,0-16,0v8H88V24a8,8,0,0,0-16,0v8H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32Zm0,48H48V48H72v8a8,8,0,0,0,16,0V48h80v8a8,8,0,0,0,16,0V48h24Z',
};

/** Today's day of the month, turning over at midnight. */
function useToday(): number {
  const [day, setDay] = useState(() => new Date().getDate());
  useEffect(() => {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const timer = setTimeout(
      () => setDay(new Date().getDate()),
      midnight.getTime() - now.getTime() + 1000,
    );
    return () => clearTimeout(timer);
  }, [day]);
  return day;
}

/**
 * The calendar's sign with today's date on its page (the user, 2026-12-20) – Phosphor's own
 * `IconBase`, so it sizes, colours and weighs as the icons beside it. Filled, the date is cut out of
 * the page: whatever ground it stands on shows through.
 */
export function TodayIcon(props: IconProps) {
  const day = useToday();
  const cut = useId();
  const date = (
    <text x="128" y="190" textAnchor="middle" fontSize="100" fontWeight="700" fontFamily="inherit">
      {day}
    </text>
  );
  const weights = new Map<IconWeight, ReactElement>(
    (['thin', 'light', 'regular', 'bold', 'fill', 'duotone'] as const).map((weight) => [
      weight,
      weight === 'fill' ? (
        <>
          <mask id={cut} maskUnits="userSpaceOnUse" x="0" y="0" width="256" height="256">
            <rect width="256" height="256" fill="white" />
            <g fill="black">{date}</g>
          </mask>
          <path d={FRAME.fill} mask={`url(#${cut})`} />
        </>
      ) : (
        <>
          <path d={FRAME[weight === 'bold' ? 'bold' : 'regular']} />
          {date}
        </>
      ),
    ]),
  );
  return <IconBase {...props} weights={weights} />;
}
