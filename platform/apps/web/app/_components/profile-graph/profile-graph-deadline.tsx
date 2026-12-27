"use client";

import type { TeacherControlState } from "@classroom-tool/api-client";
import { ServerDeadline } from "../server-deadline";

export function ProfileGraphDeadline({
  closesAt,
  serverTime,
  teacherControl,
  sound = false,
}: {
  readonly closesAt: string | null;
  readonly confirmingLabel: string;
  readonly label: string;
  readonly onElapsed?: () => void;
  readonly pausedRemainingMs?: number | null;
  readonly serverTime: string;
  readonly teacherControl?: TeacherControlState | undefined;
  readonly sound?: boolean;
}) {
  return (
    <ServerDeadline
      closesAt={closesAt}
      serverTime={serverTime}
      teacherControl={teacherControl}
      sound={sound}
      open
    />
  );
}
