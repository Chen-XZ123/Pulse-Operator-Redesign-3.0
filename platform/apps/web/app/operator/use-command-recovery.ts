"use client";
import { useEffect, useRef } from "react";

/** Retry the exact persisted phase after transport loss. Only a server result clears it. */
export function useCommandRecovery<T>(
  pending: T | null,
  busy: boolean,
  retry: (command: T) => Promise<unknown>,
) {
  const retryRef = useRef(retry);
  retryRef.current = retry;
  const attempts = useRef(new Map<string, number>());
  useEffect(() => {
    if (!pending || busy) return;
    const identity = JSON.stringify(pending);
    const count = attempts.current.get(identity) ?? 0;
    let active = true;
    let running = false;
    const run = () => {
      if (
        !active ||
        running ||
        !navigator.onLine ||
        document.visibilityState === "hidden"
      )
        return;
      running = true;
      attempts.current.set(identity, count + 1);
      void retryRef.current(pending).finally(() => {
        running = false;
      });
    };
    const timer = setTimeout(
      run,
      Math.min(30000, 1000 * 3 ** Math.min(count, 4)),
    );
    const visible = () => {
      if (document.visibilityState === "visible") run();
    };
    window.addEventListener("online", run);
    document.addEventListener("visibilitychange", visible);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener("online", run);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [pending, busy]);
}
