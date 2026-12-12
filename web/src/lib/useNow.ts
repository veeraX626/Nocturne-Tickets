import { useEffect, useState } from "react";

const MAX_WAIT = 60 * 60 * 1000;

/**
 * The current time, refreshed the moment the next of ``moments`` passes.
 * That is when a "Book" button has to switch to "Started", so the page
 * updates exactly then rather than polling every second.
 */
export function useNowUntilNext(moments: number[]): Date {
  const [now, setNow] = useState(() => new Date());
  const next = moments.filter((t) => t > now.getTime()).sort((a, b) => a - b)[0];

  useEffect(() => {
    if (next === undefined) return;
    const wait = Math.min(MAX_WAIT, Math.max(0, next - Date.now()) + 50);
    const timer = window.setTimeout(() => setNow(new Date()), wait);
    return () => window.clearTimeout(timer);
  }, [next, now]);

  return now;
}
