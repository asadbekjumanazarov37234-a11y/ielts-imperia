import { useEffect, useRef, useState } from 'react';

function computeRemainingMs(deadline: string | null, offsetMs: number): number {
  if (!deadline) return 0;
  const target = new Date(deadline).getTime();
  if (Number.isNaN(target)) return 0;
  return Math.max(0, target - (Date.now() - offsetMs));
}

/**
 * A timer hook that compensates for client clock drift by computing an offset
 * against the server's reported time at session start/advance.
 *
 * @param deadline   - ISO timestamp of when the section expires (from server).
 * @param serverTime - ISO timestamp of the server's clock at the moment the
 *                     deadline was issued (from the same API response).
 * @param paused     - Whether countdown updates are paused (e.g. rules/break modal open).
 * @returns timeLeft in milliseconds, corrected for clock skew.
 */
export function useServerSyncedTimer(
  deadline: string | null,
  serverTime: string | null,
  paused = false,
): number {
  const prevServerTime = useRef<string | null>(serverTime);
  const clientOffset = useRef<number>(
    serverTime ? Date.now() - new Date(serverTime).getTime() : 0,
  );

  // Synchronously update clock offset when a new serverTime prop arrives
  if (prevServerTime.current !== serverTime) {
    prevServerTime.current = serverTime;
    if (serverTime) {
      clientOffset.current = Date.now() - new Date(serverTime).getTime();
    }
  }

  const [timerState, setTimerState] = useState<{ deadline: string | null; remaining: number }>(() => ({
    deadline,
    remaining: computeRemainingMs(deadline, clientOffset.current),
  }));

  useEffect(() => {
    if (!deadline) {
      setTimerState({ deadline: null, remaining: 0 });
      return;
    }

    const tick = () => {
      setTimerState({
        deadline,
        remaining: computeRemainingMs(deadline, clientOffset.current),
      });
    };

    tick();
    if (paused) return;

    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [deadline, serverTime, paused]);

  // Never return stale remaining time from a previous deadline during transition renders
  if (timerState.deadline !== deadline) {
    return computeRemainingMs(deadline, clientOffset.current);
  }

  return timerState.remaining;
}
