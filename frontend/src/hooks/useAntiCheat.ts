import { useEffect, useRef, useState, useCallback } from 'react';
import { studentApi } from '../services/api';
import { getSocket } from '../services/socketClient';

export const MAX_STRIKES = 3;

export interface AntiCheatWarning {
  count: number;
  max: number;
  type: 'tab-switch' | 'focus-loss';
}

function getStrikesStorageKey(testSessionId: string) {
  return `ielts_strikes_${testSessionId}`;
}

function readStoredStrikes(testSessionId: string | null): number {
  if (!testSessionId) return 0;
  try {
    const raw = sessionStorage.getItem(getStrikesStorageKey(testSessionId));
    const parsed = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeStoredStrikes(testSessionId: string | null, count: number) {
  if (!testSessionId) return;
  try {
    sessionStorage.setItem(getStrikesStorageKey(testSessionId), String(count));
  } catch {}
}

function isViewportOrApiFullscreen(): boolean {
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    mozFullScreenElement?: Element | null;
    msFullscreenElement?: Element | null;
  };
  const apiFs = !!(
    doc.fullscreenElement ||
    doc.webkitFullscreenElement ||
    doc.mozFullScreenElement ||
    doc.msFullscreenElement
  );
  const viewportFs =
    window.innerHeight >= window.screen.height - 40 &&
    window.innerWidth >= window.screen.width - 10;
  return apiFs || viewportFs;
}

export function useAntiCheat(
  testSessionId: string | null,
  enabled: boolean,
  initialStrikes = 0,
) {
  const [strikeCount, setStrikeCount] = useState<number>(() =>
    Math.max(initialStrikes, readStoredStrikes(testSessionId)),
  );
  const strikeCountRef = useRef<number>(strikeCount);

  const [isFullscreenExit, setIsFullscreenExit] = useState(false);
  const [lastWarning, setLastWarning] = useState<AntiCheatWarning | null>(null);

  const lastStrikeAtRef = useRef<number>(0);
  const lastFullscreenWarnAtRef = useRef<number>(0);
  const graceUntilRef = useRef<number>(0);
  const isUnloadingRef = useRef<boolean>(false);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync upward if testSessionId or server-reported initialStrikes changes
  useEffect(() => {
    const merged = Math.max(initialStrikes, readStoredStrikes(testSessionId));
    if (merged > strikeCountRef.current) {
      strikeCountRef.current = merged;
      setStrikeCount(merged);
      writeStoredStrikes(testSessionId, merged);
    }
  }, [testSessionId, initialStrikes]);

  const dismissWarning = useCallback(() => {
    setLastWarning(null);
  }, []);

  useEffect(() => {
    if (!enabled || !testSessionId) {
      setIsFullscreenExit(false);
      return;
    }

    isUnloadingRef.current = false;
    // Allow 2s for OS/browser fullscreen transition animations before flagging violations
    graceUntilRef.current = Date.now() + 2000;

    const recordStrike = async (type: 'tab-switch' | 'focus-loss') => {
      if (isUnloadingRef.current || Date.now() < graceUntilRef.current) return;
      const now = Date.now();
      if (now - lastStrikeAtRef.current < 2000) return;
      lastStrikeAtRef.current = now;

      const next = strikeCountRef.current + 1;
      strikeCountRef.current = next;
      setStrikeCount(next);
      writeStoredStrikes(testSessionId, next);
      setLastWarning({ count: next, max: MAX_STRIKES, type });

      const isFatal = next >= MAX_STRIKES;

      try {
        // Backend REST handler records strike in DB and broadcasts unified student_violation to admin_room
        await studentApi.reportTabSwitch(testSessionId, type, isFatal);
      } catch {
        // Fallback to direct socket alert only if REST call failed
        const socket = getSocket();
        if (socket?.connected) {
          socket.emit('security_violation', {
            testSessionId,
            violationType: type,
            strikeCount: next,
            isFatal,
            timestamp: new Date(),
          });
        }
      }
    };

    const reportFullscreenExit = () => {
      if (isUnloadingRef.current || Date.now() < graceUntilRef.current) return;
      const now = Date.now();
      if (now - lastFullscreenWarnAtRef.current < 1500) return;
      lastFullscreenWarnAtRef.current = now;

      const socket = getSocket();
      if (socket?.connected) {
        socket.emit('security_violation', {
          testSessionId,
          violationType: 'fullscreen-exit',
          strikeCount: strikeCountRef.current,
          isFatal: false,
          timestamp: new Date(),
        });
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (visTimerRef.current) clearTimeout(visTimerRef.current);
        visTimerRef.current = setTimeout(() => {
          if (!isUnloadingRef.current && document.hidden) {
            void recordStrike('tab-switch');
          }
        }, 150);
      } else {
        isUnloadingRef.current = false;
        if (visTimerRef.current) {
          clearTimeout(visTimerRef.current);
          visTimerRef.current = null;
        }
      }
    };

    const handleBlur = () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
      blurTimerRef.current = setTimeout(() => {
        // Ignore brief focus loss while FullscreenGuard is already covering the screen
        // (e.g. clicking browser address-bar permission icon to enable fullscreen).
        if (!isViewportOrApiFullscreen()) return;
        if (!isUnloadingRef.current && (!document.hasFocus() || document.hidden)) {
          void recordStrike('focus-loss');
        }
      }, 350);
    };

    const handleFocus = () => {
      isUnloadingRef.current = false;
      if (blurTimerRef.current) {
        clearTimeout(blurTimerRef.current);
        blurTimerRef.current = null;
      }
    };

    const handleFullscreenCheck = () => {
      if (!isViewportOrApiFullscreen()) {
        if (Date.now() < graceUntilRef.current) return;
        setIsFullscreenExit(true);
        reportFullscreenExit();
      } else {
        setIsFullscreenExit(false);
      }
    };

    const handleUnloading = () => {
      isUnloadingRef.current = true;
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
      if (visTimerRef.current) clearTimeout(visTimerRef.current);
    };

    const handlePageShow = () => {
      isUnloadingRef.current = false;
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('beforeunload', handleUnloading);
    window.addEventListener('pagehide', handleUnloading);
    window.addEventListener('pageshow', handlePageShow);
    document.addEventListener('fullscreenchange', handleFullscreenCheck);
    document.addEventListener('webkitfullscreenchange', handleFullscreenCheck);
    document.addEventListener('mozfullscreenchange', handleFullscreenCheck);
    document.addEventListener('MSFullscreenChange', handleFullscreenCheck);
    window.addEventListener('resize', handleFullscreenCheck);

    return () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
      if (visTimerRef.current) clearTimeout(visTimerRef.current);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('beforeunload', handleUnloading);
      window.removeEventListener('pagehide', handleUnloading);
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('fullscreenchange', handleFullscreenCheck);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenCheck);
      document.removeEventListener('mozfullscreenchange', handleFullscreenCheck);
      document.removeEventListener('MSFullscreenChange', handleFullscreenCheck);
      window.removeEventListener('resize', handleFullscreenCheck);
    };
  }, [testSessionId, enabled]);

  return {
    strikeCount,
    maxStrikes: MAX_STRIKES,
    isExpelledByStrikes: strikeCount >= MAX_STRIKES,
    isFullscreenExit,
    lastWarning,
    dismissWarning,
  };
}
