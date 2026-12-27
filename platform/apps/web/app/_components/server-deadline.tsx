"use client";

import { useEffect, useMemo, useState, useRef } from "react";

import type { TeacherControlState } from "@classroom-tool/api-client";
import { playTimerSound } from "./timer-sound";

import { useI18n } from "./i18n";

export function ServerDeadline({
  closesAt,
  open,
  serverTime,
  teacherControl,
  sound = false,
}: {
  readonly closesAt: string | null;
  readonly open: boolean;
  readonly serverTime: string;
  readonly teacherControl?: TeacherControlState | undefined;
  readonly sound?: boolean;
}) {
  const { locale, t } = useI18n();
  const deadline = teacherControl?.timer_deadline ?? closesAt;
  const remainingSeconds = useServerRemainingSeconds({
    closesAt: deadline,
    open,
    serverTime,
    pausedRemainingMs: teacherControl?.timer_paused
      ? teacherControl.timer_remaining_ms
      : null,
  });
  const alerted = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (
      !sound ||
      !open ||
      teacherControl?.timer_paused ||
      teacherControl?.timer_muted ||
      remainingSeconds > 5
    )
      return;
    const key = `${deadline}:${remainingSeconds}`;
    if (alerted.current === key) return;
    alerted.current = key;
    playTimerSound();
  }, [
    deadline,
    remainingSeconds,
    sound,
    open,
    teacherControl?.timer_paused,
    teacherControl?.timer_muted,
  ]);
  if ((!deadline && !teacherControl?.timer_paused) || !open) return null;
  const remainingLabel = locale === "zh-CN" ? "剩余时间" : "Time remaining";
  return (
    <p aria-live={remainingSeconds === 0 ? "polite" : "off"} role="timer">
      {teacherControl?.timer_paused
        ? `${t("teacherControl.timerPaused")}: ${remainingSeconds}s`
        : remainingSeconds > 0
          ? `${remainingLabel}: ${remainingSeconds}s`
          : t("teacherControl.elapsed")}
    </p>
  );
}

/** Presentation only: the server still authorizes every deadline adjustment. */
export function useServerRemainingSeconds({
  closesAt,
  open,
  serverTime,
  pausedRemainingMs,
}: {
  readonly closesAt: string | null;
  readonly open: boolean;
  readonly serverTime: string;
  readonly pausedRemainingMs?: number | null;
}): number {
  const [now, setNow] = useState(() => performance.now());
  const { receivedAt, serverEpoch } = useMemo(
    () => ({
      receivedAt: performance.now(),
      serverEpoch: Date.parse(serverTime),
    }),
    [closesAt, serverTime],
  );

  useEffect(() => {
    if (!open || !closesAt) return;
    setNow(performance.now());
    const timer = window.setInterval(() => setNow(performance.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [closesAt, open, serverTime]);

  if (pausedRemainingMs !== undefined && pausedRemainingMs !== null)
    return Math.ceil(pausedRemainingMs / 1000);
  if (!closesAt || !open) return 0;
  const deadline = Date.parse(closesAt);
  const serverNow = serverEpoch + Math.max(0, now - receivedAt);
  const remainingSeconds =
    Number.isFinite(deadline) && Number.isFinite(serverNow)
      ? Math.max(0, Math.ceil((deadline - serverNow) / 1_000))
      : 0;
  return remainingSeconds;
}
