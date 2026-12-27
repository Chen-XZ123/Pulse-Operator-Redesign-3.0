import { sessionWriteFetch } from "../_components/auth/write-lease";

import type { SessionWriteLease } from "../_components/auth/write-lease";
import {
  ApiClientError,
  type ApiClientOptions,
  checkInClassSession,
  exchangeRotatingJoinToken,
  getOwnSessionParticipant,
  listReturnableClassSessions,
  getStudentClassroomSnapshot,
  getSession,
  getStudentRosterSelf,
  listStudentCourses,
  getStudentExitPulse,
  getExitPulseReceipt,
  submitExitPulse,
  getStudentClassSessionLivePoll,
  getLearningSignalReceipt,
  getLivePollReceipt,
  submitLivePoll,
  type StudentLiveClassroomSurvey,
  getStudentHandRaise,
  getClassSessionDisplayName,
  saveClassSessionDisplayName,
  raiseHand,
  withdrawHand,
} from "@classroom-tool/api-client";

import {
  clearStoredIdempotentCommand,
  readSessionCsrfToken,
  readStoredIdempotentCommandKeys,
  readStoredIdempotentCommands,
  runStoredIdempotentCommand,
} from "../_components/auth/session-client";
import type { StudentReadClient, StudentReadResult } from "./student-dashboard";

const injectedBaseUrl =
  process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim();
const clientOptions = {
  ...(injectedBaseUrl ? { baseUrl: injectedBaseUrl } : {}),
  fetch: sessionWriteFetch,
};

export const studentReadClient: StudentReadClient = {
  async listCourses() {
    try {
      await getSession(clientOptions);
      const result = await listStudentCourses(clientOptions);
      return {
        kind: "ok",
        value: {
          courses: result.courses.map((course) => ({
            courseId: course.course_id,
            stableCourseKey: course.stable_course_key,
            displayName: course.display_name,
          })),
        },
      };
    } catch (error: unknown) {
      return studentFailure(error);
    }
  },

  async getRosterSelf(courseId) {
    try {
      const result = await getStudentRosterSelf(courseId, clientOptions);
      return {
        kind: "ok",
        value: {
          course: {
            courseId: result.course.course_id,
            stableCourseKey: result.course.stable_course_key,
            displayName: result.course.display_name,
          },
          rosterMember: {
            stableRosterKey: result.roster_member.stable_roster_key,
            displayName: result.roster_member.display_name,
            projectGroup: result.roster_member.project_group,
          },
        },
      };
    } catch (error: unknown) {
      return studentFailure(error);
    }
  },
};

export function exchangeJoinToken(
  joinCredential: string,
  browserNonce: string,
) {
  const normalized = joinCredential.trim().toUpperCase();
  const request =
    /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/u.test(normalized)
      ? { classroom_access_code: normalized, browser_nonce: browserNonce }
      : { rotating_join_token: joinCredential, browser_nonce: browserNonce };
  return exchangeRotatingJoinToken(request, clientOptions);
}

export function loadReturnableClassSessions(signal?: AbortSignal) {
  return listReturnableClassSessions(requestOptions(signal));
}

export function getRecoveredParticipant(classSessionId: string) {
  return getOwnSessionParticipant(classSessionId, clientOptions);
}

export function loadClassroomSnapshot(
  classSessionId: string,
  signal?: AbortSignal,
) {
  return getStudentClassroomSnapshot(classSessionId, requestOptions(signal));
}

type DisplayNameCommandRecord = {
  readonly account_id: string;
  readonly class_session_id: string;
  readonly course_id: string;
  readonly display_name: string;
  readonly expected_version: number;
  readonly record_version: 1;
};

export type PendingDisplayNameCommand = {
  readonly idempotencyKey: string;
  readonly record: DisplayNameCommandRecord;
  readonly storageKey: string;
};

export function loadDisplayName(classSessionId: string, signal?: AbortSignal) {
  return getClassSessionDisplayName(classSessionId, requestOptions(signal));
}

export function saveDisplayName(
  writeLease: SessionWriteLease | undefined,
  accountId: string,
  courseId: string,
  classSessionId: string,
  displayName: string,
  expectedVersion: number,
  signal?: AbortSignal,
  storageKey = displayNameStorageKey(accountId, courseId, classSessionId),
) {
  const record: DisplayNameCommandRecord = {
    account_id: accountId,
    class_session_id: classSessionId,
    course_id: courseId,
    display_name: displayName.trim(),
    expected_version: expectedVersion,
    record_version: 1,
  };
  return runStoredIdempotentCommand(
    writeLease,
    storageKey,
    record,
    (csrf, key) =>
      saveClassSessionDisplayName(
        classSessionId,
        {
          display_name: record.display_name,
          expected_version: expectedVersion,
        },
        csrf,
        key,
        requestOptions(signal),
      ),
    () => getClassSessionDisplayName(classSessionId, requestOptions(signal)),
  );
}

export function readPendingDisplayNameCommand(
  accountId: string,
  courseId: string,
  classSessionId: string,
): PendingDisplayNameCommand | undefined {
  const currentStorageKey = displayNameStorageKey(
    accountId,
    courseId,
    classSessionId,
  );
  const prefix = `ct-pseudonymous.display-name.v1:${accountId}:`;
  for (const key of readStoredIdempotentCommandKeys(prefix)) {
    if (key !== currentStorageKey) clearStoredIdempotentCommand(key);
  }
  const command = readStoredIdempotentCommands(currentStorageKey)[0];
  if (!command) return undefined;
  const record = parseDisplayNameCommand(command.payload);
  if (
    !record ||
    record.account_id !== accountId ||
    record.course_id !== courseId ||
    record.class_session_id !== classSessionId
  ) {
    clearStoredIdempotentCommand(currentStorageKey);
    return undefined;
  }
  return {
    idempotencyKey: command.idempotencyKey,
    record,
    storageKey: currentStorageKey,
  };
}

export function retryPendingDisplayNameCommand(
  writeLease: SessionWriteLease | undefined,
  command: PendingDisplayNameCommand,
  signal?: AbortSignal,
) {
  const record = command.record;
  return saveDisplayName(
    writeLease,
    record.account_id,
    record.course_id,
    record.class_session_id,
    record.display_name,
    record.expected_version,
    signal,
    command.storageKey,
  );
}

export function clearPendingDisplayNameCommand(
  accountId: string,
  courseId: string,
  classSessionId: string,
): void {
  clearStoredIdempotentCommand(
    displayNameStorageKey(accountId, courseId, classSessionId),
  );
}

function displayNameStorageKey(
  accountId: string,
  courseId: string,
  classSessionId: string,
): string {
  return `ct-pseudonymous.display-name.v1:${accountId}:${courseId}:${classSessionId}`;
}

function parseDisplayNameCommand(
  value: unknown,
): DisplayNameCommandRecord | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const record = value as Partial<DisplayNameCommandRecord>;
  return record.record_version === 1 &&
    typeof record.account_id === "string" &&
    typeof record.course_id === "string" &&
    typeof record.class_session_id === "string" &&
    typeof record.display_name === "string" &&
    Number.isSafeInteger(record.expected_version) &&
    Object.keys(record).sort().join(",") ===
      "account_id,class_session_id,course_id,display_name,expected_version,record_version"
    ? (record as DisplayNameCommandRecord)
    : undefined;
}

export function loadHandRaise(classSessionId: string, signal?: AbortSignal) {
  return getStudentHandRaise(classSessionId, requestOptions(signal));
}

export function raiseHandActivity(
  writeLease: SessionWriteLease | undefined,
  accountId: string,
  courseId: string,
  classSessionId: string,
  signal?: AbortSignal,
) {
  const record: StudentHandRaiseCommandRecord = {
    account_id: accountId,
    class_session_id: classSessionId,
    course_id: courseId,
    expected_version: null,
    item_id: null,
    operation: "raise",
    payload: {},
    record_version: 1,
  };
  return runStudentHandRaiseCommand(writeLease, record, signal);
}

type StudentHandRaiseCommandRecord = {
  readonly account_id: string;
  readonly class_session_id: string;
  readonly course_id: string;
  readonly expected_version: number | null;
  readonly item_id: string | null;
  readonly operation: "raise" | "withdraw";
  readonly payload: Readonly<Record<string, unknown>>;
  readonly record_version: 1;
};

export type PendingStudentHandRaiseCommand =
  | {
      readonly action: "raise";
      readonly accountId: string;
      readonly classSessionId: string;
      readonly courseId: string;
      readonly expectedVersion: null;
      readonly idempotencyKey: string;
      readonly itemId: null;
      readonly record: StudentHandRaiseCommandRecord;
      readonly storageKey: string;
    }
  | {
      readonly action: "withdraw";
      readonly accountId: string;
      readonly classSessionId: string;
      readonly courseId: string;
      readonly expectedVersion: number;
      readonly idempotencyKey: string;
      readonly itemId: string;
      readonly record: StudentHandRaiseCommandRecord;
      readonly storageKey: string;
    }
  | {
      readonly action: "ambiguous";
      readonly storageKey: string;
    };

export function readPendingStudentHandRaiseCommand(
  accountId: string,
  _classSessionId?: string,
): PendingStudentHandRaiseCommand | undefined {
  const prefix = `fc-g3.student.hand-raise.v3:${accountId}:`;
  const storageKeys = readStoredIdempotentCommandKeys(prefix);
  const commands = readStoredIdempotentCommands(prefix);
  if (storageKeys.length !== commands.length)
    return { action: "ambiguous", storageKey: storageKeys[0] ?? prefix };
  if (commands.length > 1)
    return { action: "ambiguous", storageKey: commands[0]!.storageKey };
  const command = commands[0];
  if (!command) return undefined;
  const record = parseStudentHandRaiseCommandRecord(
    command.payload,
    accountId,
    command.storageKey,
  );
  if (!record) return { action: "ambiguous", storageKey: command.storageKey };
  const common = {
    accountId: record.account_id,
    classSessionId: record.class_session_id,
    courseId: record.course_id,
    idempotencyKey: command.idempotencyKey,
    record,
    storageKey: command.storageKey,
  } as const;
  return record.operation === "raise"
    ? {
        ...common,
        action: "raise",
        expectedVersion: null,
        itemId: null,
      }
    : {
        ...common,
        action: "withdraw",
        expectedVersion: record.expected_version!,
        itemId: record.item_id!,
      };
}

export function settleStudentHandRaiseCommand(
  command: PendingStudentHandRaiseCommand,
): void {
  if (command.action !== "ambiguous")
    clearStoredIdempotentCommand(command.storageKey);
}

export function withdrawHandActivity(
  writeLease: SessionWriteLease | undefined,
  accountId: string,
  courseId: string,
  classSessionId: string,
  itemId: string,
  expectedVersion: number,
  signal?: AbortSignal,
) {
  const body = { expected_version: expectedVersion };
  const record: StudentHandRaiseCommandRecord = {
    account_id: accountId,
    class_session_id: classSessionId,
    course_id: courseId,
    expected_version: expectedVersion,
    item_id: itemId,
    operation: "withdraw",
    payload: body,
    record_version: 1,
  };
  return runStudentHandRaiseCommand(writeLease, record, signal);
}

export function retryPendingStudentHandRaiseCommand(
  writeLease: SessionWriteLease | undefined,
  command: PendingStudentHandRaiseCommand,
  signal?: AbortSignal,
) {
  if (command.action !== "ambiguous")
    return runStudentHandRaiseCommand(
      writeLease,
      command.record,
      signal,
      command.storageKey,
    );
  return Promise.reject(new Error("ambiguous_hand_raise_command"));
}

function runStudentHandRaiseCommand(
  writeLease: SessionWriteLease | undefined,
  record: StudentHandRaiseCommandRecord,
  signal?: AbortSignal,
  storageKey = studentHandRaiseStorageKey(record),
) {
  return runStoredIdempotentCommand(
    writeLease,
    storageKey,
    record,
    (csrf, key) =>
      record.operation === "raise"
        ? raiseHand(record.class_session_id, csrf, key, requestOptions(signal))
        : withdrawHand(
            record.item_id!,
            { expected_version: record.expected_version! },
            csrf,
            key,
            requestOptions(signal),
          ),
    () => getStudentHandRaise(record.class_session_id, requestOptions(signal)),
  );
}

function parseStudentHandRaiseCommandRecord(
  value: unknown,
  accountId: string,
  storageKey: string,
): StudentHandRaiseCommandRecord | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const record = value as Partial<StudentHandRaiseCommandRecord>;
  if (
    record.record_version !== 1 ||
    record.account_id !== accountId ||
    typeof record.course_id !== "string" ||
    typeof record.class_session_id !== "string" ||
    (record.operation !== "raise" && record.operation !== "withdraw") ||
    !record.payload ||
    typeof record.payload !== "object" ||
    Array.isArray(record.payload)
  )
    return;
  if (
    record.operation === "raise" &&
    (record.item_id !== null ||
      record.expected_version !== null ||
      Object.keys(record.payload).length !== 0)
  )
    return;
  if (
    record.operation === "withdraw" &&
    (typeof record.item_id !== "string" ||
      typeof record.expected_version !== "number" ||
      Object.keys(record.payload).length !== 1 ||
      record.payload.expected_version !== record.expected_version)
  )
    return;
  const parsed = record as StudentHandRaiseCommandRecord;
  return studentHandRaiseStorageKey(parsed) === storageKey ? parsed : undefined;
}

function studentHandRaiseStorageKey(record: StudentHandRaiseCommandRecord) {
  const suffix =
    record.operation === "raise"
      ? `${record.class_session_id}:raise`
      : `${record.class_session_id}:withdraw:${record.item_id}`;
  return `fc-g3.student.hand-raise.v3:${record.account_id}:${suffix}`;
}

export async function checkIn(
  writeLease: SessionWriteLease | undefined,
  classSessionId: string,
  joinFlowHandle: string,
  browserNonce: string,
) {
  return checkInClassSession(
    classSessionId,
    { join_flow_handle: joinFlowHandle, browser_nonce: browserNonce },
    readSessionCsrfToken(writeLease),
    crypto.randomUUID(),
    clientOptions,
  );
}

function requestOptions(signal?: AbortSignal): ApiClientOptions {
  return signal ? { ...clientOptions, signal } : clientOptions;
}

export function loadSurvey(exitPulseInstanceId: string, signal?: AbortSignal) {
  return getStudentExitPulse(exitPulseInstanceId, requestOptions(signal));
}
export async function loadSurveyIdentity(
  courseId: string,
  signal?: AbortSignal,
) {
  const options = requestOptions(signal);
  const [session, courses, rosterSelf] = await Promise.all([
    getSession(options),
    listStudentCourses(options),
    getStudentRosterSelf(courseId, options),
  ]);
  const course = courses.courses.find((value) => value.course_id === courseId);
  if (!course) throw new Error("Survey course is unavailable");
  return {
    accountId: session.account_id,
    courseReference: course.stable_course_key,
    realName: rosterSelf.roster_member.display_name,
  };
}
export function recoverSurvey(
  exitPulseInstanceId: string,
  attemptId: string,
  signal?: AbortSignal,
) {
  return getExitPulseReceipt(
    exitPulseInstanceId,
    attemptId,
    requestOptions(signal),
  );
}
export function submitSurvey(
  writeLease: SessionWriteLease | undefined,
  exitPulseInstanceId: string,
  answers: Record<string, unknown>,
  attemptId: string,
  configurationVersion: number,
  signal?: AbortSignal,
) {
  return submitExitPulse(
    exitPulseInstanceId,
    {
      answers,
      attempt_id: attemptId,
      configuration_version: configurationVersion,
    },
    readSessionCsrfToken(writeLease),
    attemptId,
    requestOptions(signal),
  );
}

export type ActiveStudentLivePoll = Extract<
  StudentLiveClassroomSurvey,
  { activity_kind: "live_poll" }
>;
export async function loadLivePoll(
  classSessionId: string,
  signal?: AbortSignal,
): Promise<ActiveStudentLivePoll> {
  const survey = await getStudentClassSessionLivePoll(
    classSessionId,
    requestOptions(signal),
  );
  if (survey.activity_kind !== "live_poll")
    throw new ApiClientError("loadLivePoll", 404, "resource_not_found");
  return survey;
}
export function submitLivePollResponse(
  writeLease: SessionWriteLease | undefined,
  survey: StudentLiveClassroomSurvey,
  answers: Record<string, unknown>,
  attemptId: string,
  signal?: AbortSignal,
) {
  const body = {
    answers,
    attempt_id: attemptId,
    configuration_version: survey.configuration_version!,
  };
  if (survey.activity_kind === "learning_signal")
    return Promise.reject(
      new ApiClientError("submitLivePoll", 410, "invalid_state"),
    );
  return submitLivePoll(
    survey.live_poll_instance_id,
    body,
    readSessionCsrfToken(writeLease),
    attemptId,
    requestOptions(signal),
  );
}

export function recoverLivePollResponse(
  survey: StudentLiveClassroomSurvey,
  attemptId: string,
  signal?: AbortSignal,
) {
  return survey.activity_kind === "learning_signal"
    ? getLearningSignalReceipt(
        survey.learning_signal_instance_id,
        attemptId,
        requestOptions(signal),
      )
    : getLivePollReceipt(
        survey.live_poll_instance_id,
        attemptId,
        requestOptions(signal),
      );
}

function studentFailure<Value>(error: unknown): StudentReadResult<Value> {
  if (error instanceof ApiClientError) {
    if (
      error.code === "unauthenticated" ||
      error.code === "forbidden" ||
      error.code === "resource_not_found"
    ) {
      return { kind: error.code };
    }
  }
  return { kind: "dependency_unavailable" };
}
