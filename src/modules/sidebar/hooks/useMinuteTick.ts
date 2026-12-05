import { useEffect, useState } from 'react';

/**
 * A timestamp that advances once a minute while `enabled`, so the ages the sessions home's list writes ("4m ago") stay true while the
 * page stands open: each tick draws the list again, and each age is read as it is drawn. A render clock, not a poll: it fetches
 * nothing. The first tick is aligned to the next real minute, as the accounts' and the schedules' own clocks are; this module keeps
 * its own copy for the reason the schedules module gives, that a shared clock would be one more public surface for every panel that
 * ever wants one.
 *
 * Used by this module's `SessionsBoard`, which runs it only while the home is a list (the board writes no age).
 */
export function useMinuteTick(enabled: boolean): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled) return undefined;
    let interval: ReturnType<typeof setInterval> | undefined;
    const alignment = setTimeout(() => {
      setNow(Date.now());
      interval = setInterval(() => setNow(Date.now()), 60_000);
    }, 60_000 - (Date.now() % 60_000));
    return () => {
      clearTimeout(alignment);
      if (interval) clearInterval(interval);
    };
  }, [enabled]);

  return now;
}
