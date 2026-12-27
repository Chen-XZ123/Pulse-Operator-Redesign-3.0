"use client";

import type { TeacherControlState } from "@classroom-tool/api-client";
import { ServerDeadline } from "../_components/server-deadline";
import { useI18n } from "../_components/i18n";

/** A display-only copy of the existing activity owner's recovered snapshot. */
export type ActivitySummary = {
  readonly label: string;
  readonly responseCount?: number | null;
  readonly closesAt: string | null;
  readonly serverTime: string;
  readonly teacherControl?: TeacherControlState | undefined;
};

export function CurrentActivitySummary({
  summary,
}: {
  readonly summary: ActivitySummary;
}) {
  const { locale } = useI18n();
  return (
    <div data-current-activity="true">
      <strong>{summary.label}</strong>
      {summary.teacherControl?.activity_paused ? (
        <span>{locale === "zh-CN" ? "收集已暂停" : "Collection paused"}</span>
      ) : null}
      {summary.responseCount != null ? (
        <span>
          {summary.responseCount} {locale === "zh-CN" ? "份提交" : "responses"}
        </span>
      ) : null}
      <ServerDeadline
        closesAt={summary.closesAt}
        serverTime={summary.serverTime}
        teacherControl={summary.teacherControl}
        open
        sound={false}
      />
    </div>
  );
}
