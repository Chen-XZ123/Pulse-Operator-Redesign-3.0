import { assertSessionWriteLease } from "../_components/auth/write-lease";

import type { SessionWriteLease } from "../_components/auth/write-lease";
import { teacherControlSurveyActivity } from "@classroom-tool/api-client";
import {
  libraryArchiveListTemplates,
  libraryArchiveSetTemplate,
  libraryArchiveListClassSessions,
  libraryArchiveSetClassSession,
} from "@classroom-tool/api-client";
import {
  ApiClientError,
  readTeachingConsole,
  activateClassSession,
  closeClassSessionCheckIn,
  reopenClassSessionCheckIn,
  addOneMinuteToLivePoll,
  completeClassSession,
  createClassSession,
  deleteSyntheticClassSession,
  getClassSession,
  getClassSessionAttendance,
  getClassSessionLaunchPackage,
  getOperatorCourse,
  getSession,
  issueClassSessionDisplayGrant,
  listClassSessions,
  listCourseRoster,
  listOperatorCourses,
  openClassSessionCheckIn,
  revokeClassSessionDisplayGrant,
  revokeClassSessionEntry,
  type ClassSessionTransitionRequest,
  type CreateClassSessionRequest,
  type DisplayGrantRequest,
  type OperatorCourseDetail,
  type OperatorCourseList,
  type OperatorCourseRoster,
  createSurveyDefinition,
  deleteSurveyDefinition,
  copySurveyDefinition,
  listSurveyDefinitions,
  updateSurveyDefinition,
  createExitPulse,
  configureExitPulseLobby,
  getExitPulseResults,
  getSurveyDefinition,
  openExitPulse,
  addOneMinuteToExitPulse,
  lockDueExitPulse,
  closeExitPulse,
  reviewExitPulse,
  publishExitPulseResults,
  getExitPulse,
  type SurveyDefinitionRequest,
  createExitPulseExportAttempt,
  listExitPulseExportAttempts,
  listExitPulseFrozenResultRevisions,
  createSurveyExportDownloadAuthorization,
  downloadSurveyExportArtifact,
  closeLivePoll,
  configureLivePollLobby,
  createLivePoll,
  getCurrentLivePoll,
  getLearningSignalResults,
  getLivePollResults,
  lockDueLivePoll,
  openLivePoll,
  type LearningSignal,
  type LivePoll,
  type StudentLiveClassroomSurvey,
  getOperatorHandRaiseQueue,
  acknowledgeHandRaise,
  serveHandRaise,
  clearHandRaise,
  revealSurveyResultIdentities,
} from "@classroom-tool/api-client";

import {
  clearStoredIdempotentCommand,
  readSessionCsrfToken,
  readStoredIdempotentCommandKeys,
  readStoredIdempotentCommands,
  runStoredIdempotentCommand,
  StoredCommandConflictError,
  type StoredIdempotentCommand,
} from "../_components/auth/session-client";
import { operatorFetch } from "./operator-fetch";

const injectedBaseUrl =
  process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim();
export const clientOptions = injectedBaseUrl
  ? { baseUrl: injectedBaseUrl, fetch: operatorFetch }
  : { fetch: operatorFetch };

export async function loadOperatorCourses(): Promise<OperatorCourseList> {
  await getSession(clientOptions);
  return listOperatorCourses(clientOptions);
}

export async function loadOperatorCourse(courseId: string): Promise<{
  readonly detail: OperatorCourseDetail;
  readonly roster: OperatorCourseRoster;
}> {
  const [detail, roster] = await Promise.all([
    getOperatorCourse(courseId, clientOptions),
    listCourseRoster(courseId, clientOptions),
  ]);
  return { detail, roster };
}

export function loadClassSessions(courseId: string) {
  return listClassSessions(courseId, clientOptions);
}
export function loadExitPulseExportRevisions(courseId: string) {
  return listExitPulseFrozenResultRevisions(courseId, clientOptions);
}
export function loadExitPulseExportAttempts(courseId: string) {
  return listExitPulseExportAttempts(courseId, clientOptions);
}
export function requestExitPulseExport(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  frozenResultRevisionId: string,
  format: "csv" | "xlsx",
) {
  return surveyCommand(
    writeLease,
    `course:${courseId}:exit-pulse-export:${frozenResultRevisionId}:${format}`,
    { frozen_result_revision_id: frozenResultRevisionId, format },
    (csrf, key) =>
      createExitPulseExportAttempt(
        courseId,
        { frozen_result_revision_id: frozenResultRevisionId, format },
        csrf,
        key,
        clientOptions,
      ),
    () => loadExitPulseExportAttempts(courseId),
  );
}
export function requestRealNameExitPulseExport(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  frozenResultRevisionId: string,
  format: "csv" | "xlsx",
  idempotencyKey: string,
) {
  return createExitPulseExportAttempt(
    courseId,
    {
      frozen_result_revision_id: frozenResultRevisionId,
      format,
      identity_presentation: "real_name",
      confirmed_real_name_access: true,
    },
    readSessionCsrfToken(writeLease),
    idempotencyKey,
    clientOptions,
  );
}
export async function downloadExitPulseExport(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  exportArtifactId: string,
) {
  const grant = await createSurveyExportDownloadAuthorization(
    courseId,
    exportArtifactId,
    readSessionCsrfToken(writeLease),
    clientOptions,
  );
  return downloadSurveyExportArtifact(
    courseId,
    exportArtifactId,
    grant.download_grant,
    clientOptions,
  );
}

export function loadClassSession(
  courseId: string,
  classSessionId: string,
  signal?: AbortSignal,
) {
  return getClassSession(
    courseId,
    classSessionId,
    signal ? { ...clientOptions, signal } : clientOptions,
  );
}

export function loadHandRaiseQueue(
  courseId: string,
  classSessionId: string,
  signal?: AbortSignal,
) {
  return getOperatorHandRaiseQueue(
    courseId,
    classSessionId,
    signal ? { ...clientOptions, signal } : clientOptions,
  );
}

export function acknowledgeHandRaiseActivity(
  writeLease: SessionWriteLease | undefined,
  accountId: string,
  courseId: string,
  classSessionId: string,
  itemId: string,
  expectedVersion: number,
) {
  return operatorHandRaiseCommand(
    writeLease,
    courseId,
    accountId,
    classSessionId,
    itemId,
    "acknowledge",
    expectedVersion,
  );
}

export function serveHandRaiseActivity(
  writeLease: SessionWriteLease | undefined,
  accountId: string,
  courseId: string,
  classSessionId: string,
  itemId: string,
  expectedVersion: number,
) {
  return operatorHandRaiseCommand(
    writeLease,
    courseId,
    accountId,
    classSessionId,
    itemId,
    "serve",
    expectedVersion,
  );
}

export function clearHandRaiseActivity(
  writeLease: SessionWriteLease | undefined,
  accountId: string,
  courseId: string,
  classSessionId: string,
  itemId: string,
  expectedVersion: number,
) {
  return operatorHandRaiseCommand(
    writeLease,
    courseId,
    accountId,
    classSessionId,
    itemId,
    "clear",
    expectedVersion,
  );
}

export type PendingOperatorHandRaiseCommand =
  | {
      readonly action: "acknowledge" | "clear" | "serve";
      readonly accountId: string;
      readonly classSessionId: string;
      readonly courseId: string;
      readonly expectedVersion: number;
      readonly idempotencyKey: string;
      readonly itemId: string;
      readonly record: OperatorHandRaiseCommandRecord;
      readonly storageKey: string;
    }
  | { readonly action: "ambiguous"; readonly storageKey: string };

type OperatorHandRaiseCommandRecord = {
  readonly account_id: string;
  readonly class_session_id: string;
  readonly course_id: string;
  readonly expected_version: number;
  readonly item_id: string;
  readonly operation: "acknowledge" | "clear" | "serve";
  readonly payload: Readonly<{ expected_version: number }>;
  readonly record_version: 1;
};

export function readPendingOperatorHandRaiseCommand(
  accountId: string,
  _classSessionId?: string,
): PendingOperatorHandRaiseCommand | undefined {
  const prefix = `fc-g3.operator.hand-raise.v3:${accountId}:`;
  const storageKeys = readStoredIdempotentCommandKeys(prefix);
  const commands = readStoredIdempotentCommands(prefix);
  if (storageKeys.length !== commands.length)
    return { action: "ambiguous", storageKey: storageKeys[0] ?? prefix };
  if (commands.length > 1)
    return { action: "ambiguous", storageKey: commands[0]!.storageKey };
  const command = commands[0];
  if (!command) return undefined;
  const record = parseOperatorHandRaiseCommandRecord(
    command.payload,
    accountId,
    command.storageKey,
  );
  return record
    ? {
        accountId: record.account_id,
        action: record.operation,
        classSessionId: record.class_session_id,
        courseId: record.course_id,
        expectedVersion: record.expected_version,
        idempotencyKey: command.idempotencyKey,
        itemId: record.item_id,
        record,
        storageKey: command.storageKey,
      }
    : { action: "ambiguous", storageKey: command.storageKey };
}

export function settleOperatorHandRaiseCommand(
  command: PendingOperatorHandRaiseCommand,
): void {
  if (command.action !== "ambiguous")
    clearStoredIdempotentCommand(command.storageKey);
}

export function retryPendingOperatorHandRaiseCommand(
  writeLease: SessionWriteLease | undefined,
  command: PendingOperatorHandRaiseCommand,
) {
  if (command.action !== "ambiguous")
    return runOperatorHandRaiseCommand(
      writeLease,
      command.record,
      command.storageKey,
    );
  return Promise.reject(new Error("ambiguous_hand_raise_command"));
}

async function operatorHandRaiseCommand(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  accountId: string,
  classSessionId: string,
  itemId: string,
  operation: "acknowledge" | "serve" | "clear",
  expectedVersion: number,
) {
  const body = { expected_version: expectedVersion };
  const record: OperatorHandRaiseCommandRecord = {
    account_id: accountId,
    class_session_id: classSessionId,
    course_id: courseId,
    expected_version: expectedVersion,
    item_id: itemId,
    operation,
    payload: body,
    record_version: 1,
  };
  return runOperatorHandRaiseCommand(writeLease, record);
}

function runOperatorHandRaiseCommand(
  writeLease: SessionWriteLease | undefined,
  record: OperatorHandRaiseCommandRecord,
  storageKey = operatorHandRaiseStorageKey(record),
) {
  const body = { expected_version: record.expected_version };
  return runStoredIdempotentCommand(
    writeLease,
    storageKey,
    record,
    (csrf, key) =>
      record.operation === "acknowledge"
        ? acknowledgeHandRaise(
            record.course_id,
            record.item_id,
            body,
            csrf,
            key,
            clientOptions,
          )
        : record.operation === "serve"
          ? serveHandRaise(
              record.course_id,
              record.item_id,
              body,
              csrf,
              key,
              clientOptions,
            )
          : clearHandRaise(
              record.course_id,
              record.item_id,
              body,
              csrf,
              key,
              clientOptions,
            ),
    () => loadHandRaiseQueue(record.course_id, record.class_session_id),
  );
}

function parseOperatorHandRaiseCommandRecord(
  value: unknown,
  accountId: string,
  storageKey: string,
): OperatorHandRaiseCommandRecord | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const record = value as Partial<OperatorHandRaiseCommandRecord>;
  if (
    record.record_version !== 1 ||
    record.account_id !== accountId ||
    typeof record.course_id !== "string" ||
    typeof record.class_session_id !== "string" ||
    typeof record.item_id !== "string" ||
    typeof record.expected_version !== "number" ||
    (record.operation !== "acknowledge" &&
      record.operation !== "serve" &&
      record.operation !== "clear") ||
    !record.payload ||
    Object.keys(record.payload).length !== 1 ||
    record.payload.expected_version !== record.expected_version
  )
    return;
  const parsed = record as OperatorHandRaiseCommandRecord;
  return operatorHandRaiseStorageKey(parsed) === storageKey
    ? parsed
    : undefined;
}

function operatorHandRaiseStorageKey(record: OperatorHandRaiseCommandRecord) {
  return (
    `fc-g3.operator.hand-raise.v3:${record.account_id}:` +
    `${record.class_session_id}:${record.operation}:${record.item_id}`
  );
}

export function loadLaunchPackage(courseId: string, classSessionId: string) {
  return getClassSessionLaunchPackage(courseId, classSessionId, clientOptions);
}

export function loadAttendance(courseId: string, classSessionId: string) {
  return getClassSessionAttendance(courseId, classSessionId, clientOptions);
}

async function command<T>(
  writeLease: SessionWriteLease | undefined,
  action: (csrfToken: string, idempotencyKey: string) => Promise<T>,
): Promise<T> {
  return action(readSessionCsrfToken(writeLease), crypto.randomUUID());
}

async function surveyCommand<T>(
  writeLease: SessionWriteLease | undefined,
  scope: string,
  payload: unknown,
  action: (csrfToken: string, idempotencyKey: string) => Promise<T>,
  reconcile: () => Promise<unknown>,
): Promise<T> {
  const session = assertSessionWriteLease(writeLease);
  return runStoredIdempotentCommand(
    writeLease,
    `ct-s05.operator.v1:${session.accountId}:${scope}`,
    payload,
    action,
    reconcile,
    {
      requireRecoveryStorage:
        scope.startsWith("libraryArchive:template:") ||
        /^survey-definition:[^:]+:(copy|update|delete)$/u.test(scope),
    },
  );
}

export function createSession(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  request: CreateClassSessionRequest,
) {
  return surveyCommand(
    writeLease,
    `course:${courseId}:create-class-session`,
    request,
    (csrf, key) =>
      createClassSession(courseId, request, csrf, key, clientOptions),
    () => loadClassSessions(courseId),
  );
}

export function createSurvey(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  request: SurveyDefinitionRequest,
) {
  return surveyCommand(
    writeLease,
    `course:${courseId}:create-survey`,
    request,
    (csrf, key) =>
      createSurveyDefinition(courseId, request, csrf, key, clientOptions),
    () => listSurveyTemplates(courseId),
  );
}
export function listSurveyTemplates(courseId: string, archived = false) {
  return archived
    ? libraryArchiveListTemplates(courseId, clientOptions)
    : listSurveyDefinitions(courseId, clientOptions);
}
export function copySurveyTemplate(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  surveyDefinitionId: string,
  destinationTitle: string,
  sourceExpectedVersion: number,
) {
  const body = {
    destination_title: destinationTitle,
    source_expected_version: sourceExpectedVersion,
  };
  return surveyCommand(
    writeLease,
    `survey-definition:${surveyDefinitionId}:copy`,
    body,
    (csrf, key) =>
      copySurveyDefinition(
        courseId,
        surveyDefinitionId,
        body,
        csrf,
        key,
        clientOptions,
      ),
    () => listSurveyTemplates(courseId),
  );
}
export function updateSurvey(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  surveyDefinitionId: string,
  expectedVersion: number,
  request: SurveyDefinitionRequest,
) {
  const body = { ...request, expected_version: expectedVersion };
  return surveyCommand(
    writeLease,
    `survey-definition:${surveyDefinitionId}:update`,
    body,
    (csrf, key) =>
      updateSurveyDefinition(
        courseId,
        surveyDefinitionId,
        body,
        csrf,
        key,
        clientOptions,
      ),
    () => getSurveyDefinition(courseId, surveyDefinitionId, clientOptions),
  );
}
export function deleteSurveyTemplate(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  surveyDefinitionId: string,
  expectedVersion: number,
) {
  return surveyCommand(
    writeLease,
    `survey-definition:${surveyDefinitionId}:delete`,
    {
      survey_definition_id: surveyDefinitionId,
      expected_version: expectedVersion,
      confirmed: true,
    },
    (csrf, key) =>
      deleteSurveyDefinition(
        courseId,
        surveyDefinitionId,
        { confirmed: true, expected_version: expectedVersion },
        csrf,
        key,
        clientOptions,
      ),
    () => listSurveyTemplates(courseId),
  );
}
export function createSurveyPulse(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  classSessionId: string,
  surveyDefinitionId: string,
) {
  const body = { survey_definition_id: surveyDefinitionId };
  return surveyCommand(
    writeLease,
    `class-session:${classSessionId}:create-pulse`,
    body,
    (csrf, key) =>
      createExitPulse(courseId, classSessionId, body, csrf, key, clientOptions),
    () => readTeachingConsole(courseId, classSessionId, clientOptions),
  );
}

export type PendingTemplateApplication =
  | {
      readonly definitionId: string;
      readonly retry: () => Promise<unknown>;
    }
  | { readonly definitionId?: never; readonly retry?: never };

export function readPendingTemplateApplication(
  writeLease: SessionWriteLease | undefined,
  accountId: string,
  courseId: string,
  classSessionId: string,
  kind: "live_poll" | "exit_pulse",
): PendingTemplateApplication | undefined {
  const storageKey =
    kind === "live_poll"
      ? `fc-g3.operator.live-survey.v2:${accountId}:${classSessionId}:live_poll:new:create-live-poll`
      : `ct-s05.operator.v1:${accountId}:class-session:${classSessionId}:create-pulse`;
  if (!readStoredIdempotentCommandKeys(storageKey).includes(storageKey)) return;
  const saved = readStoredIdempotentCommands(storageKey).find(
    (command) => command.storageKey === storageKey,
  );
  if (!saved) return {};
  if (kind === "live_poll") {
    const record = parseLiveSurveyCommandRecord(
      saved.payload,
      accountId,
      storageKey,
    );
    if (
      !record ||
      record.course_id !== courseId ||
      record.class_session_id !== classSessionId ||
      record.operation !== "create-live-poll"
    )
      return {};
    return {
      definitionId: record.payload.survey_definition_id as string,
      retry: () =>
        retryStoredTemplateApplication(
          writeLease,
          saved,
          (csrf, key) => dispatchLiveSurveyCommand(record, csrf, key),
          () => readTeachingConsole(courseId, classSessionId, clientOptions),
        ),
    };
  }
  const payload = saved.payload;
  if (
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload) ||
    Object.keys(payload).length !== 1 ||
    !("survey_definition_id" in payload) ||
    typeof payload.survey_definition_id !== "string"
  )
    return {};
  const body = { survey_definition_id: payload.survey_definition_id };
  return {
    definitionId: body.survey_definition_id,
    retry: () =>
      retryStoredTemplateApplication(
        writeLease,
        saved,
        (csrf, key) =>
          createExitPulse(
            courseId,
            classSessionId,
            body,
            csrf,
            key,
            clientOptions,
          ),
        () => readTeachingConsole(courseId, classSessionId, clientOptions),
      ),
  };
}

async function retryStoredTemplateApplication<T>(
  writeLease: SessionWriteLease | undefined,
  saved: StoredIdempotentCommand,
  action: (csrf: string, key: string) => Promise<T>,
  reconcile: () => Promise<unknown>,
): Promise<T> {
  const current = () =>
    readStoredIdempotentCommands(saved.storageKey).find(
      (command) => command.storageKey === saved.storageKey,
    );
  const pending = current();
  const lease = assertSessionWriteLease(writeLease);
  if (saved.ownerAccount !== lease.accountId)
    throw new StoredCommandConflictError(saved.storageKey);
  const crossesSession = saved.leaseId !== lease.id;
  if (crossesSession) {
    await reconcile();
    assertSessionWriteLease(writeLease, saved.ownerAccount);
    if (current()?.idempotencyKey !== saved.idempotencyKey)
      throw new StoredCommandConflictError(saved.storageKey);
  }
  if (
    pending &&
    (pending.idempotencyKey !== saved.idempotencyKey ||
      JSON.stringify(pending.payload) !== JSON.stringify(saved.payload))
  )
    throw new StoredCommandConflictError(saved.storageKey);
  const settle = () => {
    if (current()?.idempotencyKey === saved.idempotencyKey)
      clearStoredIdempotentCommand(saved.storageKey);
  };
  try {
    // Keep the captured key even if another view already settled this request.
    const result = await action(
      readSessionCsrfToken(writeLease),
      saved.idempotencyKey,
    );
    settle();
    return result;
  } catch (error) {
    if (
      crossesSession &&
      error instanceof ApiClientError &&
      error.status === 409
    ) {
      await reconcile().catch(() => undefined);
      throw new StoredCommandConflictError(saved.storageKey);
    }
    if (
      error instanceof ApiClientError &&
      error.status >= 400 &&
      error.status < 500 &&
      ![401, 403].includes(error.status)
    )
      settle();
    throw error;
  }
}
export function loadSurveyPulse(
  courseId: string,
  classSessionId: string,
  signal?: AbortSignal,
) {
  return getExitPulse(courseId, classSessionId, {
    ...clientOptions,
    ...(signal ? { signal } : {}),
  });
}
export function loadSurveyDefinition(
  courseId: string,
  surveyDefinitionId: string,
  signal?: AbortSignal,
) {
  return getSurveyDefinition(courseId, surveyDefinitionId, {
    ...clientOptions,
    ...(signal ? { signal } : {}),
  });
}
export function configureSurveyPulse(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  exitPulseInstanceId: string,
  expectedVersion: number,
  participationMode: "identified" | "pseudonymous" | "anonymous",
  resultVisibility: "operator" | "display" | "reviewed_display",
  classSessionId?: string,
) {
  const body = {
    expected_version: expectedVersion,
    participation_mode: participationMode,
    result_visibility: resultVisibility,
  } as const;
  return surveyCommand(
    writeLease,
    `exit-pulse:${exitPulseInstanceId}:configure`,
    body,
    (csrf, key) =>
      configureExitPulseLobby(
        courseId,
        exitPulseInstanceId,
        body,
        csrf,
        key,
        clientOptions,
      ),
    () =>
      classSessionId
        ? getExitPulse(courseId, classSessionId, clientOptions)
        : getExitPulseResults(courseId, exitPulseInstanceId, clientOptions),
  );
}
export function openSurveyPulse(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  exitPulseInstanceId: string,
  expectedVersion: number,
  durationSeconds?: number,
  classSessionId?: string,
) {
  const body = {
    expected_version: expectedVersion,
    ...(durationSeconds === undefined
      ? {}
      : { duration_seconds: durationSeconds }),
  };
  return surveyCommand(
    writeLease,
    `exit-pulse:${exitPulseInstanceId}:open`,
    body,
    (csrf, key) =>
      openExitPulse(
        courseId,
        exitPulseInstanceId,
        body,
        csrf,
        key,
        clientOptions,
      ),
    () =>
      classSessionId
        ? getExitPulse(courseId, classSessionId, clientOptions)
        : getExitPulseResults(courseId, exitPulseInstanceId, clientOptions),
  );
}
function surveyTransition(
  writeLease: SessionWriteLease | undefined,
  operation: "add-one-minute" | "lock-due" | "close",
  courseId: string,
  exitPulseInstanceId: string,
  expectedVersion: number,
  deltaSeconds?: -30 | 30,
) {
  const body = {
    expected_version: expectedVersion,
    ...(deltaSeconds === undefined ? {} : { delta_seconds: deltaSeconds }),
  };
  return surveyCommand(
    writeLease,
    `exit-pulse:${exitPulseInstanceId}:${operation}`,
    body,
    (csrf, key) =>
      operation === "add-one-minute"
        ? addOneMinuteToExitPulse(
            courseId,
            exitPulseInstanceId,
            body,
            csrf,
            key,
            clientOptions,
          )
        : operation === "lock-due"
          ? lockDueExitPulse(
              courseId,
              exitPulseInstanceId,
              body,
              csrf,
              key,
              clientOptions,
            )
          : closeExitPulse(
              courseId,
              exitPulseInstanceId,
              body,
              csrf,
              key,
              clientOptions,
            ),
    () => getExitPulseResults(courseId, exitPulseInstanceId, clientOptions),
  );
}
export const addSurveyMinute = (
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  exitPulseInstanceId: string,
  expectedVersion: number,
  deltaSeconds?: -30 | 30,
) =>
  surveyTransition(
    writeLease,
    "add-one-minute",
    courseId,
    exitPulseInstanceId,
    expectedVersion,
    deltaSeconds,
  );
export const lockDueSurvey = (
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  exitPulseInstanceId: string,
  expectedVersion: number,
) =>
  surveyTransition(
    writeLease,
    "lock-due",
    courseId,
    exitPulseInstanceId,
    expectedVersion,
  );
export const closeSurvey = (
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  exitPulseInstanceId: string,
  expectedVersion: number,
) =>
  surveyTransition(
    writeLease,
    "close",
    courseId,
    exitPulseInstanceId,
    expectedVersion,
  );
export function reviewSurvey(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  exitPulseInstanceId: string,
  expectedVersion: number,
  decision: "keep_private" | "publish_aggregate",
  classSessionId?: string,
) {
  const body = { expected_version: expectedVersion, decision } as const;
  return surveyCommand(
    writeLease,
    `exit-pulse:${exitPulseInstanceId}:review`,
    body,
    (csrf, key) =>
      reviewExitPulse(
        courseId,
        exitPulseInstanceId,
        body,
        csrf,
        key,
        clientOptions,
      ),
    () => getExitPulseResults(courseId, exitPulseInstanceId, clientOptions),
  );
}
export function publishSurvey(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  exitPulseInstanceId: string,
  expectedVersion: number,
  classSessionId?: string,
) {
  const body = { expected_version: expectedVersion };
  return surveyCommand(
    writeLease,
    `exit-pulse:${exitPulseInstanceId}:publish`,
    body,
    (csrf, key) =>
      publishExitPulseResults(
        courseId,
        exitPulseInstanceId,
        body,
        csrf,
        key,
        clientOptions,
      ),
    () => getExitPulseResults(courseId, exitPulseInstanceId, clientOptions),
  );
}
export function loadSurveyResults(
  courseId: string,
  exitPulseInstanceId: string,
  signal?: AbortSignal,
) {
  return getExitPulseResults(courseId, exitPulseInstanceId, {
    ...clientOptions,
    ...(signal ? { signal } : {}),
  });
}

export function revealSurveyIdentities(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  classSessionId: string,
  surveyKind: "exit_pulse" | "live_poll",
  targetInstanceId: string,
  expectedResultVersion: number,
  idempotencyKey: string,
) {
  return revealSurveyResultIdentities(
    courseId,
    {
      class_session_id: classSessionId,
      survey_kind: surveyKind,
      target_instance_id: targetInstanceId,
      expected_result_version: expectedResultVersion,
      confirmed: true,
    },
    readSessionCsrfToken(writeLease),
    idempotencyKey,
    clientOptions,
  );
}

export function loadLivePoll(
  courseId: string,
  classSessionId: string,
  signal?: AbortSignal,
) {
  return getCurrentLivePoll(
    courseId,
    classSessionId,
    signal ? { ...clientOptions, signal } : clientOptions,
  );
}
export function createLivePollActivity(
  writeLease: SessionWriteLease | undefined,
  accountId: string,
  courseId: string,
  classSessionId: string,
  surveyDefinitionId: string,
  observedActivityId: string | null,
) {
  return runLiveSurveyCommand(writeLease, {
    account_id: accountId,
    activity_id: null,
    activity_kind: "live_poll",
    class_session_id: classSessionId,
    course_id: courseId,
    observed_activity_id: observedActivityId,
    observed_closes_at: null,
    operation: "create-live-poll",
    payload: { survey_definition_id: surveyDefinitionId },
    record_version: 1,
  });
}
type LiveSurveyCommandOperation =
  | "add-one-minute"
  | "close"
  | "configure"
  | "create-learning-signal"
  | "create-live-poll"
  | "lock-due"
  | "open";

type LiveSurveyCommandRecord = {
  readonly account_id: string;
  readonly activity_id: string | null;
  readonly activity_kind: "learning_signal" | "live_poll";
  readonly class_session_id: string;
  readonly course_id: string;
  readonly observed_activity_id: string | null;
  readonly observed_closes_at: string | null;
  readonly operation: LiveSurveyCommandOperation;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly record_version: 1;
};

export type PendingLivePollCommand =
  | {
      readonly accountId: string;
      readonly action: LiveSurveyCommandOperation;
      readonly activityId: string | null;
      readonly activityKind: "learning_signal" | "live_poll";
      readonly classSessionId: string;
      readonly courseId: string;
      readonly idempotencyKey: string;
      readonly observedActivityId: string | null;
      readonly observedClosesAt: string | null;
      readonly payload: Readonly<Record<string, unknown>>;
      readonly record: LiveSurveyCommandRecord;
      readonly storageKey: string;
    }
  | {
      readonly action: "ambiguous";
      readonly payload: Readonly<Record<string, unknown>>;
      readonly storageKey: string;
    };

export function readPendingLivePollCommand(
  accountId: string,
  _classSessionId?: string,
  _current?: StudentLiveClassroomSurvey,
): PendingLivePollCommand | undefined {
  const prefix = `fc-g3.operator.live-survey.v2:${accountId}:`;
  const storageKeys = readStoredIdempotentCommandKeys(prefix);
  const commands = readStoredIdempotentCommands(prefix);
  if (storageKeys.length !== commands.length)
    return {
      action: "ambiguous",
      payload: {},
      storageKey: storageKeys[0] ?? prefix,
    };
  const first = commands[0];
  if (!first) return undefined;
  if (commands.length > 1)
    return { action: "ambiguous", payload: {}, storageKey: first.storageKey };
  const record = parseLiveSurveyCommandRecord(
    first.payload,
    accountId,
    first.storageKey,
  );
  return record
    ? {
        accountId: record.account_id,
        action: record.operation,
        activityId: record.activity_id,
        activityKind: record.activity_kind,
        classSessionId: record.class_session_id,
        courseId: record.course_id,
        idempotencyKey: first.idempotencyKey,
        observedActivityId: record.observed_activity_id,
        observedClosesAt: record.observed_closes_at,
        payload: record.payload,
        record,
        storageKey: first.storageKey,
      }
    : { action: "ambiguous", payload: {}, storageKey: first.storageKey };
}

export function settlePendingLivePollCommand(
  command: PendingLivePollCommand,
): void {
  if (command.action !== "ambiguous")
    clearStoredIdempotentCommand(command.storageKey);
}

export function retryPendingLivePollCommand(
  writeLease: SessionWriteLease | undefined,
  command: PendingLivePollCommand,
) {
  return command.action === "ambiguous"
    ? Promise.reject(new Error("ambiguous_live_poll_command"))
    : runLiveSurveyCommand(writeLease, command.record, command.storageKey);
}
export function configureLivePollActivity(
  writeLease: SessionWriteLease | undefined,
  accountId: string,
  courseId: string,
  classSessionId: string,
  livePollInstanceId: string,
  expectedVersion: number,
  participationMode: "identified" | "pseudonymous" | "anonymous",
  resultVisibility: "operator" | "display",
) {
  const body = {
    expected_version: expectedVersion,
    participation_mode: participationMode,
    result_visibility: resultVisibility,
  } as const;
  return runLiveSurveyCommand(writeLease, {
    account_id: accountId,
    activity_id: livePollInstanceId,
    activity_kind: "live_poll",
    class_session_id: classSessionId,
    course_id: courseId,
    observed_activity_id: null,
    observed_closes_at: null,
    operation: "configure",
    payload: body,
    record_version: 1,
  });
}
export function transitionLivePollActivity(
  writeLease: SessionWriteLease | undefined,
  accountId: string,
  courseId: string,
  classSessionId: string,
  kind: "live_poll" | "learning_signal",
  operation: "open" | "add-one-minute" | "lock-due" | "close",
  instanceId: string,
  expectedVersion: number,
  observedClosesAt: string | null = null,
  timing: {
    readonly durationSeconds?: number;
    readonly deltaSeconds?: -30 | 30;
  } = {},
) {
  const body = {
    expected_version: expectedVersion,
    ...(operation === "open" && timing.durationSeconds !== undefined
      ? { duration_seconds: timing.durationSeconds }
      : {}),
    ...(operation === "add-one-minute" && timing.deltaSeconds !== undefined
      ? { delta_seconds: timing.deltaSeconds }
      : {}),
  };
  return runLiveSurveyCommand(writeLease, {
    account_id: accountId,
    activity_id: instanceId,
    activity_kind: kind,
    class_session_id: classSessionId,
    course_id: courseId,
    observed_activity_id: null,
    observed_closes_at:
      operation === "add-one-minute" ? observedClosesAt : null,
    operation,
    payload: body,
    record_version: 1,
  });
}
export function loadLivePollResults(
  kind: "live_poll" | "learning_signal",
  courseId: string,
  instanceId: string,
  signal?: AbortSignal,
) {
  const options = signal ? { ...clientOptions, signal } : clientOptions;
  return kind === "learning_signal"
    ? getLearningSignalResults(courseId, instanceId, options)
    : getLivePollResults(courseId, instanceId, options);
}

function runLiveSurveyCommand(
  writeLease: SessionWriteLease | undefined,
  record: LiveSurveyCommandRecord,
  storageKey = liveSurveyStorageKey(record),
) {
  return runStoredIdempotentCommand(
    writeLease,
    storageKey,
    record,
    (csrf, key) => dispatchLiveSurveyCommand(record, csrf, key),
    () =>
      getCurrentLivePoll(
        record.course_id,
        record.class_session_id,
        clientOptions,
      ),
  );
}

function dispatchLiveSurveyCommand(
  record: LiveSurveyCommandRecord,
  csrf: string,
  key: string,
): Promise<LearningSignal | LivePoll> {
  if (record.operation === "create-live-poll")
    return createLivePoll(
      record.course_id,
      record.class_session_id,
      { survey_definition_id: record.payload.survey_definition_id as string },
      csrf,
      key,
      clientOptions,
    );
  if (record.activity_kind === "learning_signal")
    return Promise.reject(
      new ApiClientError("retiredLearningSignal", 410, "invalid_state"),
    );
  const activityId = record.activity_id!;
  const expected = {
    expected_version: record.payload.expected_version as number,
  };
  if (record.operation === "configure") {
    const participationMode = record.payload.participation_mode as
      | "identified"
      | "pseudonymous"
      | "anonymous";
    return configureLivePollLobby(
      record.course_id,
      activityId,
      {
        ...expected,
        participation_mode: participationMode,
        result_visibility: record.payload.result_visibility as
          | "display"
          | "operator",
      },
      csrf,
      key,
      clientOptions,
    );
  }
  return record.operation === "open"
    ? openLivePoll(
        record.course_id,
        activityId,
        {
          ...expected,
          ...(typeof record.payload.duration_seconds === "number"
            ? { duration_seconds: record.payload.duration_seconds }
            : {}),
        },
        csrf,
        key,
        clientOptions,
      )
    : record.operation === "add-one-minute"
      ? addOneMinuteToLivePoll(
          record.course_id,
          activityId,
          {
            ...expected,
            ...(record.payload.delta_seconds === -30 ||
            record.payload.delta_seconds === 30
              ? { delta_seconds: record.payload.delta_seconds }
              : {}),
          },
          csrf,
          key,
          clientOptions,
        )
      : record.operation === "lock-due"
        ? lockDueLivePoll(
            record.course_id,
            activityId,
            expected,
            csrf,
            key,
            clientOptions,
          )
        : closeLivePoll(
            record.course_id,
            activityId,
            expected,
            csrf,
            key,
            clientOptions,
          );
}

function parseLiveSurveyCommandRecord(
  value: unknown,
  accountId: string,
  storageKey: string,
): LiveSurveyCommandRecord | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const record = value as Partial<LiveSurveyCommandRecord>;
  const create =
    record.operation === "create-live-poll" ||
    record.operation === "create-learning-signal";
  if (
    record.record_version !== 1 ||
    record.account_id !== accountId ||
    typeof record.course_id !== "string" ||
    typeof record.class_session_id !== "string" ||
    (record.activity_kind !== "live_poll" &&
      record.activity_kind !== "learning_signal") ||
    !isLiveSurveyCommandOperation(record.operation) ||
    !record.payload ||
    typeof record.payload !== "object" ||
    Array.isArray(record.payload) ||
    (record.observed_activity_id !== null &&
      typeof record.observed_activity_id !== "string") ||
    (record.observed_closes_at !== null &&
      typeof record.observed_closes_at !== "string") ||
    (create
      ? record.activity_id !== null
      : typeof record.activity_id !== "string")
  )
    return;
  if (
    record.operation === "create-live-poll" &&
    (record.activity_kind !== "live_poll" ||
      Object.keys(record.payload).length !== 1 ||
      typeof record.payload.survey_definition_id !== "string")
  )
    return;
  if (
    record.operation === "create-learning-signal" &&
    (record.activity_kind !== "learning_signal" ||
      Object.keys(record.payload).length !== 0)
  )
    return;
  if (
    create
      ? record.observed_closes_at !== null
      : record.observed_activity_id !== null ||
        typeof record.payload.expected_version !== "number"
  )
    return;
  if (record.operation === "configure") {
    if (
      record.payload.participation_mode !== "identified" &&
      record.payload.participation_mode !== "pseudonymous" &&
      record.payload.participation_mode !== "anonymous"
    )
      return;
    const expectedPayloadSize = record.activity_kind === "live_poll" ? 3 : 2;
    if (Object.keys(record.payload).length !== expectedPayloadSize) return;
    if (
      record.activity_kind === "live_poll" &&
      record.payload.result_visibility !== "display" &&
      record.payload.result_visibility !== "operator"
    )
      return;
  }
  if (
    record.operation === "add-one-minute" &&
    typeof record.observed_closes_at !== "string"
  )
    return;
  if (
    !create &&
    record.operation !== "configure" &&
    !validTimedCommandPayload(record.operation, record.payload)
  )
    return;
  if (
    record.operation !== "add-one-minute" &&
    record.observed_closes_at !== null
  )
    return;
  const parsed = record as LiveSurveyCommandRecord;
  return liveSurveyStorageKey(parsed) === storageKey ? parsed : undefined;
}

function liveSurveyStorageKey(record: LiveSurveyCommandRecord) {
  return (
    `fc-g3.operator.live-survey.v2:${record.account_id}:` +
    `${record.class_session_id}:${record.activity_kind}:` +
    `${record.activity_id ?? "new"}:${record.operation}`
  );
}

function isLiveSurveyCommandOperation(
  value: unknown,
): value is LiveSurveyCommandOperation {
  return (
    value === "add-one-minute" ||
    value === "close" ||
    value === "configure" ||
    value === "create-learning-signal" ||
    value === "create-live-poll" ||
    value === "lock-due" ||
    value === "open"
  );
}

export function livePollCommandEffectSatisfied(
  command: PendingLivePollCommand,
  current: StudentLiveClassroomSurvey | undefined,
  scope: {
    readonly accountId: string;
    readonly classSessionId: string;
    readonly courseId: string;
  },
): boolean {
  if (
    command.action === "ambiguous" ||
    !current ||
    command.accountId !== scope.accountId ||
    command.courseId !== scope.courseId ||
    command.classSessionId !== scope.classSessionId ||
    command.activityKind !== current.activity_kind
  )
    return false;
  const currentId =
    current.activity_kind === "learning_signal"
      ? current.learning_signal_instance_id
      : current.live_poll_instance_id;
  if (
    command.action === "create-live-poll" ||
    command.action === "create-learning-signal"
  )
    return (
      currentId !== command.observedActivityId &&
      (command.action === "create-learning-signal" ||
        current.survey_definition_id === command.payload.survey_definition_id)
    );
  if (currentId !== command.activityId) return false;
  const expectedVersion = command.payload.expected_version;
  if (typeof expectedVersion !== "number" || current.version <= expectedVersion)
    return false;
  if (command.action === "configure")
    return (
      current.participation_mode === command.payload.participation_mode &&
      (current.activity_kind === "learning_signal" ||
        current.result_visibility === command.payload.result_visibility)
    );
  if (command.action === "open") return current.state !== "lobby";
  if (command.action === "lock-due")
    return current.state === "locked" || current.state === "closed";
  if (command.action === "close") return current.state === "closed";
  const observed = Date.parse(command.observedClosesAt ?? "");
  const currentDeadline = Date.parse(current.closes_at ?? "");
  return (
    Number.isFinite(observed) &&
    Number.isFinite(currentDeadline) &&
    (command.payload.delta_seconds === -30
      ? currentDeadline === observed - 30_000 &&
        current.version === expectedVersion + 1
      : currentDeadline >= observed + 30_000)
  );
}

function transition<T>(
  writeLease: SessionWriteLease | undefined,
  action: (
    request: ClassSessionTransitionRequest,
    csrf: string,
    key: string,
  ) => Promise<T>,
  expectedVersion: number,
) {
  return command(writeLease, (csrf, key) =>
    action({ expected_version: expectedVersion }, csrf, key),
  );
}

export function openCheckIn(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  classSessionId: string,
  expectedVersion: number,
) {
  return transition(
    writeLease,
    (request, csrf, key) =>
      openClassSessionCheckIn(
        courseId,
        classSessionId,
        request,
        csrf,
        key,
        clientOptions,
      ),
    expectedVersion,
  );
}

export function closeCheckIn(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  classSessionId: string,
  expectedVersion: number,
) {
  return transition(
    writeLease,
    (request, csrf, key) =>
      closeClassSessionCheckIn(
        courseId,
        classSessionId,
        request,
        csrf,
        key,
        clientOptions,
      ),
    expectedVersion,
  );
}

export function reopenCheckIn(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  classSessionId: string,
  expectedVersion: number,
) {
  return transition(
    writeLease,
    (request, csrf, key) =>
      reopenClassSessionCheckIn(
        courseId,
        classSessionId,
        request,
        csrf,
        key,
        clientOptions,
      ),
    expectedVersion,
  );
}

export function activate(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  classSessionId: string,
  expectedVersion: number,
) {
  return transition(
    writeLease,
    (request, csrf, key) =>
      activateClassSession(
        courseId,
        classSessionId,
        request,
        csrf,
        key,
        clientOptions,
      ),
    expectedVersion,
  );
}

export function revokeEntry(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  classSessionId: string,
  expectedVersion: number,
) {
  return transition(
    writeLease,
    (request, csrf, key) =>
      revokeClassSessionEntry(
        courseId,
        classSessionId,
        request,
        csrf,
        key,
        clientOptions,
      ),
    expectedVersion,
  );
}

export function complete(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  classSessionId: string,
  expectedVersion: number,
) {
  return command(writeLease, (csrf, key) =>
    completeClassSession(
      courseId,
      classSessionId,
      { expected_version: expectedVersion },
      csrf,
      key,
      clientOptions,
    ),
  );
}

export function issueDisplayGrant(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  classSessionId: string,
  request: DisplayGrantRequest,
) {
  return command(writeLease, (csrf, key) =>
    issueClassSessionDisplayGrant(
      courseId,
      classSessionId,
      request,
      csrf,
      key,
      clientOptions,
    ),
  );
}

export function revokeDisplayGrant(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  classSessionId: string,
  displayGrantId: string,
) {
  return command(writeLease, (csrf, key) =>
    revokeClassSessionDisplayGrant(
      courseId,
      classSessionId,
      displayGrantId,
      csrf,
      key,
      clientOptions,
    ),
  );
}

export function deleteSession(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  classSessionId: string,
) {
  return command(writeLease, (csrf, key) =>
    deleteSyntheticClassSession(
      courseId,
      classSessionId,
      csrf,
      key,
      clientOptions,
    ),
  );
}

function validTimedCommandPayload(
  operation: string,
  payload: Readonly<Record<string, unknown>>,
): boolean {
  const field =
    operation === "open"
      ? "duration_seconds"
      : operation === "add-one-minute"
        ? "delta_seconds"
        : undefined;
  if (
    !Object.keys(payload).every(
      (key) => key === "expected_version" || key === field,
    )
  )
    return false;
  if (!field || payload[field] === undefined)
    return Object.keys(payload).length === 1;
  const value = payload[field];
  return field === "duration_seconds"
    ? typeof value === "number" &&
        Number.isSafeInteger(value) &&
        value >= 60 &&
        value <= 10800 &&
        value % 60 === 0
    : value === -30 || value === 30;
}

export function archiveSurveyTemplate(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  surveyDefinitionId: string,
  archived: boolean,
) {
  return surveyCommand(
    writeLease,
    `libraryArchive:template:${surveyDefinitionId}`,
    { archived },
    (csrf, key) =>
      libraryArchiveSetTemplate(
        courseId,
        surveyDefinitionId,
        archived,
        csrf,
        key,
        clientOptions,
      ),
    () =>
      Promise.all([
        listSurveyTemplates(courseId),
        listSurveyTemplates(courseId, true),
      ]),
  );
}
export function loadArchivedClassSessions(courseId: string) {
  return libraryArchiveListClassSessions(courseId, clientOptions);
}
export function archiveClassSession(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  classSessionId: string,
  archived: boolean,
) {
  return surveyCommand(
    writeLease,
    `libraryArchive:classSession:${classSessionId}`,
    { archived },
    (csrf, key) =>
      libraryArchiveSetClassSession(
        courseId,
        classSessionId,
        archived,
        csrf,
        key,
        clientOptions,
      ),
    () =>
      Promise.all([
        loadClassSessions(courseId),
        loadArchivedClassSessions(courseId),
      ]),
  );
}

export async function teacherControlSurvey(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  activityId: string,
  body: import("@classroom-tool/api-client").TeacherControlSurveyRequest,
  classSessionId?: string,
) {
  return surveyCommand(
    writeLease,
    `teacher-control:${activityId}:${body.action}`,
    body,
    (csrf, key) =>
      teacherControlSurveyActivity(
        courseId,
        activityId,
        body,
        csrf,
        key,
        clientOptions,
      ),
    () =>
      classSessionId
        ? getExitPulse(courseId, classSessionId, clientOptions)
        : getExitPulseResults(courseId, activityId, clientOptions),
  );
}
