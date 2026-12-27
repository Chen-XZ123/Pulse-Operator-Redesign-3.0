import type {
  QuizLibraryItem,
  applyQuizLibrary,
  publishQuizLibrary,
} from "@classroom-tool/api-client";

type ApplyPayload = Parameters<typeof applyQuizLibrary>[2] & {
  class_session_id: string;
};
type PublishPayload = Parameters<typeof publishQuizLibrary>[2] & {
  library_id: string | null;
};
export type QuizLibraryRequest =
  | { kind: "apply"; slot: string; payload: ApplyPayload }
  | { kind: "publish"; slot: "publish"; payload: PublishPayload }
  | {
      kind: "lifecycle";
      slot: string;
      libraryId: string;
      payload: {
        action: "archive" | "restore" | "delete";
        expected_revision: number;
      };
    }
  | { kind: "preview"; slot: "preview"; payload: { markdown: string } };

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const positiveInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0;
const id = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(
    value,
  );
function keys(value: Record<string, unknown>, allowed: readonly string[]) {
  return Object.keys(value).every((key) => allowed.includes(key));
}
function timing(value: unknown, optional: boolean) {
  return (
    record(value) &&
    keys(value, ["totalSeconds", "questionSeconds"]) &&
    ((optional && value.totalSeconds === undefined) ||
      positiveInteger(value.totalSeconds)) &&
    ((optional && value.questionSeconds === undefined) ||
      (record(value.questionSeconds) &&
        Object.values(value.questionSeconds).every(positiveInteger)))
  );
}

/** Interpret the original stored payload without rebuilding it or its key. */
export function quizLibraryRequest(
  slot: string,
  payload: unknown,
): QuizLibraryRequest | undefined {
  if (!record(payload)) return;
  if (
    slot.startsWith("apply:") &&
    id(slot.slice(6)) &&
    keys(payload, [
      "library_id",
      "expected_revision",
      "timing_overrides",
      "class_session_id",
    ]) &&
    payload.class_session_id === slot.slice(6) &&
    id(payload.library_id) &&
    positiveInteger(payload.expected_revision) &&
    timing(payload.timing_overrides, true)
  )
    return { kind: "apply", slot, payload: payload as ApplyPayload };
  if (
    slot === "publish" &&
    keys(payload, [
      "markdown",
      "digest",
      "timing",
      "expectedVersion",
      "library_id",
    ]) &&
    typeof payload.markdown === "string" &&
    typeof payload.digest === "string" &&
    timing(payload.timing, false) &&
    (payload.library_id === null || id(payload.library_id)) &&
    (payload.library_id === null
      ? payload.expectedVersion === undefined
      : positiveInteger(payload.expectedVersion))
  )
    return { kind: "publish", slot, payload: payload as PublishPayload };
  if (
    slot.startsWith("lifecycle:") &&
    id(slot.slice(10)) &&
    keys(payload, ["action", "expected_revision"]) &&
    ["archive", "restore", "delete"].includes(String(payload.action)) &&
    positiveInteger(payload.expected_revision)
  )
    return {
      kind: "lifecycle",
      slot,
      libraryId: slot.slice(10),
      payload: payload as Extract<
        QuizLibraryRequest,
        { kind: "lifecycle" }
      >["payload"],
    };
  if (
    slot === "preview" &&
    keys(payload, ["markdown"]) &&
    typeof payload.markdown === "string"
  )
    return { kind: "preview", slot, payload: payload as { markdown: string } };
}

export function quizLibraryReferenceState(
  item: Pick<QuizLibraryItem, "used_in_sessions">,
  classSessionId: string,
  fresh: boolean,
): "unknown" | "present" | "absent" {
  if (!fresh || !Array.isArray(item.used_in_sessions)) return "unknown";
  return item.used_in_sessions.some(
    (reference) => reference.class_session_id === classSessionId,
  )
    ? "present"
    : "absent";
}
