import { useCallback, useLayoutEffect, useState } from "react";

/** Whole seconds left of a wait started with `start`; 0 when none is running. */
export function useCountdown() {
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const start = useCallback((seconds: number) => setEndsAt(Date.now() + seconds * 1000), []);
  return { secondsLeft: useSecondsUntil(endsAt), start };
}

/** Whole seconds until `endsAt` (a `Date.now()` time); 0 once it has passed or when null. */
export function useSecondsUntil(endsAt: number | null): number {
  const [left, setLeft] = useState<{ endsAt: number | null; seconds: number }>({
    endsAt: null,
    seconds: 0,
  });

  // Layout effect: the first count shows with the wait, not a frame later.
  useLayoutEffect(() => {
    if (endsAt === null) return;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      // Redraws only when the shown number changes.
      setLeft((prev) =>
        prev.endsAt === endsAt && prev.seconds === seconds ? prev : { endsAt, seconds },
      );
      if (seconds === 0) clearInterval(timer);
    };
    // Ticks more often than once a second, so the display doesn't skip a number.
    const timer = setInterval(tick, 250);
    tick();
    return () => clearInterval(timer);
  }, [endsAt]);

  return left.endsAt === endsAt ? left.seconds : 0;
}
