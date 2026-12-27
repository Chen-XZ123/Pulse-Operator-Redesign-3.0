import type { ExitPulse, SurveyReceipt } from "@classroom-tool/api-client";

export type ExitPulseAttemptStatus =
  | "draft"
  | "pending"
  | "unknown"
  | "confirmed"
  | "rejected";

export type ExitPulseAttempt = {
  readonly attemptId: string;
  readonly configurationVersion: number;
  readonly answers: Record<string, unknown>;
  readonly status: ExitPulseAttemptStatus;
  readonly receipt?: SurveyReceipt;
};

/** Reconcile browser-only draft state with an admitted authoritative snapshot. */
export function reconcileExitPulseAttempt(
  current: ExitPulseAttempt | undefined,
  survey: ExitPulse,
  createDraft: (survey: ExitPulse) => ExitPulseAttempt,
): ExitPulseAttempt | undefined {
  if (survey.participation_mode === "anonymous") return undefined;
  if (survey.configuration_version === null) return undefined;
  if (survey.submission) {
    if (
      current?.status === "confirmed" &&
      current.attemptId === survey.submission.attempt_id
    )
      return current;
    return {
      answers: {},
      attemptId: survey.submission.attempt_id,
      configurationVersion: survey.configuration_version,
      receipt: survey.submission,
      status: "confirmed",
    };
  }
  if (current?.configurationVersion === survey.configuration_version)
    return current;
  return createDraft(survey);
}
