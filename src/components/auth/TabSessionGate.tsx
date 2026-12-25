'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CLIENT_IDLE_TIMEOUT_MS,
  TAB_SESSION_KEY,
} from '@/lib/auth/tab-session';

export function TabSessionGate({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<'checking' | 'verified'>('checking');
  const lastActivityRef = useRef<number>(0);
  const redirectingRef = useRef(false);

  const forceLogoutAndRedirect = useCallback(async (expired: boolean) => {
    if (redirectingRef.current) return;
    redirectingRef.current = true;
    setStatus('checking');

    try {
      sessionStorage.removeItem(TAB_SESSION_KEY);
    } catch {
      // Ignore storage access errors
    }

    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
      });
    } catch {
      // Redirect even if network is unavailable
    }

    window.location.replace(expired ? '/login?expired=1' : '/login');
  }, []);

  useEffect(() => {
    let cancelled = false;
    lastActivityRef.current = Date.now();

    function hasTabMarker(): boolean {
      try {
        return sessionStorage.getItem(TAB_SESSION_KEY) === '1';
      } catch {
        return false;
      }
    }

    if (!hasTabMarker()) {
      void forceLogoutAndRedirect(false);
      return;
    }

    const markReadyId = window.setTimeout(() => {
      if (!cancelled && hasTabMarker()) {
        setStatus('verified');
      }
    }, 0);

    function recordActivity() {
      lastActivityRef.current = Date.now();
    }

    async function verifyActiveSession() {
      if (!hasTabMarker()) {
        await forceLogoutAndRedirect(false);
        return;
      }
      if (Date.now() - lastActivityRef.current >= CLIENT_IDLE_TIMEOUT_MS) {
        await forceLogoutAndRedirect(true);
        return;
      }
      try {
        const res = await fetch('/api/auth/session?passive=1', {
          cache: 'no-store',
          credentials: 'same-origin',
        });
        if (res.status === 401 && !cancelled) {
          await forceLogoutAndRedirect(true);
          return;
        }
        if (res.ok && !cancelled) {
          const data = (await res.json().catch(() => ({}))) as {
            mustChangePassword?: boolean;
          };
          if (
            data.mustChangePassword &&
            window.location.pathname !== '/change-password'
          ) {
            window.location.replace('/change-password');
          }
        }
      } catch {
        // Transient offline check does not immediately wipe local tab
      }
    }

    function handlePageShow(event: PageTransitionEvent) {
      if (!hasTabMarker()) {
        void forceLogoutAndRedirect(false);
        return;
      }
      if (event.persisted) {
        setStatus('checking');
        void verifyActiveSession().then(() => {
          if (!cancelled && hasTabMarker() && !redirectingRef.current) {
            setStatus('verified');
          }
        });
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        void verifyActiveSession();
      }
    }

    const activityEvents: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'touchstart',
    ];
    for (const evt of activityEvents) {
      window.addEventListener(evt, recordActivity, { passive: true });
    }
    window.addEventListener('scroll', recordActivity, true);
    window.addEventListener('pageshow', handlePageShow);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const intervalId = window.setInterval(() => {
      if (!hasTabMarker()) {
        void forceLogoutAndRedirect(false);
        return;
      }
      if (Date.now() - lastActivityRef.current >= CLIENT_IDLE_TIMEOUT_MS) {
        void forceLogoutAndRedirect(true);
      }
    }, 15_000);

    return () => {
      cancelled = true;
      window.clearTimeout(markReadyId);
      window.clearInterval(intervalId);
      for (const evt of activityEvents) {
        window.removeEventListener(evt, recordActivity);
      }
      window.removeEventListener('scroll', recordActivity, true);
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [forceLogoutAndRedirect]);

  if (status !== 'verified') {
    return (
      <div className="flex h-[100dvh] items-center justify-center px-4">
        <div className="glass-card px-6 py-4 text-sm text-slate-300">
          Loading...
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
