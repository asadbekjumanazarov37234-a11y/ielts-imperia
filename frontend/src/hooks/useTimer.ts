import { useState, useEffect, useRef, useCallback } from 'react';
import { useServerSyncedTimer } from './useServerSyncedTimer';

/**
 * Countdown timer hook.
 *
 * When `serverTime` is provided the timer corrects for client-clock drift
 * (see useServerSyncedTimer). When it is omitted, behaviour uses local Date.now().
 * Expiry callback is suppressed while `paused` is true.
 */
export function useTimer(
  deadlineISO: string,
  onExpire: () => void,
  serverTime?: string | null,
  paused = false,
) {
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  // --- server-synced path ---------------------------------------------------
  const syncedMs = useServerSyncedTimer(
    serverTime != null ? deadlineISO : null,
    serverTime ?? null,
    paused,
  );

  // --- legacy path (no serverTime) -----------------------------------------
  const getRemaining = useCallback(() => {
    const diff = new Date(deadlineISO).getTime() - Date.now();
    return Math.max(0, Math.floor(diff / 1000));
  }, [deadlineISO]);

  const [localSeconds, setLocalSeconds] = useState(getRemaining);

  useEffect(() => {
    if (serverTime != null || paused) return; // skip local ticker when synced or paused
    const interval = setInterval(() => {
      const remaining = getRemaining();
      setLocalSeconds(remaining);
      if (remaining === 0) {
        clearInterval(interval);
        onExpireRef.current();
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [getRemaining, serverTime, paused]);

  // --- fire onExpire via synced path ----------------------------------------
  const firedRef = useRef(false);
  const lastDeadlineRef = useRef(deadlineISO);
  if (lastDeadlineRef.current !== deadlineISO) {
    lastDeadlineRef.current = deadlineISO;
    firedRef.current = false;
  }

  useEffect(() => {
    if (serverTime == null || paused || !deadlineISO) return;
    if (syncedMs === 0 && !firedRef.current) {
      firedRef.current = true;
      onExpireRef.current();
    } else if (syncedMs > 0) {
      firedRef.current = false;
    }
  }, [syncedMs, serverTime, paused, deadlineISO]);

  const seconds =
    serverTime != null
      ? Math.floor(syncedMs / 1000)
      : localSeconds;

  const minutes = Math.floor(seconds / 60);
  const secs = seconds % 60;
  const isWarning = seconds <= 60;
  const isCritical = seconds <= 30;

  return {
    seconds,
    display: `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
    isWarning,
    isCritical,
  };
}
