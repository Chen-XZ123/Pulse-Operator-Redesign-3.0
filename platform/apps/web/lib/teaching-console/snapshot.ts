import type { TeachingConsolePublicState } from "@classroom-tool/api-client";
import {
  isOlderSurveyResult,
  surveyResultStamp,
  type SurveyResultStamp,
} from "../surveys/wall-snapshot";
export interface TeachingConsoleStamp {
  revision: number;
  activityId: string | null;
  survey?: SurveyResultStamp;
  networking?: { projection: number; activity: number };
}
export function teachingConsoleStamp(
  value: TeachingConsolePublicState,
): TeachingConsoleStamp {
  const activity = value.activity;
  return {
    revision: value.revision,
    activityId: value.activity_id,
    ...(activity?.kind === "networking"
      ? {
          networking: {
            projection: activity.snapshot.projection_version,
            activity: activity.snapshot.activity_version,
          },
        }
      : activity
        ? { survey: surveyResultStamp(activity.snapshot) }
        : {}),
  };
}
export function isOlderTeachingConsole(
  previous: TeachingConsoleStamp | undefined,
  value: TeachingConsolePublicState,
): boolean {
  if (!previous) return false;
  if (value.revision < previous.revision) return true;
  if (
    value.revision !== previous.revision ||
    value.activity_id !== previous.activityId
  )
    return false;
  const next = teachingConsoleStamp(value);
  return (
    !!(next.survey && isOlderSurveyResult(previous.survey, next.survey)) ||
    !!(
      previous.networking &&
      next.networking &&
      (next.networking.projection < previous.networking.projection ||
        next.networking.activity < previous.networking.activity)
    )
  );
}
