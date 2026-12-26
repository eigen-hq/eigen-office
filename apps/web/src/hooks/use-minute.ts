import { useEffect, useState } from 'react';

/** Now, anew each minute – „heute“ turns into „morgen“ while the page stands. */
export function useMinute() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}
