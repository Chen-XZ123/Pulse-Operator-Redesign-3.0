import createClient from "openapi-fetch";

import type { components, paths } from "./generated/schema.js";

export {
  answerStudentPageHelper,
  parseStudentPageHelperResponse,
  StudentPageHelperError,
  studentPageHelperTimeoutMs,
  type LearningHelperInput,
  type LearningHelperResponse,
  type LearningHelperTurn,
  type HistoryPageHelperInput,
  type HistoryPageHelperResponse,
  type StudentPageHelperInput,
  type StudentPageHelperResponse,
  type StudentPageHelperSource,
  type StudentPageHelperServerError,
  type StudentPageHelperErrorCode,
} from "./page-helper.js";

export type StudentAssistantPolicy =
  components["schemas"]["StudentAssistantPolicy"];
export type OperatorAssistantPolicy =
  components["schemas"]["OperatorAssistantPolicy"];
export type ManualAssistantPolicyRequest =
  components["schemas"]["ManualAssistantPolicyRequest"];

export async function getStudentAssistantPolicy(
  courseId: string,
  options: ApiClientOptions = {},
): Promise<StudentAssistantPolicy> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/student/courses/{courseId}/assistant-policy",
    { params: { path: { courseId } } },
  );
  if (!response.ok || !data)
    throw requestError("getStudentAssistantPolicy", response, error);
  return parseAssistantPolicy(data, false);
}
export async function getOperatorAssistantPolicy(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
): Promise<OperatorAssistantPolicy> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/assistant-policy",
    { params: { path: { courseId, classSessionId } } },
  );
  if (!response.ok || !data)
    throw requestError("getOperatorAssistantPolicy", response, error);
  return parseAssistantPolicy(data, true);
}
export async function setManualAssistantPolicy(
  courseId: string,
  classSessionId: string,
  body: ManualAssistantPolicyRequest,
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
): Promise<OperatorAssistantPolicy> {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/assistant-policy",
    {
      params: {
        path: { courseId, classSessionId },
        header: { "Idempotency-Key": key, "X-CSRF-Token": csrf },
      },
      body,
    },
  );
  if (!response.ok || !data)
    throw requestError("setManualAssistantPolicy", response, error);
  return parseAssistantPolicy(data, true);
}

function parseAssistantPolicy(
  value: unknown,
  operator: false,
): StudentAssistantPolicy;
function parseAssistantPolicy(
  value: unknown,
  operator: true,
): OperatorAssistantPolicy;
function parseAssistantPolicy(
  value: unknown,
  operator: boolean,
): StudentAssistantPolicy | OperatorAssistantPolicy {
  const fail = (): never => {
    throw new TypeError("Assistant policy response is unavailable");
  };
  if (!value || typeof value !== "object" || Array.isArray(value))
    return fail();
  const v = value as Record<string, unknown>;
  const keys = [
    "contract_version",
    "status",
    "policy_version",
    "observed_at",
    "projection_scope",
    "projection_version",
  ];
  if (operator)
    keys.push(
      "class_session_id",
      "class_policy_version",
      "manual_paused",
      "quiz_causes",
      "can_manage",
      "active",
    );
  if (
    Object.keys(v).sort().join(",") !== keys.sort().join(",") ||
    v.contract_version !== 1 ||
    !["allowed", "paused"].includes(String(v.status)) ||
    !Number.isSafeInteger(v.policy_version) ||
    Number(v.policy_version) < 1 ||
    Number(v.policy_version) > 2147483647 ||
    v.projection_version !== v.policy_version ||
    typeof v.observed_at !== "string" ||
    !Number.isFinite(Date.parse(v.observed_at))
  )
    return fail();
  const scope = v.projection_scope as Record<string, unknown> | null;
  if (
    !scope ||
    typeof scope !== "object" ||
    Object.keys(scope).sort().join(",") !==
      "course_reference,projection,session_reference" ||
    typeof scope.course_reference !== "string" ||
    !/^[A-Za-z0-9][A-Za-z0-9._~:-]{0,127}$/u.test(scope.course_reference) ||
    scope.session_reference !== null ||
    scope.projection !== "assistant-policy.v1"
  )
    return fail();
  if (
    operator &&
    (typeof v.class_session_id !== "string" ||
      !Number.isSafeInteger(v.class_policy_version) ||
      Number(v.class_policy_version) < 1 ||
      Number(v.class_policy_version) > 2147483647 ||
      typeof v.manual_paused !== "boolean" ||
      typeof v.can_manage !== "boolean" ||
      typeof v.active !== "boolean" ||
      !Array.isArray(v.quiz_causes) ||
      v.quiz_causes.some((cause: unknown) => {
        if (!cause || typeof cause !== "object" || Array.isArray(cause))
          return true;
        const c = cause as Record<string, unknown>;
        return (
          Object.keys(c).sort().join(",") !== "created_at,quiz_instance_id" ||
          typeof c.quiz_instance_id !== "string" ||
          typeof c.created_at !== "string" ||
          !Number.isFinite(Date.parse(c.created_at))
        );
      }))
  )
    return fail();
  return value as StudentAssistantPolicy | OperatorAssistantPolicy;
}

export interface ApiClientOptions {
  baseUrl?: string;
  fetch?: typeof globalThis.fetch;
  onResponse?: (response: Response) => void;
  signal?: AbortSignal;
}

export type Liveness = components["schemas"]["Liveness"];
export type Readiness = components["schemas"]["Readiness"];
export type ReadinessFailure = components["schemas"]["ReadinessFailure"];
export type Version = components["schemas"]["Version"];
export type ErrorEnvelope = components["schemas"]["ErrorEnvelope"];
export type CsrfBootstrap = components["schemas"]["CsrfBootstrap"];
export type AuthenticationMethod =
  components["schemas"]["AuthenticationMethod"];
export type IaaaCallbackErrorCode =
  components["schemas"]["IaaaCallbackErrorCode"];
export type PasswordSessionResult =
  components["schemas"]["PasswordSessionResult"];
export type SyntheticSessionRequest =
  components["schemas"]["SyntheticSessionRequest"];
export type SessionView = components["schemas"]["SessionView"];
export type AuthErrorEnvelope = components["schemas"]["AuthErrorEnvelope"];
export type OperatorLabel = components["schemas"]["OperatorLabel"];
export type OperatorCourseSummary =
  components["schemas"]["OperatorCourseSummary"];
export type OperatorCourseList = components["schemas"]["OperatorCourseList"];
export type OperatorCourseDetail =
  components["schemas"]["OperatorCourseDetail"];
export type OperatorRosterMember =
  components["schemas"]["OperatorRosterMember"];
export type OperatorCourseRoster =
  components["schemas"]["OperatorCourseRoster"];
export type OperatorErrorEnvelope =
  components["schemas"]["OperatorErrorEnvelope"];
export type StudentCourseSummary =
  components["schemas"]["StudentCourseSummary"];
export type StudentCourseList = components["schemas"]["StudentCourseList"];
export type StudentRosterSelf = components["schemas"]["StudentRosterSelf"];
export type StudentRosterSelfResponse =
  components["schemas"]["StudentRosterSelfResponse"];
export type StudentErrorEnvelope =
  components["schemas"]["StudentErrorEnvelope"];
export type ClassSessionView = components["schemas"]["ClassSessionView"];
export type ClassSessionList = components["schemas"]["ClassSessionList"];
export type CreateClassSessionRequest =
  components["schemas"]["CreateClassSessionRequest"];
export type ClassSessionTransitionRequest =
  components["schemas"]["ClassSessionTransitionRequest"];
export type LaunchPackage = components["schemas"]["LaunchPackage"];
export type JoinExchangeRequest = components["schemas"]["JoinExchangeRequest"];
export type JoinFlowHandle = components["schemas"]["JoinFlowHandle"];
export type CheckInRequest = components["schemas"]["CheckInRequest"];
export type AttendanceConfirmation =
  components["schemas"]["AttendanceConfirmation"];
export type AttendanceSummary = components["schemas"]["AttendanceSummary"];
export type DisplayGrantRequest = components["schemas"]["DisplayGrantRequest"];
export type DisplayGrant = components["schemas"]["DisplayGrant"];
export type DisplaySessionProjection =
  components["schemas"]["DisplaySessionProjection"];
export type StudentClassroomSnapshot =
  components["schemas"]["StudentClassroomSnapshot"];
export type FrozenResultRevision =
  components["schemas"]["FrozenResultRevision"];
export type ClassSessionDeletion =
  components["schemas"]["ClassSessionDeletion"];
export type SurveyDefinitionRequest =
  components["schemas"]["SurveyDefinitionRequest"];
export type SurveyDefinitionUpdateRequest =
  components["schemas"]["SurveyDefinitionUpdateRequest"];
export type SurveyDefinitionCopyRequest =
  components["schemas"]["SurveyDefinitionCopyRequest"];
export type SurveyDefinition = components["schemas"]["SurveyDefinition"];
export type SurveyDefinitionList =
  components["schemas"]["SurveyDefinitionList"];
export type ClassSessionDisplayName =
  components["schemas"]["ClassSessionDisplayName"];
export type SaveClassSessionDisplayNameRequest =
  components["schemas"]["SaveClassSessionDisplayNameRequest"];
export type SurveyIdentityRevealRequest =
  components["schemas"]["SurveyIdentityRevealRequest"];
export type SurveyIdentityReveal =
  components["schemas"]["SurveyIdentityReveal"];
export type CreateExitPulseRequest =
  components["schemas"]["CreateExitPulseRequest"];
export type ExitPulseLobbyRequest =
  components["schemas"]["ExitPulseLobbyRequest"];
export type TimedActivityOpenRequest =
  components["schemas"]["TimedActivityOpenRequest"];
export type TimedActivityAdjustmentRequest =
  components["schemas"]["TimedActivityAdjustmentRequest"];
export type ExitPulseOpenRequest =
  components["schemas"]["ExitPulseOpenRequest"];
export type ExitPulseTransitionRequest =
  components["schemas"]["ExitPulseTransitionRequest"];
export type ExitPulseReviewRequest =
  components["schemas"]["ExitPulseReviewRequest"];
export type ExitPulse = components["schemas"]["ExitPulse"];
export type SurveySubmitRequest = components["schemas"]["SurveySubmitRequest"];
export type SurveyReceipt = components["schemas"]["SurveyReceipt"];
export type SurveyResult = components["schemas"]["SurveyResult"];
export type DisplaySurveyResult = components["schemas"]["DisplaySurveyResult"];
export type CreateLivePollRequest =
  components["schemas"]["CreateLivePollRequest"];
export type LivePollLobbyRequest =
  components["schemas"]["LivePollLobbyRequest"];
export type LearningSignalLobbyRequest =
  components["schemas"]["LearningSignalLobbyRequest"];
export type LivePollTransitionRequest =
  components["schemas"]["LivePollTransitionRequest"];
export type LivePoll = components["schemas"]["LivePoll"];
export type LearningSignal = components["schemas"]["LearningSignal"];
export type StudentLiveClassroomSurvey =
  components["schemas"]["StudentLiveClassroomSurvey"];
export type LivePollReceipt = components["schemas"]["LivePollReceipt"];
export type LearningSignalReceipt =
  components["schemas"]["LearningSignalReceipt"];
export type LivePollResult = components["schemas"]["LivePollResult"];
export type LearningSignalResult =
  components["schemas"]["LearningSignalResult"];
export type DisplayLivePollResult =
  components["schemas"]["DisplayLivePollResult"];
export type ExitPulseFrozenResultRevisionList =
  components["schemas"]["ExitPulseFrozenResultRevisionList"];
export type ExitPulseExportRequest =
  components["schemas"]["ExitPulseExportRequest"];
export type ExitPulseExportAttempt =
  components["schemas"]["ExitPulseExportAttempt"];
export type ExitPulseExportAttemptList =
  components["schemas"]["ExitPulseExportAttemptList"];
export type SpeedNetworkingInstance =
  components["schemas"]["SpeedNetworkingInstance"];
export type SpeedNetworkingTransitionRequest =
  components["schemas"]["SpeedNetworkingTransitionRequest"];
export type IssueSpeedNetworkingCodeRequest =
  components["schemas"]["IssueSpeedNetworkingCodeRequest"];
export type ConfirmSpeedNetworkingCodeRequest =
  components["schemas"]["ConfirmSpeedNetworkingCodeRequest"];
export type OperatorSpeedNetworkingSnapshot =
  components["schemas"]["OperatorSpeedNetworkingSnapshot"];
export type StudentSpeedNetworkingSnapshot =
  components["schemas"]["StudentSpeedNetworkingSnapshot"];
export type DisplaySpeedNetworkingSnapshot =
  components["schemas"]["DisplaySpeedNetworkingSnapshot"];
export type SpeedNetworkingCode = components["schemas"]["SpeedNetworkingCode"];
export type SpeedNetworkingCodeMetadata =
  components["schemas"]["SpeedNetworkingCodeMetadata"];
export type SpeedNetworkingConfirmation =
  components["schemas"]["SpeedNetworkingConfirmation"];
export type TeacherA1Activity = components["schemas"]["TeacherA1Activity"];
export type TeacherA1Seat = components["schemas"]["TeacherA1Seat"];
export type TeacherA1WaveAssignment =
  components["schemas"]["TeacherA1WaveAssignment"];
export type TeacherA1StudentParticipant =
  components["schemas"]["TeacherA1StudentParticipant"];
export type TeacherA1Encounter = components["schemas"]["TeacherA1Encounter"];
export type TeacherA1StudentSnapshot =
  components["schemas"]["TeacherA1StudentSnapshot"];
export type TeacherA1OperatorParticipant =
  components["schemas"]["TeacherA1OperatorParticipant"];
export type TeacherA1SeatConflict =
  components["schemas"]["TeacherA1SeatConflict"];
export type TeacherA1OperatorSnapshot =
  components["schemas"]["TeacherA1OperatorSnapshot"];
export type TeacherA1PartnerSuggestion =
  components["schemas"]["TeacherA1PartnerSuggestion"];
export type TeacherA1PartnerSuggestionList =
  components["schemas"]["TeacherA1PartnerSuggestionList"];
export type TeacherA1PartnerSearchRequest =
  components["schemas"]["TeacherA1PartnerSearchRequest"];
export type TeacherA1O1PartnerResolution =
  components["schemas"]["TeacherA1O1PartnerResolution"];
export type TeacherA1DisplaySnapshot =
  components["schemas"]["TeacherA1DisplaySnapshot"];
export type TeacherA1ScopeRequest =
  components["schemas"]["TeacherA1ScopeRequest"];
export type TeacherA1StartEncounterRequest =
  components["schemas"]["TeacherA1StartEncounterRequest"];
export type TeacherA1TransitionRequest =
  components["schemas"]["TeacherA1TransitionRequest"];
export type TeacherA1EndRequest = components["schemas"]["TeacherA1EndRequest"];
export type TeacherA1Layout = components["schemas"]["TeacherA1Layout"];
export type TeacherA1ConfigurationRequest =
  components["schemas"]["TeacherA1ConfigurationRequest"];
export type TeacherA1SeatRequest =
  components["schemas"]["TeacherA1SeatRequest"];
export type TeacherA1ReassignSeatRequest =
  components["schemas"]["TeacherA1ReassignSeatRequest"];
export type TeacherA1EncounterRequest =
  components["schemas"]["TeacherA1EncounterRequest"];
export type TeacherA1CorrectionRequest =
  components["schemas"]["TeacherA1CorrectionRequest"];
export type TeacherA1FocusEventRequest =
  components["schemas"]["TeacherA1FocusEventRequest"];
export type TeacherA1ProjectionSyncRequest =
  components["schemas"]["TeacherA1ProjectionSyncRequest"];
export type TeacherA1Acknowledgement =
  components["schemas"]["TeacherA1Acknowledgement"];
export type TeacherA1SeatClaimResult =
  components["schemas"]["TeacherA1SeatClaimResult"];
export type TeacherA1EncounterSession =
  components["schemas"]["TeacherA1EncounterSession"];
export type TeacherA1FocusEvent = components["schemas"]["TeacherA1FocusEvent"];
export type TeacherA1ProjectionSync =
  components["schemas"]["TeacherA1ProjectionSync"];
export type CreateContinuousSpeedNetworkingRequest =
  components["schemas"]["CreateContinuousSpeedNetworkingRequest"];
export type ContinuousNetworkingTransitionRequest =
  components["schemas"]["ContinuousNetworkingTransitionRequest"];
export type ContinuousNetworkingEndRequest =
  components["schemas"]["ContinuousNetworkingEndRequest"];
export type ContinuousNetworkingAcknowledgementRequest =
  components["schemas"]["ContinuousNetworkingAcknowledgementRequest"];
export type CreateContinuousNetworkingEncounterRequest =
  components["schemas"]["CreateContinuousNetworkingEncounterRequest"];
export type UpdateContinuousNetworkingEncounterRequest =
  components["schemas"]["UpdateContinuousNetworkingEncounterRequest"];
export type ContinuousNetworkingActivity =
  components["schemas"]["ContinuousNetworkingActivity"];
export type ContinuousNetworkingOperatorSnapshot =
  components["schemas"]["ContinuousNetworkingOperatorSnapshot"];
export type ContinuousNetworkingStudentSnapshot =
  components["schemas"]["ContinuousNetworkingStudentSnapshot"];
export type ContinuousNetworkingDisplaySnapshot =
  components["schemas"]["ContinuousNetworkingDisplaySnapshot"];
export type ContinuousNetworkingAcknowledgement =
  components["schemas"]["ContinuousNetworkingAcknowledgement"];
export type ContinuousNetworkingEncounter =
  components["schemas"]["ContinuousNetworkingEncounter"];
export type CreateProfileGraphNetworkingRequest =
  components["schemas"]["CreateProfileGraphNetworkingRequest"];
export type ProfileGraphTransitionRequest =
  components["schemas"]["ProfileGraphTransitionRequest"];
export type ProfileGraphEndRequest =
  components["schemas"]["ProfileGraphEndRequest"];
export type ProfileGraphProfileRequest =
  components["schemas"]["ProfileGraphProfileRequest"];
export type ProfileGraphPokeRequest =
  components["schemas"]["ProfileGraphPokeRequest"];
export type ProfileGraphInvitationRequest =
  components["schemas"]["ProfileGraphInvitationRequest"];
export type ProfileGraphInvitationDecisionRequest =
  components["schemas"]["ProfileGraphInvitationDecisionRequest"];
export type ProfileGraphActivity =
  components["schemas"]["ProfileGraphActivity"];
export type ProfileGraphProfile = components["schemas"]["ProfileGraphProfile"];
export type ProfileGraphPoke = components["schemas"]["ProfileGraphPoke"];
export type ProfileGraphInvitation =
  components["schemas"]["ProfileGraphInvitation"];
export type ProfileGraphOperatorSnapshot =
  components["schemas"]["ProfileGraphOperatorSnapshot"];
export type ProfileGraphStudentSnapshot =
  components["schemas"]["ProfileGraphStudentSnapshot"];
export type ProfileGraphDisplaySnapshot =
  components["schemas"]["ProfileGraphDisplaySnapshot"];
export type TeacherA1RetirementRequest =
  components["schemas"]["TeacherA1RetirementRequest"];
export type TeacherA1Retirement = components["schemas"]["TeacherA1Retirement"];
export type HandRaiseTransitionRequest =
  components["schemas"]["HandRaiseTransitionRequest"];
export type StudentHandRaiseItem =
  components["schemas"]["StudentHandRaiseItem"];
export type OperatorHandRaiseItem =
  components["schemas"]["OperatorHandRaiseItem"];
export type StudentHandRaiseSnapshot =
  components["schemas"]["StudentHandRaiseSnapshot"];
export type OperatorHandRaiseQueue =
  components["schemas"]["OperatorHandRaiseQueue"];

const defaultBaseUrl = "/api";

function createApiClient(options: ApiClientOptions) {
  const transport = options.fetch ?? globalThis.fetch;
  const signal = options.signal;
  const observedTransport =
    signal || options.onResponse
      ? async (input: RequestInfo | URL, init?: RequestInit) => {
          const response = await transport(
            input,
            signal ? { ...init, signal } : init,
          );
          options.onResponse?.(response);
          return response;
        }
      : options.fetch;
  return createClient<paths>({
    baseUrl: options.baseUrl ?? defaultBaseUrl,
    ...(observedTransport ? { fetch: observedTransport } : {}),
  });
}

export class ApiClientError extends Error {
  public constructor(
    public readonly operationId: string,
    public readonly status: number,
    public readonly code: string | undefined,
    public readonly importDetail?: components["schemas"]["TeachingConsoleResourceFailure"]["detail"],
    public readonly overCapacityGroups?: readonly components["schemas"]["ProjectTeamOverCapacityGroup"][],
  ) {
    super(
      `${operationId} failed with HTTP ${status}${code === undefined ? "" : `: ${code}`}`,
    );
    this.name = "ApiClientError";
  }
}

function requestError(
  operationId: string,
  response: Response,
  body: unknown,
  sharedCapacitySave = false,
) {
  const code =
    body && typeof body === "object" && "code" in body
      ? String(body.code)
      : undefined;

  let detail: components["schemas"]["TeachingConsoleResourceFailure"]["detail"];
  if (
    [
      "importTeachingConsoleResources",
      "createCourseDeck",
      "publishCourseDeck",
    ].includes(operationId) &&
    (code === "deck_package_invalid_notes" ||
      code === "deck_package_invalid_summaries") &&
    body &&
    typeof body === "object" &&
    "detail" in body
  ) {
    const value = body.detail;
    if (
      value &&
      typeof value === "object" &&
      "file" in value &&
      typeof value.file === "string" &&
      value.file.length > 0 &&
      value.file.length <= 512 &&
      "issue" in value &&
      typeof value.issue === "string" &&
      [
        "missing_file",
        "invalid_document",
        "invalid_slide_id",
        "duplicate_note",
        "duplicate_summary",
        "unknown_slide",
        "missing_note",
        "too_long",
        "unsupported_template",
      ].includes(value.issue)
    ) {
      detail = {
        file: value.file,
        issue: value.issue as NonNullable<typeof detail>["issue"],
        ...("note_id" in value &&
        typeof value.note_id === "string" &&
        /^note-[1-9]\d{0,2}$/u.test(value.note_id)
          ? { note_id: value.note_id }
          : {}),
        ...("slide_id" in value &&
        typeof value.slide_id === "string" &&
        /^slide-[1-9]\d{0,2}$/u.test(value.slide_id)
          ? { slide_id: value.slide_id }
          : {}),
      };
    }
  }
  let overCapacityGroups:
    | readonly components["schemas"]["ProjectTeamOverCapacityGroup"][]
    | undefined;
  if (
    operationId === "changeProjectTeam" &&
    sharedCapacitySave &&
    response.status === 409 &&
    code === "project_group_capacity_below_members" &&
    body &&
    typeof body === "object" &&
    "over_capacity_groups" in body &&
    Array.isArray(body.over_capacity_groups)
  ) {
    const groups = body.over_capacity_groups;
    if (
      groups.every(
        (group: unknown) =>
          group !== null &&
          typeof group === "object" &&
          !Array.isArray(group) &&
          "group_id" in group &&
          typeof group.group_id === "string" &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(
            group.group_id,
          ) &&
          "name" in group &&
          typeof group.name === "string" &&
          group.name.trim().length > 0 &&
          group.name.length <= 128 &&
          "member_count" in group &&
          typeof group.member_count === "number" &&
          Number.isInteger(group.member_count) &&
          group.member_count >= 0 &&
          group.member_count <= 2_147_483_647,
      )
    ) {
      overCapacityGroups = groups.map((group) => ({
        group_id: group.group_id,
        name: group.name,
        member_count: group.member_count,
      }));
    }
  }
  return new ApiClientError(
    operationId,
    response.status,
    code,
    detail,
    overCapacityGroups,
  );
}

export async function listExitPulseFrozenResultRevisions(
  courseId: string,
  options: ApiClientOptions = {},
): Promise<ExitPulseFrozenResultRevisionList> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/frozen-result-revisions",
    { params: { path: { courseId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("listExitPulseFrozenResultRevisions", response, error);
  return data;
}
export async function listExitPulseExportAttempts(
  courseId: string,
  options: ApiClientOptions = {},
): Promise<ExitPulseExportAttemptList> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/survey-export-attempts",
    { params: { path: { courseId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("listExitPulseExportAttempts", response, error);
  return data;
}
export async function getExitPulseExportAttempt(
  courseId: string,
  exportAttemptId: string,
  options: ApiClientOptions = {},
): Promise<ExitPulseExportAttempt> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/survey-export-attempts/{exportAttemptId}",
    { params: { path: { courseId, exportAttemptId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("getExitPulseExportAttempt", response, error);
  return data;
}
export async function createExitPulseExportAttempt(
  courseId: string,
  request: ExitPulseExportRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
): Promise<ExitPulseExportAttempt> {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/survey-export-attempts",
    {
      body: request,
      params: {
        path: { courseId },
        header: { "Idempotency-Key": idempotencyKey },
      },
      headers: { "X-CSRF-Token": csrfToken },
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("createExitPulseExportAttempt", response, error);
  return data;
}
export async function createSurveyExportDownloadAuthorization(
  courseId: string,
  exportArtifactId: string,
  csrfToken: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/survey-export-artifacts/{exportArtifactId}/download-authorizations",
    {
      params: { path: { courseId, exportArtifactId } },
      headers: { "X-CSRF-Token": csrfToken },
    },
  );
  if (!response.ok || data === undefined)
    throw requestError(
      "createSurveyExportDownloadAuthorization",
      response,
      error,
    );
  return data;
}
export async function downloadSurveyExportArtifact(
  courseId: string,
  exportArtifactId: string,
  downloadGrant: string,
  options: ApiClientOptions = {},
): Promise<Response> {
  const response = await (options.fetch ?? globalThis.fetch)(
    `${options.baseUrl ?? defaultBaseUrl}/v1/operator/courses/${encodeURIComponent(courseId)}/survey-export-artifacts/${encodeURIComponent(exportArtifactId)}/download`,
    {
      credentials: "include",
      headers: { "X-Survey-Export-Download-Grant": downloadGrant },
      ...(options.signal ? { signal: options.signal } : {}),
    },
  );
  if (!response.ok)
    throw new ApiClientError(
      "downloadSurveyExportArtifact",
      response.status,
      undefined,
    );
  return response;
}

export async function getLiveness(
  options: ApiClientOptions = {},
): Promise<Liveness> {
  const { data, error, response } =
    await createApiClient(options).GET("/health/live");

  if (!response.ok || data === undefined) {
    throw requestError("getLiveness", response, error);
  }

  return data;
}

export async function getReadiness(
  options: ApiClientOptions = {},
): Promise<Readiness> {
  const { data, error, response } =
    await createApiClient(options).GET("/health/ready");

  if (!response.ok || data === undefined) {
    throw requestError("getReadiness", response, error);
  }

  return data;
}

export async function getVersion(
  options: ApiClientOptions = {},
): Promise<Version> {
  const { data, error, response } =
    await createApiClient(options).GET("/v1/meta/version");

  if (!response.ok || data === undefined) {
    throw requestError("getVersion", response, error);
  }

  return data;
}

export async function getAuthCsrf(
  options: ApiClientOptions = {},
): Promise<CsrfBootstrap> {
  const { data, error, response } =
    await createApiClient(options).GET("/v1/auth/csrf");
  if (!response.ok || data === undefined) {
    throw requestError("getAuthCsrf", response, error);
  }
  return data;
}

export async function createSyntheticSession(
  request: SyntheticSessionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
): Promise<SessionView> {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/auth/synthetic/session",
    {
      body: request,
      params: { header: { "Idempotency-Key": idempotencyKey } },
      headers: {
        "X-CSRF-Token": csrfToken,
      },
    },
  );
  if (!response.ok || data === undefined) {
    throw requestError("createSyntheticSession", response, error);
  }
  return data;
}

export async function getAuthenticationMethod(
  options: ApiClientOptions = {},
): Promise<AuthenticationMethod> {
  const { data, error, response } =
    await createApiClient(options).GET("/v1/auth/method");
  if (!response.ok || data === undefined)
    throw requestError("getAuthenticationMethod", response, error);
  return data;
}

/** This endpoint returns a browser POST form, so use navigation rather than fetch. */
export function iaaaAuthenticationStartUrl(
  returnTo: string,
  options: Pick<ApiClientOptions, "baseUrl"> = {},
): string {
  const origin = "https://platform.invalid";
  const url = new URL(returnTo, origin);
  const decoded = decodeURIComponent(returnTo);
  if (
    !returnTo.startsWith("/") ||
    returnTo.startsWith("//") ||
    decoded.startsWith("//") ||
    /[\\\s\u0000-\u001f\u007f]/u.test(returnTo) ||
    /[\\\u0000-\u001f\u007f]/u.test(decoded) ||
    returnTo.length > 2048 ||
    url.origin !== origin ||
    url.hash ||
    url.pathname.startsWith("/auth/") ||
    url.pathname.startsWith("/v1/") ||
    ["token", "state", "auth_error"].some((name) => url.searchParams.has(name))
  )
    throw new Error("Invalid IAAA return path");
  const query = new URLSearchParams({ return_to: returnTo });
  return `${(options.baseUrl ?? defaultBaseUrl).replace(/\/$/u, "")}/v1/auth/iaaa/start?${query}`;
}

export async function getPasswordAuthCsrf(
  options: ApiClientOptions = {},
): Promise<CsrfBootstrap> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/auth/password/csrf",
  );
  if (!response.ok || data === undefined)
    throw requestError("getPasswordAuthCsrf", response, error);
  return data;
}

export async function createPasswordSession(
  request: components["schemas"]["PasswordSessionRequest"],
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
): Promise<PasswordSessionResult> {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/auth/password/session",
    {
      body: request,
      params: { header: { "Idempotency-Key": idempotencyKey } },
      headers: { "X-CSRF-Token": csrfToken },
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("createPasswordSession", response, error);
  return data;
}

export async function getPasswordChangeStatus(
  options: ApiClientOptions = {},
): Promise<boolean> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/auth/password/change",
  );
  if (!response.ok || data === undefined)
    throw requestError("getPasswordChangeStatus", response, error);
  return data.password_change_required;
}

export async function getPasswordChangeWriteContext(
  options: ApiClientOptions = {},
): Promise<{ csrf_token: string }> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/auth/password/change/write-context",
  );
  if (!response.ok || data === undefined)
    throw requestError("getPasswordChangeWriteContext", response, error);
  return data;
}

export async function completeInitialPasswordChange(
  newPassword: string,
  csrfToken: string,
  options: ApiClientOptions = {},
): Promise<void> {
  const { error, response } = await createApiClient(options).POST(
    "/v1/auth/password/change",
    {
      body: { new_password: newPassword },
      headers: { "X-CSRF-Token": csrfToken },
    },
  );
  if (!response.ok)
    throw requestError("completeInitialPasswordChange", response, error);
}

export async function changeAccountPassword(
  currentPassword: string,
  newPassword: string,
  csrfToken: string,
  options: ApiClientOptions = {},
): Promise<void> {
  const { error, response } = await createApiClient(options).POST(
    "/v1/auth/password",
    {
      body: { current_password: currentPassword, new_password: newPassword },
      headers: { "X-CSRF-Token": csrfToken },
    },
  );
  if (!response.ok)
    throw requestError("changeAccountPassword", response, error);
}

export async function getSession(
  options: ApiClientOptions = {},
): Promise<SessionView> {
  const { data, error, response } =
    await createApiClient(options).GET("/v1/session");
  if (!response.ok || data === undefined) {
    throw requestError("getSession", response, error);
  }
  return data;
}

export async function getSessionWriteContext(
  options: ApiClientOptions = {},
): Promise<{ session: SessionView; csrf_token: string }> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/session/write-context",
  );
  if (!response.ok || data === undefined)
    throw requestError("getSessionWriteContext", response, error);
  return data;
}

export async function deleteSession(
  csrfToken: string,
  options: ApiClientOptions = {},
): Promise<void> {
  const { error, response } = await createApiClient(options).DELETE(
    "/v1/session",
    { headers: { "X-CSRF-Token": csrfToken } },
  );
  if (!response.ok) {
    throw requestError("deleteSession", response, error);
  }
}

export async function listOperatorCourses(
  options: ApiClientOptions = {},
): Promise<OperatorCourseList> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses",
  );
  if (!response.ok || data === undefined) {
    throw requestError("listOperatorCourses", response, error);
  }
  return data;
}

export async function getOperatorCourse(
  courseId: string,
  options: ApiClientOptions = {},
): Promise<OperatorCourseDetail> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}",
    { params: { path: { courseId } } },
  );
  if (!response.ok || data === undefined) {
    throw requestError("getOperatorCourse", response, error);
  }
  return data;
}

export async function listCourseRoster(
  courseId: string,
  options: ApiClientOptions = {},
): Promise<OperatorCourseRoster> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/roster",
    { params: { path: { courseId } } },
  );
  if (!response.ok || data === undefined) {
    throw requestError("listCourseRoster", response, error);
  }
  return data;
}

export async function listStudentCourses(
  options: ApiClientOptions = {},
): Promise<StudentCourseList> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/student/courses",
  );
  if (!response.ok || data === undefined) {
    throw requestError("listStudentCourses", response, error);
  }
  return data;
}

export async function getStudentRosterSelf(
  courseId: string,
  options: ApiClientOptions = {},
): Promise<StudentRosterSelfResponse> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/student/courses/{courseId}/me",
    { params: { path: { courseId } } },
  );
  if (!response.ok || data === undefined) {
    throw requestError("getStudentRosterSelf", response, error);
  }
  return data;
}

export async function listClassSessions(
  courseId: string,
  options: ApiClientOptions = {},
): Promise<ClassSessionList> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/class-sessions",
    { params: { path: { courseId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("listClassSessions", response, error);
  return data;
}

export async function getClassSession(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
): Promise<ClassSessionView> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}",
    { params: { path: { courseId, classSessionId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("getClassSession", response, error);
  return data;
}

export async function createClassSession(
  courseId: string,
  request: CreateClassSessionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
): Promise<ClassSessionView> {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/class-sessions",
    {
      body: request,
      params: {
        path: { courseId },
        header: { "Idempotency-Key": idempotencyKey },
      },
      headers: { "X-CSRF-Token": csrfToken },
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("createClassSession", response, error);
  return data;
}

type TransitionOperation =
  | "activate"
  | "open-check-in"
  | "revoke-entry"
  | "close-check-in"
  | "reopen-check-in";

async function transitionClassSession(
  operation: TransitionOperation,
  courseId: string,
  classSessionId: string,
  request: ClassSessionTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions,
): Promise<ClassSessionView> {
  const client = createApiClient(options);
  const common = {
    body: request,
    params: {
      path: { courseId, classSessionId },
      header: { "Idempotency-Key": idempotencyKey },
    },
    headers: { "X-CSRF-Token": csrfToken },
  } as const;
  const result =
    operation === "close-check-in"
      ? await client.POST(
          "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/close-check-in",
          common,
        )
      : operation === "reopen-check-in"
        ? await client.POST(
            "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/reopen-check-in",
            common,
          )
        : operation === "open-check-in"
          ? await client.POST(
              "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/open-check-in",
              common,
            )
          : operation === "activate"
            ? await client.POST(
                "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/activate",
                common,
              )
            : await client.POST(
                "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/revoke-entry",
                common,
              );
  if (!result.response.ok || result.data === undefined)
    throw requestError(operation, result.response, result.error);
  return result.data;
}

export function openClassSessionCheckIn(
  courseId: string,
  classSessionId: string,
  request: ClassSessionTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionClassSession(
    "open-check-in",
    courseId,
    classSessionId,
    request,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function closeClassSessionCheckIn(
  courseId: string,
  classSessionId: string,
  request: ClassSessionTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionClassSession(
    "close-check-in",
    courseId,
    classSessionId,
    request,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function reopenClassSessionCheckIn(
  courseId: string,
  classSessionId: string,
  request: ClassSessionTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionClassSession(
    "reopen-check-in",
    courseId,
    classSessionId,
    request,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function activateClassSession(
  courseId: string,
  classSessionId: string,
  request: ClassSessionTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionClassSession(
    "activate",
    courseId,
    classSessionId,
    request,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function revokeClassSessionEntry(
  courseId: string,
  classSessionId: string,
  request: ClassSessionTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionClassSession(
    "revoke-entry",
    courseId,
    classSessionId,
    request,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export async function getClassSessionLaunchPackage(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
): Promise<LaunchPackage> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/launch",
    { params: { path: { courseId, classSessionId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("getClassSessionLaunchPackage", response, error);
  return data;
}

export async function getClassSessionAttendance(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
): Promise<AttendanceSummary> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/attendance",
    { params: { path: { courseId, classSessionId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("getClassSessionAttendance", response, error);
  return data;
}

export async function issueClassSessionDisplayGrant(
  courseId: string,
  classSessionId: string,
  request: DisplayGrantRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
): Promise<DisplayGrant> {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/display-grants",
    {
      body: request,
      params: {
        path: { courseId, classSessionId },
        header: { "Idempotency-Key": idempotencyKey },
      },
      headers: { "X-CSRF-Token": csrfToken },
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("issueClassSessionDisplayGrant", response, error);
  return data;
}

export async function revokeClassSessionDisplayGrant(
  courseId: string,
  classSessionId: string,
  displayGrantId: string,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
): Promise<void> {
  const { error, response } = await createApiClient(options).DELETE(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/display-grants/{displayGrantId}",
    {
      params: {
        path: { courseId, classSessionId, displayGrantId },
        header: { "Idempotency-Key": idempotencyKey },
      },
      headers: { "X-CSRF-Token": csrfToken },
    },
  );
  if (!response.ok)
    throw requestError("revokeClassSessionDisplayGrant", response, error);
}

export async function completeClassSession(
  courseId: string,
  classSessionId: string,
  request: ClassSessionTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
): Promise<FrozenResultRevision> {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/complete",
    {
      body: request,
      params: {
        path: { courseId, classSessionId },
        header: { "Idempotency-Key": idempotencyKey },
      },
      headers: { "X-CSRF-Token": csrfToken },
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("completeClassSession", response, error);
  return data;
}

export async function deleteSyntheticClassSession(
  courseId: string,
  classSessionId: string,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
): Promise<ClassSessionDeletion> {
  const { data, error, response } = await createApiClient(options).DELETE(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}",
    {
      params: {
        path: { courseId, classSessionId },
        header: { "Idempotency-Key": idempotencyKey },
      },
      headers: { "X-CSRF-Token": csrfToken },
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("deleteSyntheticClassSession", response, error);
  return data;
}

export async function exchangeRotatingJoinToken(
  request: JoinExchangeRequest,
  options: ApiClientOptions = {},
): Promise<JoinFlowHandle> {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/join/exchange",
    { body: request },
  );
  if (!response.ok || data === undefined)
    throw requestError("exchangeRotatingJoinToken", response, error);
  return data;
}

export async function checkInClassSession(
  classSessionId: string,
  request: CheckInRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
): Promise<AttendanceConfirmation> {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/student/class-sessions/{classSessionId}/check-in",
    {
      body: request,
      params: {
        path: { classSessionId },
        header: { "Idempotency-Key": idempotencyKey },
      },
      headers: { "X-CSRF-Token": csrfToken },
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("checkInClassSession", response, error);
  return data;
}

export async function getOwnSessionParticipant(
  classSessionId: string,
  options: ApiClientOptions = {},
): Promise<AttendanceConfirmation> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/student/class-sessions/{classSessionId}/me",
    { params: { path: { classSessionId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("getOwnSessionParticipant", response, error);
  return data;
}

export type ReturnableClassSessionList =
  components["schemas"]["ReturnableClassSessionList"];

export async function listReturnableClassSessions(
  options: ApiClientOptions = {},
): Promise<ReturnableClassSessionList> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/student/class-sessions/returnable",
  );
  if (!response.ok || data === undefined)
    throw requestError("listReturnableClassSessions", response, error);
  return data;
}

export async function getStudentClassroomSnapshot(
  classSessionId: string,
  options: ApiClientOptions = {},
): Promise<StudentClassroomSnapshot> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/student/class-sessions/{classSessionId}/classroom-snapshot",
    { params: { path: { classSessionId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("getStudentClassroomSnapshot", response, error);
  return data;
}

export async function getDisplaySessionProjection(
  classSessionId: string,
  displayGrant: string,
  options: ApiClientOptions = {},
): Promise<DisplaySessionProjection> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/display/class-sessions/{classSessionId}",
    {
      params: { path: { classSessionId } },
      headers: { Authorization: `Bearer ${displayGrant}` },
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("getDisplaySessionProjection", response, error);
  return data;
}

async function dataRequest<T>(
  operationId: string,
  request: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  const { data, error, response } = await request;
  if (!response.ok || data === undefined)
    throw requestError(operationId, response, error);
  return data;
}
export function listSurveyDefinitions(
  courseId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "listSurveyDefinitions",
    createApiClient(options).GET("/v1/operator/courses/{courseId}/surveys", {
      params: { path: { courseId } },
    }),
  );
}
export function createSurveyDefinition(
  courseId: string,
  body: SurveyDefinitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "createSurveyDefinition",
    createApiClient(options).POST("/v1/operator/courses/{courseId}/surveys", {
      body,
      params: {
        path: { courseId },
        header: { "Idempotency-Key": idempotencyKey },
      },
      headers: { "X-CSRF-Token": csrfToken },
    }),
  );
}
export function updateSurveyDefinition(
  courseId: string,
  surveyDefinitionId: string,
  body: SurveyDefinitionUpdateRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "updateSurveyDefinition",
    createApiClient(options).PUT(
      "/v1/operator/courses/{courseId}/surveys/{surveyDefinitionId}",
      {
        body,
        params: {
          path: { courseId, surveyDefinitionId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}
export function deleteSurveyDefinition(
  courseId: string,
  surveyDefinitionId: string,
  body: components["schemas"]["LibraryArchiveDeleteTemplateRequest"],
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "deleteSurveyDefinition",
    createApiClient(options).DELETE(
      "/v1/operator/courses/{courseId}/surveys/{surveyDefinitionId}",
      {
        body,
        params: {
          path: { courseId, surveyDefinitionId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}
export function getSurveyDefinition(
  courseId: string,
  surveyDefinitionId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getSurveyDefinition",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/surveys/{surveyDefinitionId}",
      { params: { path: { courseId, surveyDefinitionId } } },
    ),
  );
}
export function copySurveyDefinition(
  courseId: string,
  surveyDefinitionId: string,
  body: SurveyDefinitionCopyRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "copySurveyDefinition",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/surveys/{surveyDefinitionId}/copy",
      {
        body,
        params: {
          path: { courseId, surveyDefinitionId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}
export function getClassSessionDisplayName(
  classSessionId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getClassSessionDisplayName",
    createApiClient(options).GET(
      "/v1/student/class-sessions/{classSessionId}/display-name",
      { params: { path: { classSessionId } } },
    ),
  );
}
export function saveClassSessionDisplayName(
  classSessionId: string,
  body: SaveClassSessionDisplayNameRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "saveClassSessionDisplayName",
    createApiClient(options).PUT(
      "/v1/student/class-sessions/{classSessionId}/display-name",
      {
        body,
        params: {
          path: { classSessionId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}
export function revealSurveyResultIdentities(
  courseId: string,
  body: SurveyIdentityRevealRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "revealSurveyResultIdentities",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/survey-identity-reveals",
      {
        body,
        params: {
          path: { courseId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}
export function createLivePoll(
  courseId: string,
  classSessionId: string,
  body: CreateLivePollRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "createLivePoll",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/live-polls",
      {
        body,
        params: {
          path: { courseId, classSessionId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}
export function getCurrentLivePoll(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
): Promise<StudentLiveClassroomSurvey> {
  return dataRequest(
    "getCurrentLivePoll",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/live-polls",
      { params: { path: { courseId, classSessionId } } },
    ),
  );
}
export function configureLivePollLobby(
  courseId: string,
  livePollInstanceId: string,
  body: LivePollLobbyRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "configureLivePollLobby",
    createApiClient(options).PUT(
      "/v1/operator/courses/{courseId}/live-polls/{livePollInstanceId}/lobby",
      {
        body,
        params: {
          path: { courseId, livePollInstanceId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}
type LivePollTransition = "open" | "lock-due" | "close";
async function transitionLivePoll(
  operation: LivePollTransition,
  courseId: string,
  livePollInstanceId: string,
  body: LivePollTransitionRequest | TimedActivityOpenRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions,
): Promise<LivePoll> {
  const client = createApiClient(options);
  const request = {
    body,
    params: {
      path: { courseId, livePollInstanceId },
      header: { "Idempotency-Key": idempotencyKey },
    },
    headers: { "X-CSRF-Token": csrfToken },
  } as const;
  const result =
    operation === "open"
      ? await client.POST(
          "/v1/operator/courses/{courseId}/live-polls/{livePollInstanceId}/open",
          request,
        )
      : operation === "lock-due"
        ? await client.POST(
            "/v1/operator/courses/{courseId}/live-polls/{livePollInstanceId}/lock-due",
            request,
          )
        : await client.POST(
            "/v1/operator/courses/{courseId}/live-polls/{livePollInstanceId}/close",
            request,
          );
  if (!result.response.ok || result.data === undefined)
    throw requestError(`${operation}LivePoll`, result.response, result.error);
  return result.data;
}
export function openLivePoll(
  courseId: string,
  livePollInstanceId: string,
  body: TimedActivityOpenRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionLivePoll(
    "open",
    courseId,
    livePollInstanceId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}
export function addOneMinuteToLivePoll(
  courseId: string,
  livePollInstanceId: string,
  body: TimedActivityAdjustmentRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "addOneMinuteToLivePoll",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/live-polls/{livePollInstanceId}/add-one-minute",
      {
        body,
        params: {
          path: { courseId, livePollInstanceId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}
export function lockDueLivePoll(
  courseId: string,
  livePollInstanceId: string,
  body: LivePollTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionLivePoll(
    "lock-due",
    courseId,
    livePollInstanceId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}
export function closeLivePoll(
  courseId: string,
  livePollInstanceId: string,
  body: LivePollTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionLivePoll(
    "close",
    courseId,
    livePollInstanceId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}
export function closeLearningSignal(
  courseId: string,
  learningSignalInstanceId: string,
  body: LivePollTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "closeLearningSignal",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/learning-signals/{learningSignalInstanceId}/close",
      {
        body,
        params: {
          path: { courseId, learningSignalInstanceId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function getLivePollResults(
  courseId: string,
  livePollInstanceId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getLivePollResults",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/live-polls/{livePollInstanceId}/results",
      { params: { path: { courseId, livePollInstanceId } } },
    ),
  );
}
export function getLearningSignalResults(
  courseId: string,
  learningSignalInstanceId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getLearningSignalResults",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/learning-signals/{learningSignalInstanceId}/results",
      { params: { path: { courseId, learningSignalInstanceId } } },
    ),
  );
}
export function getStudentClassSessionLivePoll(
  classSessionId: string,
  options: ApiClientOptions = {},
): Promise<StudentLiveClassroomSurvey> {
  return dataRequest(
    "getStudentClassSessionLivePoll",
    createApiClient(options).GET(
      "/v1/student/class-sessions/{classSessionId}/live-poll",
      { params: { path: { classSessionId } } },
    ),
  );
}
export function submitLivePoll(
  livePollInstanceId: string,
  body: SurveySubmitRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "submitLivePoll",
    createApiClient(options).POST(
      "/v1/student/live-polls/{livePollInstanceId}/submit",
      {
        body,
        params: {
          path: { livePollInstanceId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}
export function getLivePollReceipt(
  livePollInstanceId: string,
  attemptId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getLivePollReceipt",
    createApiClient(options).GET(
      "/v1/student/live-polls/{livePollInstanceId}/attempts/{attemptId}/receipt",
      { params: { path: { livePollInstanceId, attemptId } } },
    ),
  );
}
export function getLearningSignalReceipt(
  learningSignalInstanceId: string,
  attemptId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getLearningSignalReceipt",
    createApiClient(options).GET(
      "/v1/student/learning-signals/{learningSignalInstanceId}/attempts/{attemptId}/receipt",
      { params: { path: { learningSignalInstanceId, attemptId } } },
    ),
  );
}
export function getDisplayLivePoll(
  classSessionId: string,
  grant: string,
  options: ApiClientOptions = {},
): Promise<DisplayLivePollResult> {
  return dataRequest(
    "getDisplayLivePoll",
    createApiClient(options).GET(
      "/v1/display/class-sessions/{classSessionId}/live-poll",
      {
        params: { path: { classSessionId } },
        headers: { Authorization: `Bearer ${grant}` },
      },
    ),
  );
}
export function createExitPulse(
  courseId: string,
  classSessionId: string,
  body: CreateExitPulseRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "createExitPulse",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/exit-pulse",
      {
        body,
        params: {
          path: { courseId, classSessionId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}
export function getExitPulse(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getExitPulse",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/exit-pulse",
      { params: { path: { courseId, classSessionId } } },
    ),
  );
}
export function configureExitPulseLobby(
  courseId: string,
  exitPulseInstanceId: string,
  body: ExitPulseLobbyRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "configureExitPulseLobby",
    createApiClient(options).PUT(
      "/v1/operator/courses/{courseId}/exit-pulses/{exitPulseInstanceId}/lobby",
      {
        body,
        params: {
          path: { courseId, exitPulseInstanceId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}
export function openExitPulse(
  courseId: string,
  exitPulseInstanceId: string,
  body: ExitPulseOpenRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "openExitPulse",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/exit-pulses/{exitPulseInstanceId}/open",
      {
        body,
        params: {
          path: { courseId, exitPulseInstanceId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}
type ExitPulseTransitionOperation = "add-one-minute" | "lock-due" | "close";
async function transitionExitPulse(
  operation: ExitPulseTransitionOperation,
  courseId: string,
  exitPulseInstanceId: string,
  body: ExitPulseTransitionRequest | TimedActivityAdjustmentRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions,
): Promise<ExitPulse> {
  const client = createApiClient(options);
  const request = {
    body,
    params: {
      path: { courseId, exitPulseInstanceId },
      header: { "Idempotency-Key": idempotencyKey },
    },
    headers: { "X-CSRF-Token": csrfToken },
  } as const;
  const result =
    operation === "add-one-minute"
      ? await client.POST(
          "/v1/operator/courses/{courseId}/exit-pulses/{exitPulseInstanceId}/add-one-minute",
          request,
        )
      : operation === "lock-due"
        ? await client.POST(
            "/v1/operator/courses/{courseId}/exit-pulses/{exitPulseInstanceId}/lock-due",
            request,
          )
        : await client.POST(
            "/v1/operator/courses/{courseId}/exit-pulses/{exitPulseInstanceId}/close",
            request,
          );
  if (!result.response.ok || result.data === undefined)
    throw requestError(
      operation === "add-one-minute"
        ? "addOneMinuteToExitPulse"
        : operation === "lock-due"
          ? "lockDueExitPulse"
          : "closeExitPulse",
      result.response,
      result.error,
    );
  return result.data;
}
export function addOneMinuteToExitPulse(
  courseId: string,
  exitPulseInstanceId: string,
  body: TimedActivityAdjustmentRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionExitPulse(
    "add-one-minute",
    courseId,
    exitPulseInstanceId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}
export function lockDueExitPulse(
  courseId: string,
  exitPulseInstanceId: string,
  body: ExitPulseTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionExitPulse(
    "lock-due",
    courseId,
    exitPulseInstanceId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}
export function closeExitPulse(
  courseId: string,
  exitPulseInstanceId: string,
  body: ExitPulseTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionExitPulse(
    "close",
    courseId,
    exitPulseInstanceId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}
export function reviewExitPulse(
  courseId: string,
  exitPulseInstanceId: string,
  body: ExitPulseReviewRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "reviewExitPulse",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/exit-pulses/{exitPulseInstanceId}/review",
      {
        body,
        params: {
          path: { courseId, exitPulseInstanceId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}
export function publishExitPulseResults(
  courseId: string,
  exitPulseInstanceId: string,
  body: ExitPulseTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "publishExitPulseResults",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/exit-pulses/{exitPulseInstanceId}/publish",
      {
        body,
        params: {
          path: { courseId, exitPulseInstanceId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}
export function getExitPulseResults(
  courseId: string,
  exitPulseInstanceId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getExitPulseResults",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/exit-pulses/{exitPulseInstanceId}/results",
      { params: { path: { courseId, exitPulseInstanceId } } },
    ),
  );
}
export function getStudentExitPulse(
  exitPulseInstanceId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getStudentExitPulse",
    createApiClient(options).GET(
      "/v1/student/exit-pulses/{exitPulseInstanceId}",
      { params: { path: { exitPulseInstanceId } } },
    ),
  );
}
export function getStudentClassSessionExitPulse(
  classSessionId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getStudentClassSessionExitPulse",
    createApiClient(options).GET(
      "/v1/student/class-sessions/{classSessionId}/exit-pulse",
      { params: { path: { classSessionId } } },
    ),
  );
}
export function submitExitPulse(
  exitPulseInstanceId: string,
  body: SurveySubmitRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "submitExitPulse",
    createApiClient(options).POST(
      "/v1/student/exit-pulses/{exitPulseInstanceId}/submit",
      {
        body,
        params: {
          path: { exitPulseInstanceId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}
export function getExitPulseReceipt(
  exitPulseInstanceId: string,
  attemptId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getExitPulseReceipt",
    createApiClient(options).GET(
      "/v1/student/exit-pulses/{exitPulseInstanceId}/attempts/{attemptId}/receipt",
      { params: { path: { exitPulseInstanceId, attemptId } } },
    ),
  );
}
export function getDisplayExitPulse(
  classSessionId: string,
  grant: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getDisplayExitPulse",
    createApiClient(options).GET(
      "/v1/display/class-sessions/{classSessionId}/exit-pulse",
      {
        params: { path: { classSessionId } },
        headers: { Authorization: `Bearer ${grant}` },
      },
    ),
  );
}

export function getStudentHandRaise(
  classSessionId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getStudentHandRaise",
    createApiClient(options).GET(
      "/v1/student/class-sessions/{classSessionId}/hand-raise",
      { params: { path: { classSessionId } } },
    ),
  );
}

export function raiseHand(
  classSessionId: string,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "raiseHand",
    createApiClient(options).POST(
      "/v1/student/class-sessions/{classSessionId}/hand-raise",
      {
        body: {},
        params: {
          path: { classSessionId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function withdrawHand(
  handRaiseItemId: string,
  body: HandRaiseTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "withdrawHand",
    createApiClient(options).POST(
      "/v1/student/hand-raises/{handRaiseItemId}/withdraw",
      {
        body,
        params: {
          path: { handRaiseItemId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function getOperatorHandRaiseQueue(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getOperatorHandRaiseQueue",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/hand-raises",
      { params: { path: { courseId, classSessionId } } },
    ),
  );
}

function operatorHandRaiseTransition(
  operation: "acknowledge" | "serve" | "clear",
  courseId: string,
  handRaiseItemId: string,
  body: HandRaiseTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions,
) {
  const client = createApiClient(options);
  const request = {
    body,
    params: {
      path: { courseId, handRaiseItemId },
      header: { "Idempotency-Key": idempotencyKey },
    },
    headers: { "X-CSRF-Token": csrfToken },
  } as const;
  return dataRequest(
    `${operation}HandRaise`,
    operation === "acknowledge"
      ? client.POST(
          "/v1/operator/courses/{courseId}/hand-raises/{handRaiseItemId}/acknowledge",
          request,
        )
      : operation === "serve"
        ? client.POST(
            "/v1/operator/courses/{courseId}/hand-raises/{handRaiseItemId}/serve",
            request,
          )
        : client.POST(
            "/v1/operator/courses/{courseId}/hand-raises/{handRaiseItemId}/clear",
            request,
          ),
  );
}

export function acknowledgeHandRaise(
  courseId: string,
  handRaiseItemId: string,
  body: HandRaiseTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return operatorHandRaiseTransition(
    "acknowledge",
    courseId,
    handRaiseItemId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function serveHandRaise(
  courseId: string,
  handRaiseItemId: string,
  body: HandRaiseTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return operatorHandRaiseTransition(
    "serve",
    courseId,
    handRaiseItemId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function clearHandRaise(
  courseId: string,
  handRaiseItemId: string,
  body: HandRaiseTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return operatorHandRaiseTransition(
    "clear",
    courseId,
    handRaiseItemId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function createSpeedNetworking(
  courseId: string,
  classSessionId: string,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "createSpeedNetworking",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/speed-networking",
      {
        body: {},
        params: {
          path: { courseId, classSessionId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function getOperatorClassSessionSpeedNetworking(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getOperatorClassSessionSpeedNetworking",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/speed-networking",
      { params: { path: { courseId, classSessionId } } },
    ),
  );
}

function transitionSpeedNetworking(
  operation: "open" | "close",
  courseId: string,
  instanceId: string,
  body: SpeedNetworkingTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions,
) {
  const client = createApiClient(options);
  const request = {
    body,
    params: {
      path: { courseId, instanceId },
      header: { "Idempotency-Key": idempotencyKey },
    },
    headers: { "X-CSRF-Token": csrfToken },
  } as const;
  return dataRequest(
    `${operation}SpeedNetworking`,
    operation === "open"
      ? client.POST(
          "/v1/operator/courses/{courseId}/speed-networking/{instanceId}/open",
          request,
        )
      : client.POST(
          "/v1/operator/courses/{courseId}/speed-networking/{instanceId}/close",
          request,
        ),
  );
}

export function openSpeedNetworking(
  courseId: string,
  instanceId: string,
  body: SpeedNetworkingTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionSpeedNetworking(
    "open",
    courseId,
    instanceId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function closeSpeedNetworking(
  courseId: string,
  instanceId: string,
  body: SpeedNetworkingTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionSpeedNetworking(
    "close",
    courseId,
    instanceId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function getOperatorSpeedNetworking(
  courseId: string,
  instanceId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getOperatorSpeedNetworking",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/speed-networking/{instanceId}",
      { params: { path: { courseId, instanceId } } },
    ),
  );
}

export function getStudentClassSessionSpeedNetworking(
  classSessionId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getStudentClassSessionSpeedNetworking",
    createApiClient(options).GET(
      "/v1/student/class-sessions/{classSessionId}/speed-networking",
      { params: { path: { classSessionId } } },
    ),
  );
}

export function getStudentSpeedNetworking(
  instanceId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getStudentSpeedNetworking",
    createApiClient(options).GET("/v1/student/speed-networking/{instanceId}", {
      params: { path: { instanceId } },
    }),
  );
}

export function issueSpeedNetworkingCode(
  instanceId: string,
  body: IssueSpeedNetworkingCodeRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "issueSpeedNetworkingCode",
    createApiClient(options).POST(
      "/v1/student/speed-networking/{instanceId}/codes",
      {
        body,
        params: {
          path: { instanceId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function revokeSpeedNetworkingCode(
  instanceId: string,
  pairingCodeId: string,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "revokeSpeedNetworkingCode",
    createApiClient(options).POST(
      "/v1/student/speed-networking/{instanceId}/codes/{pairingCodeId}/revoke",
      {
        body: {},
        params: {
          path: { instanceId, pairingCodeId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function confirmSpeedNetworkingCode(
  instanceId: string,
  body: ConfirmSpeedNetworkingCodeRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "confirmSpeedNetworkingCode",
    createApiClient(options).POST(
      "/v1/student/speed-networking/{instanceId}/confirmations",
      {
        body,
        params: {
          path: { instanceId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function getDisplaySpeedNetworking(
  classSessionId: string,
  grant: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getDisplaySpeedNetworking",
    createApiClient(options).GET(
      "/v1/display/class-sessions/{classSessionId}/speed-networking",
      {
        params: { path: { classSessionId } },
        headers: { Authorization: `Bearer ${grant}` },
      },
    ),
  );
}

export function createTeacherA1SpeedNetworking(
  courseId: string,
  classSessionId: string,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "createTeacherA1SpeedNetworking",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/speed-networking/teacher-a1",
      {
        body: {},
        params: {
          path: { courseId, classSessionId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function getOperatorTeacherA1SpeedNetworking(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getOperatorTeacherA1SpeedNetworking",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/speed-networking/teacher-a1",
      { params: { path: { courseId, classSessionId } } },
    ),
  );
}

export function configureTeacherA1SpeedNetworking(
  courseId: string,
  activityId: string,
  body: TeacherA1ConfigurationRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "configureTeacherA1SpeedNetworking",
    createApiClient(options).PUT(
      "/v1/operator/courses/{courseId}/speed-networking/teacher-a1/{activityId}/configuration",
      {
        body,
        params: {
          path: { courseId, activityId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

type TeacherA1TransitionOperation =
  | "open"
  | "pause"
  | "resume"
  | "advance"
  | "repeat"
  | "skip"
  | "add-one-minute";

function transitionTeacherA1SpeedNetworking(
  operation: TeacherA1TransitionOperation,
  courseId: string,
  activityId: string,
  body: TeacherA1TransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions,
) {
  const client = createApiClient(options);
  const request = {
    body,
    params: {
      path: { courseId, activityId },
      header: { "Idempotency-Key": idempotencyKey },
    },
    headers: { "X-CSRF-Token": csrfToken },
  } as const;
  const operationId =
    operation === "add-one-minute"
      ? "addOneMinuteToTeacherA1SpeedNetworking"
      : `${operation}TeacherA1SpeedNetworking`;

  switch (operation) {
    case "open":
      return dataRequest(
        operationId,
        client.POST(
          "/v1/operator/courses/{courseId}/speed-networking/teacher-a1/{activityId}/open",
          request,
        ),
      );
    case "pause":
      return dataRequest(
        operationId,
        client.POST(
          "/v1/operator/courses/{courseId}/speed-networking/teacher-a1/{activityId}/pause",
          request,
        ),
      );
    case "resume":
      return dataRequest(
        operationId,
        client.POST(
          "/v1/operator/courses/{courseId}/speed-networking/teacher-a1/{activityId}/resume",
          request,
        ),
      );
    case "advance":
      return dataRequest(
        operationId,
        client.POST(
          "/v1/operator/courses/{courseId}/speed-networking/teacher-a1/{activityId}/advance",
          request,
        ),
      );
    case "repeat":
      return dataRequest(
        operationId,
        client.POST(
          "/v1/operator/courses/{courseId}/speed-networking/teacher-a1/{activityId}/repeat",
          request,
        ),
      );
    case "skip":
      return dataRequest(
        operationId,
        client.POST(
          "/v1/operator/courses/{courseId}/speed-networking/teacher-a1/{activityId}/skip",
          request,
        ),
      );
    case "add-one-minute":
      return dataRequest(
        operationId,
        client.POST(
          "/v1/operator/courses/{courseId}/speed-networking/teacher-a1/{activityId}/add-one-minute",
          request,
        ),
      );
  }
}

export function openTeacherA1SpeedNetworking(
  courseId: string,
  activityId: string,
  body: TeacherA1TransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionTeacherA1SpeedNetworking(
    "open",
    courseId,
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function pauseTeacherA1SpeedNetworking(
  courseId: string,
  activityId: string,
  body: TeacherA1TransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionTeacherA1SpeedNetworking(
    "pause",
    courseId,
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function resumeTeacherA1SpeedNetworking(
  courseId: string,
  activityId: string,
  body: TeacherA1TransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionTeacherA1SpeedNetworking(
    "resume",
    courseId,
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function advanceTeacherA1SpeedNetworking(
  courseId: string,
  activityId: string,
  body: TeacherA1TransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionTeacherA1SpeedNetworking(
    "advance",
    courseId,
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function repeatTeacherA1SpeedNetworking(
  courseId: string,
  activityId: string,
  body: TeacherA1TransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionTeacherA1SpeedNetworking(
    "repeat",
    courseId,
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function skipTeacherA1SpeedNetworking(
  courseId: string,
  activityId: string,
  body: TeacherA1TransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionTeacherA1SpeedNetworking(
    "skip",
    courseId,
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function addOneMinuteToTeacherA1SpeedNetworking(
  courseId: string,
  activityId: string,
  body: TeacherA1TransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionTeacherA1SpeedNetworking(
    "add-one-minute",
    courseId,
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function endTeacherA1SpeedNetworking(
  courseId: string,
  activityId: string,
  body: TeacherA1EndRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "endTeacherA1SpeedNetworking",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/speed-networking/teacher-a1/{activityId}/end",
      {
        body,
        params: {
          path: { courseId, activityId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function reassignTeacherA1Seat(
  courseId: string,
  activityId: string,
  body: TeacherA1ReassignSeatRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "reassignTeacherA1Seat",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/speed-networking/teacher-a1/{activityId}/seats/reassign",
      {
        body,
        params: {
          path: { courseId, activityId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function getStudentTeacherA1SpeedNetworking(
  classSessionId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getStudentTeacherA1SpeedNetworking",
    createApiClient(options).GET(
      "/v1/student/class-sessions/{classSessionId}/speed-networking/teacher-a1",
      { params: { path: { classSessionId } } },
    ),
  );
}

function teacherA1StudentMutation<Body, Result>(
  operationId: string,
  activityId: string,
  body: Body,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions,
  request: (
    client: ReturnType<typeof createApiClient>,
    init: {
      body: Body;
      params: {
        path: { activityId: string };
        header: { "Idempotency-Key": string };
      };
      headers: { "X-CSRF-Token": string };
    },
  ) => Promise<{ data?: Result; error?: unknown; response: Response }>,
): Promise<Result> {
  const init = {
    body,
    params: {
      path: { activityId },
      header: { "Idempotency-Key": idempotencyKey },
    },
    headers: { "X-CSRF-Token": csrfToken },
  };
  return dataRequest(operationId, request(createApiClient(options), init));
}

export function acknowledgeTeacherA1Rules(
  activityId: string,
  body: TeacherA1ScopeRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return teacherA1StudentMutation(
    "acknowledgeTeacherA1Rules",
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
    (client, init) =>
      client.POST(
        "/v1/student/speed-networking/teacher-a1/{activityId}/acknowledgement",
        init,
      ),
  );
}

export function claimTeacherA1Seat(
  activityId: string,
  body: TeacherA1SeatRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return teacherA1StudentMutation(
    "claimTeacherA1Seat",
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
    (client, init) =>
      client.POST(
        "/v1/student/speed-networking/teacher-a1/{activityId}/seat",
        init,
      ),
  );
}

export function startTeacherA1Encounter(
  activityId: string,
  body: TeacherA1StartEncounterRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return teacherA1StudentMutation(
    "startTeacherA1Encounter",
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
    (client, init) =>
      client.POST(
        "/v1/student/speed-networking/teacher-a1/{activityId}/encounter-sessions",
        init,
      ),
  );
}

export function submitTeacherA1Encounter(
  activityId: string,
  body: TeacherA1EncounterRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return teacherA1StudentMutation(
    "submitTeacherA1Encounter",
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
    (client, init) =>
      client.POST(
        "/v1/student/speed-networking/teacher-a1/{activityId}/encounters",
        init,
      ),
  );
}

export function correctTeacherA1Encounter(
  activityId: string,
  encounterRecordId: string,
  body: TeacherA1CorrectionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "correctTeacherA1Encounter",
    createApiClient(options).PUT(
      "/v1/student/speed-networking/teacher-a1/{activityId}/encounters/{encounterRecordId}/correction",
      {
        body,
        params: {
          path: { activityId, encounterRecordId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function searchTeacherA1Partners(
  activityId: string,
  body: TeacherA1PartnerSearchRequest,
  csrfToken: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "searchTeacherA1Partners",
    createApiClient(options).POST(
      "/v1/student/speed-networking/teacher-a1/{activityId}/partner-suggestions",
      {
        body,
        params: { path: { activityId } },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function resolveTeacherA1O1Partner(
  activityId: string,
  classSessionId: string,
  chosenPartnerAccountId: string | null,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "resolveTeacherA1O1Partner",
    createApiClient(options).GET(
      "/v1/student/speed-networking/teacher-a1/{activityId}/o1-partner",
      {
        params: {
          path: { activityId },
          query: {
            class_session_id: classSessionId,
            ...(chosenPartnerAccountId === null
              ? {}
              : { chosen_partner_account_id: chosenPartnerAccountId }),
          },
        },
      },
    ),
  );
}

export function recordTeacherA1FocusEvent(
  activityId: string,
  body: TeacherA1FocusEventRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return teacherA1StudentMutation(
    "recordTeacherA1FocusEvent",
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
    (client, init) =>
      client.POST(
        "/v1/student/speed-networking/teacher-a1/{activityId}/focus-events",
        init,
      ),
  );
}

export function recordTeacherA1ProjectionSync(
  activityId: string,
  body: TeacherA1ProjectionSyncRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return teacherA1StudentMutation(
    "recordTeacherA1ProjectionSync",
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
    (client, init) =>
      client.POST(
        "/v1/student/speed-networking/teacher-a1/{activityId}/projection-sync",
        init,
      ),
  );
}

export function getDisplayTeacherA1SpeedNetworking(
  classSessionId: string,
  grant: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getDisplayTeacherA1SpeedNetworking",
    createApiClient(options).GET(
      "/v1/display/class-sessions/{classSessionId}/speed-networking/teacher-a1",
      {
        params: { path: { classSessionId } },
        headers: { Authorization: `Bearer ${grant}` },
      },
    ),
  );
}

export function createContinuousSpeedNetworking(
  courseId: string,
  classSessionId: string,
  body: CreateContinuousSpeedNetworkingRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "createContinuousSpeedNetworking",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/speed-networking/continuous",
      {
        body,
        params: {
          path: { courseId, classSessionId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function getOperatorContinuousSpeedNetworking(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getOperatorContinuousSpeedNetworking",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/speed-networking/continuous",
      { params: { path: { courseId, classSessionId } } },
    ),
  );
}

type ContinuousNetworkingTransitionOperation = "start" | "pause" | "resume";

function transitionContinuousSpeedNetworking(
  operation: ContinuousNetworkingTransitionOperation,
  courseId: string,
  activityId: string,
  body: ContinuousNetworkingTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions,
) {
  const client = createApiClient(options);
  const request = {
    body,
    params: {
      path: { courseId, activityId },
      header: { "Idempotency-Key": idempotencyKey },
    },
    headers: { "X-CSRF-Token": csrfToken },
  } as const;
  switch (operation) {
    case "start":
      return dataRequest(
        "startContinuousSpeedNetworking",
        client.POST(
          "/v1/operator/courses/{courseId}/speed-networking/continuous/{activityId}/start",
          request,
        ),
      );
    case "pause":
      return dataRequest(
        "pauseContinuousSpeedNetworking",
        client.POST(
          "/v1/operator/courses/{courseId}/speed-networking/continuous/{activityId}/pause",
          request,
        ),
      );
    case "resume":
      return dataRequest(
        "resumeContinuousSpeedNetworking",
        client.POST(
          "/v1/operator/courses/{courseId}/speed-networking/continuous/{activityId}/resume",
          request,
        ),
      );
  }
}

export function startContinuousSpeedNetworking(
  courseId: string,
  activityId: string,
  body: ContinuousNetworkingTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionContinuousSpeedNetworking(
    "start",
    courseId,
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function pauseContinuousSpeedNetworking(
  courseId: string,
  activityId: string,
  body: ContinuousNetworkingTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionContinuousSpeedNetworking(
    "pause",
    courseId,
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function resumeContinuousSpeedNetworking(
  courseId: string,
  activityId: string,
  body: ContinuousNetworkingTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionContinuousSpeedNetworking(
    "resume",
    courseId,
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function endContinuousSpeedNetworking(
  courseId: string,
  activityId: string,
  body: ContinuousNetworkingEndRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "endContinuousSpeedNetworking",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/speed-networking/continuous/{activityId}/end",
      {
        body,
        params: {
          path: { courseId, activityId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function getStudentContinuousSpeedNetworking(
  classSessionId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getStudentContinuousSpeedNetworking",
    createApiClient(options).GET(
      "/v1/student/class-sessions/{classSessionId}/speed-networking/continuous",
      { params: { path: { classSessionId } } },
    ),
  );
}

export function acknowledgeContinuousSpeedNetworking(
  activityId: string,
  body: ContinuousNetworkingAcknowledgementRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "acknowledgeContinuousSpeedNetworking",
    createApiClient(options).POST(
      "/v1/student/speed-networking/continuous/{activityId}/acknowledgement",
      {
        body,
        params: {
          path: { activityId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function createContinuousNetworkingEncounter(
  activityId: string,
  body: CreateContinuousNetworkingEncounterRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "createContinuousNetworkingEncounter",
    createApiClient(options).POST(
      "/v1/student/speed-networking/continuous/{activityId}/encounters",
      {
        body,
        params: {
          path: { activityId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function updateContinuousNetworkingEncounter(
  activityId: string,
  encounterId: string,
  body: UpdateContinuousNetworkingEncounterRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "updateContinuousNetworkingEncounter",
    createApiClient(options).PUT(
      "/v1/student/speed-networking/continuous/{activityId}/encounters/{encounterId}",
      {
        body,
        params: {
          path: { activityId, encounterId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function getDisplayContinuousSpeedNetworking(
  classSessionId: string,
  grant: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getDisplayContinuousSpeedNetworking",
    createApiClient(options).GET(
      "/v1/display/class-sessions/{classSessionId}/speed-networking/continuous",
      {
        params: { path: { classSessionId } },
        headers: { Authorization: `Bearer ${grant}` },
      },
    ),
  );
}

export function createProfileGraphNetworking(
  courseId: string,
  classSessionId: string,
  body: CreateProfileGraphNetworkingRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "createProfileGraphNetworking",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/speed-networking/profile-graph",
      {
        body,
        params: {
          path: { courseId, classSessionId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function getOperatorProfileGraphNetworking(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getOperatorProfileGraphNetworking",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/speed-networking/profile-graph",
      { params: { path: { courseId, classSessionId } } },
    ),
  );
}

type ProfileGraphTransitionOperation =
  | "open-profile"
  | "start-exchange"
  | "add-one-minute"
  | "pause"
  | "resume";

function transitionProfileGraphNetworking(
  operation: ProfileGraphTransitionOperation,
  courseId: string,
  activityId: string,
  body: ProfileGraphTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions,
) {
  const client = createApiClient(options);
  const request = {
    body,
    params: {
      path: { courseId, activityId },
      header: { "Idempotency-Key": idempotencyKey },
    },
    headers: { "X-CSRF-Token": csrfToken },
  } as const;
  switch (operation) {
    case "open-profile":
      return dataRequest(
        "openProfileGraphNetworking",
        client.POST(
          "/v1/operator/courses/{courseId}/speed-networking/profile-graph/{activityId}/open-profile",
          request,
        ),
      );
    case "start-exchange":
      return dataRequest(
        "startProfileGraphNetworking",
        client.POST(
          "/v1/operator/courses/{courseId}/speed-networking/profile-graph/{activityId}/start-exchange",
          request,
        ),
      );
    case "add-one-minute":
      return dataRequest(
        "addMinuteToProfileGraphNetworking",
        client.POST(
          "/v1/operator/courses/{courseId}/speed-networking/profile-graph/{activityId}/add-one-minute",
          request,
        ),
      );
    case "pause":
      return dataRequest(
        "pauseProfileGraphNetworking",
        client.POST(
          "/v1/operator/courses/{courseId}/speed-networking/profile-graph/{activityId}/pause",
          request,
        ),
      );
    case "resume":
      return dataRequest(
        "resumeProfileGraphNetworking",
        client.POST(
          "/v1/operator/courses/{courseId}/speed-networking/profile-graph/{activityId}/resume",
          request,
        ),
      );
  }
}

export function openProfileGraphNetworking(
  courseId: string,
  activityId: string,
  body: ProfileGraphTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionProfileGraphNetworking(
    "open-profile",
    courseId,
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function startProfileGraphNetworking(
  courseId: string,
  activityId: string,
  body: ProfileGraphTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionProfileGraphNetworking(
    "start-exchange",
    courseId,
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function addMinuteToProfileGraphNetworking(
  courseId: string,
  activityId: string,
  body: ProfileGraphTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionProfileGraphNetworking(
    "add-one-minute",
    courseId,
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function pauseProfileGraphNetworking(
  courseId: string,
  activityId: string,
  body: ProfileGraphTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionProfileGraphNetworking(
    "pause",
    courseId,
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function resumeProfileGraphNetworking(
  courseId: string,
  activityId: string,
  body: ProfileGraphTransitionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return transitionProfileGraphNetworking(
    "resume",
    courseId,
    activityId,
    body,
    csrfToken,
    idempotencyKey,
    options,
  );
}

export function endProfileGraphNetworking(
  courseId: string,
  activityId: string,
  body: ProfileGraphEndRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "endProfileGraphNetworking",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/speed-networking/profile-graph/{activityId}/end",
      {
        body,
        params: {
          path: { courseId, activityId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function restartProfileGraphNetworking(
  courseId: string,
  activityId: string,
  body: ProfileGraphEndRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "restartProfileGraphNetworking",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/speed-networking/profile-graph/{activityId}/restart",
      {
        body,
        params: {
          path: { courseId, activityId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function getStudentProfileGraphNetworking(
  classSessionId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getStudentProfileGraphNetworking",
    createApiClient(options).GET(
      "/v1/student/class-sessions/{classSessionId}/speed-networking/profile-graph",
      { params: { path: { classSessionId } } },
    ),
  );
}

export function saveProfileGraphProfile(
  activityId: string,
  body: ProfileGraphProfileRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "saveProfileGraphProfile",
    createApiClient(options).PUT(
      "/v1/student/speed-networking/profile-graph/{activityId}/profile",
      {
        body,
        params: {
          path: { activityId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function pokeProfileGraphParticipant(
  activityId: string,
  body: ProfileGraphPokeRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "pokeProfileGraphParticipant",
    createApiClient(options).POST(
      "/v1/student/speed-networking/profile-graph/{activityId}/pokes",
      {
        body,
        params: {
          path: { activityId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function inviteProfileGraphParticipant(
  activityId: string,
  body: ProfileGraphInvitationRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "inviteProfileGraphParticipant",
    createApiClient(options).POST(
      "/v1/student/speed-networking/profile-graph/{activityId}/invitations",
      {
        body,
        params: {
          path: { activityId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function decideProfileGraphInvitation(
  activityId: string,
  invitationId: string,
  body: ProfileGraphInvitationDecisionRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "decideProfileGraphInvitation",
    createApiClient(options).POST(
      "/v1/student/speed-networking/profile-graph/{activityId}/invitations/{invitationId}/decision",
      {
        body,
        params: {
          path: { activityId, invitationId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function getDisplayProfileGraphNetworking(
  classSessionId: string,
  grant: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getDisplayProfileGraphNetworking",
    createApiClient(options).GET(
      "/v1/display/class-sessions/{classSessionId}/speed-networking/profile-graph",
      {
        params: { path: { classSessionId } },
        headers: { Authorization: `Bearer ${grant}` },
      },
    ),
  );
}

export function retireTeacherA1SpeedNetworking(
  courseId: string,
  activityId: string,
  body: TeacherA1RetirementRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "retireTeacherA1SpeedNetworking",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/speed-networking/teacher-a1/{activityId}/retire",
      {
        body,
        params: {
          path: { courseId, activityId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export type ManagedRosterMember = components["schemas"]["ManagedRosterMember"];
export type StudentDirectoryContext =
  components["schemas"]["StudentDirectoryContext"];
export type StudentDirectoryStudent =
  components["schemas"]["StudentDirectoryStudent"];
export type StudentDirectoryList =
  components["schemas"]["StudentDirectoryList"];
export type StudentDirectoryCreateRequest =
  components["schemas"]["StudentDirectoryCreateRequest"];
export type StudentCourseEnrollmentRequest =
  components["schemas"]["StudentCourseEnrollmentRequest"];

export async function getStudentDirectoryContext(
  options: ApiClientOptions = {},
): Promise<StudentDirectoryContext> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/student-directory/context",
  );
  if (!response.ok || !data)
    throw requestError("getStudentDirectoryContext", response, error);
  if (
    typeof data.can_manage_students !== "boolean" ||
    typeof data.can_create_students !== "boolean" ||
    !Array.isArray(data.courses)
  )
    throw new TypeError("Student directory capability is unavailable");
  return data;
}
export async function listStudentDirectory(
  query: {
    readonly query?: string;
    readonly cursor?: string;
    readonly state?: "all" | "unassigned";
  } = {},
  options: ApiClientOptions = {},
): Promise<StudentDirectoryList> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/student-directory/students",
    { params: { query } },
  );
  if (!response.ok || !data)
    throw requestError("listStudentDirectory", response, error);
  if (
    !Array.isArray(data.students) ||
    !Number.isSafeInteger(data.total) ||
    !Number.isSafeInteger(data.unassigned) ||
    (data.next_cursor !== null && typeof data.next_cursor !== "string")
  )
    throw new TypeError("Student directory list is unavailable");
  return data;
}
export async function getStudentDirectoryStudent(
  studentAccountId: string,
  options: ApiClientOptions = {},
): Promise<StudentDirectoryStudent> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/student-directory/students/{studentAccountId}",
    { params: { path: { studentAccountId } } },
  );
  if (!response.ok || !data)
    throw requestError("getStudentDirectoryStudent", response, error);
  return data;
}
export async function createDirectoryStudent(
  body: StudentDirectoryCreateRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
): Promise<StudentDirectoryStudent> {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/student-directory/students",
    {
      body,
      params: { header: { "Idempotency-Key": idempotencyKey } },
      headers: { "X-CSRF-Token": csrfToken },
    },
  );
  if (!response.ok || !data)
    throw requestError("createDirectoryStudent", response, error);
  return data;
}
export async function enrollDirectoryStudent(
  courseId: string,
  body: StudentCourseEnrollmentRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
): Promise<ManagedRosterMember> {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/student-enrollments",
    {
      body,
      params: {
        path: { courseId },
        header: { "Idempotency-Key": idempotencyKey },
      },
      headers: { "X-CSRF-Token": csrfToken },
    },
  );
  if (!response.ok || !data)
    throw requestError("enrollDirectoryStudent", response, error);
  return data;
}
export type ManagedMemberCreateRequest =
  components["schemas"]["ManagedMemberCreateRequest"];
export type ManagedMemberUpdateRequest =
  components["schemas"]["ManagedMemberUpdateRequest"];
export type MemberAuditList = components["schemas"]["MemberAuditList"];

export async function listManagedMembers(
  courseId: string,
  options: ApiClientOptions = {},
): Promise<components["schemas"]["ManagedMemberList"]> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/members",
    { params: { path: { courseId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("listManagedMembers", response, error);
  return data;
}

export async function listMemberAudit(
  courseId: string,
  options: ApiClientOptions = {},
): Promise<components["schemas"]["MemberAuditList"]> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/member-audit",
    { params: { path: { courseId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("listMemberAudit", response, error);
  return data;
}

export async function addManagedMember(
  courseId: string,
  body: components["schemas"]["ManagedMemberCreateRequest"],
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
): Promise<ManagedRosterMember> {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/members",
    {
      body,
      params: {
        path: { courseId },
        header: { "Idempotency-Key": idempotencyKey },
      },
      headers: { "X-CSRF-Token": csrfToken },
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("addManagedMember", response, error);
  return data;
}

export type ProjectGroupImportRequest =
  components["schemas"]["ProjectGroupImportRequest"];
export async function importManagedProjectGroups(
  courseId: string,
  body: ProjectGroupImportRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
): Promise<components["schemas"]["ProjectGroupImportResult"]> {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/project-groups/import",
    {
      body,
      params: {
        path: { courseId },
        header: { "Idempotency-Key": idempotencyKey },
      },
      headers: { "X-CSRF-Token": csrfToken },
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("importManagedProjectGroups", response, error);
  return data;
}

export async function updateManagedMember(
  courseId: string,
  rosterMemberId: string,
  body: components["schemas"]["ManagedMemberUpdateRequest"],
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
): Promise<ManagedRosterMember> {
  const { data, error, response } = await createApiClient(options).PATCH(
    "/v1/operator/courses/{courseId}/members/{rosterMemberId}",
    {
      body,
      params: {
        path: { courseId, rosterMemberId },
        header: { "Idempotency-Key": idempotencyKey },
      },
      headers: { "X-CSRF-Token": csrfToken },
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("updateManagedMember", response, error);
  return data;
}

export async function setManagedMemberState(
  courseId: string,
  rosterMemberId: string,
  body: components["schemas"]["ManagedMemberStateRequest"],
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
): Promise<ManagedRosterMember> {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/members/{rosterMemberId}/state",
    {
      body,
      params: {
        path: { courseId, rosterMemberId },
        header: { "Idempotency-Key": idempotencyKey },
      },
      headers: { "X-CSRF-Token": csrfToken },
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("setManagedMemberState", response, error);
  return data;
}

export async function resetManagedMemberPassword(
  courseId: string,
  rosterMemberId: string,
  body: components["schemas"]["ManagedMemberResetRequest"],
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
): Promise<ManagedRosterMember> {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/members/{rosterMemberId}/reset-password",
    {
      body,
      params: {
        path: { courseId, rosterMemberId },
        header: { "Idempotency-Key": idempotencyKey },
      },
      headers: { "X-CSRF-Token": csrfToken },
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("resetManagedMemberPassword", response, error);
  return data;
}

export type RosterReportSummary = components["schemas"]["RosterReportSummary"];
export type RosterReportPage = components["schemas"]["RosterReportPage"];
export type RosterReportExportAttempt =
  components["schemas"]["RosterReportExportAttempt"];

export function listRosterReports(
  courseId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "listRosterReports",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/roster-reports",
      { params: { path: { courseId } } },
    ),
  );
}

export function queryRosterReport(
  courseId: string,
  reportId: string,
  body: components["schemas"]["RosterReportQueryRequest"],
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "queryRosterReport",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/roster-reports/{reportId}/query",
      {
        body,
        params: {
          path: { courseId, reportId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function listRosterReportExports(
  courseId: string,
  reportId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "listRosterReportExports",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/roster-reports/{reportId}/export-attempts",
      {
        params: { path: { courseId, reportId } },
      },
    ),
  );
}

export function createRosterReportExport(
  courseId: string,
  reportId: string,
  body: components["schemas"]["RosterReportExportRequest"],
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "createRosterReportExport",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/roster-reports/{reportId}/export-attempts",
      {
        body,
        params: {
          path: { courseId, reportId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export async function exportManagedRoster(
  courseId: string,
  format: "csv" | "xlsx",
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
): Promise<Blob> {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/members/export",
    {
      body: { format, confirmed_real_name_access: true },
      parseAs: "blob" as const,
      params: {
        path: { courseId },
        header: { "Idempotency-Key": idempotencyKey },
      },
      headers: { "X-CSRF-Token": csrfToken },
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("exportManagedRoster", response, error);
  const file: unknown = data;
  if (!(file instanceof Blob))
    throw requestError("exportManagedRoster", response, undefined);
  return file;
}

export type TeachingGroup = components["schemas"]["TeachingGroup"];
export async function listTeachingGroups(
  courseId: string,
  options: ApiClientOptions = {},
): Promise<components["schemas"]["TeachingGroupList"]> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/teaching-groups",
    { params: { path: { courseId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("listTeachingGroups", response, error);
  return data;
}

export async function downloadAnonymousSurveyExport(
  courseId: string,
  scopeId: string,
  format: "csv" | "xlsx",
  options: ApiClientOptions = {},
): Promise<Blob> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/anonymous-surveys/{scopeId}/exports/{format}",
    { params: { path: { courseId, scopeId, format } }, parseAs: "blob" },
  );
  if (!response.ok || !(data instanceof Blob))
    throw requestError("downloadAnonymousSurveyExport", response, error);
  return data;
}

export type SurveyWall = components["schemas"]["SurveyWall"];
export type SurveyWallControlRequest =
  components["schemas"]["SurveyWallControlRequest"];
export function controlSurveyWall(
  courseId: string,
  activityId: string,
  body: SurveyWallControlRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "controlSurveyWall",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/survey-walls/{activityId}/control",
      {
        body,
        params: {
          path: { courseId, activityId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function libraryArchiveListTemplates(
  courseId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "libraryArchiveListTemplates",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/surveys/archived",
      { params: { path: { courseId } } },
    ),
  );
}
export function libraryArchiveSetTemplate(
  courseId: string,
  surveyDefinitionId: string,
  archived: boolean,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "libraryArchiveSetTemplate",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/surveys/{surveyDefinitionId}/archive",
      {
        body: { archived },
        params: {
          path: { courseId, surveyDefinitionId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}
export function libraryArchiveListClassSessions(
  courseId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "libraryArchiveListClassSessions",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/class-sessions/archived",
      { params: { path: { courseId } } },
    ),
  );
}
export function libraryArchiveSetClassSession(
  courseId: string,
  classSessionId: string,
  archived: boolean,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "libraryArchiveSetClassSession",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/archive",
      {
        body: { archived },
        params: {
          path: { courseId, classSessionId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export type TeacherControlState = components["schemas"]["TeacherControlState"];
export type TeacherControlSurveyRequest =
  components["schemas"]["TeacherControlSurveyRequest"];
export type TeacherControlNetworkingRequest =
  components["schemas"]["TeacherControlNetworkingRequest"];

export function teacherControlSurveyActivity(
  courseId: string,
  activityId: string,
  body: TeacherControlSurveyRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
): Promise<ExitPulse | LivePoll | LearningSignal> {
  return dataRequest(
    "teacherControlSurveyActivity",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/survey-activities/{activityId}/teacher-control",
      {
        body,
        params: {
          path: { courseId, activityId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export function teacherControlProfileGraphNetworking(
  courseId: string,
  activityId: string,
  body: TeacherControlNetworkingRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "teacherControlProfileGraphNetworking",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/speed-networking/profile-graph/{activityId}/teacher-control",
      {
        body,
        params: {
          path: { courseId, activityId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export type TeachingConsolePackage =
  components["schemas"]["TeachingConsolePackage"];
export type TeachingConsolePublicState =
  components["schemas"]["TeachingConsolePublicState"];
export type TeachingConsoleSnapshot =
  components["schemas"]["TeachingConsoleSnapshot"];
export type TeachingConsoleControl =
  components["schemas"]["TeachingConsoleControl"];
export type TeachingConsoleReceipt =
  components["schemas"]["TeachingConsoleReceipt"];

export async function readTeachingConsole(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
): Promise<TeachingConsoleSnapshot> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/teaching-console",
    { params: { path: { courseId, classSessionId } } },
  );
  if (!response.ok || !data)
    throw requestError("readTeachingConsole", response, error);
  return data;
}
export async function importTeachingConsoleDeck(
  courseId: string,
  classSessionId: string,
  body: TeachingConsolePackage,
  csrfToken: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/teaching-console/decks",
    {
      params: {
        path: { courseId, classSessionId },
        header: { "Idempotency-Key": key },
      },
      headers: { "X-CSRF-Token": csrfToken },
      body,
    },
  );
  if (!response.ok || !data)
    throw requestError("importTeachingConsoleDeck", response, error);
  return data;
}
export async function controlTeachingConsole(
  courseId: string,
  classSessionId: string,
  body: TeachingConsoleControl,
  csrfToken: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/teaching-console/control",
    {
      params: {
        path: { courseId, classSessionId },
        header: { "Idempotency-Key": key },
      },
      headers: { "X-CSRF-Token": csrfToken },
      body,
    },
  );
  if (!response.ok || !data)
    throw requestError("controlTeachingConsole", response, error);
  return data;
}
export async function readTeachingConsoleDisplay(
  classSessionId: string,
  grant: string,
  options: ApiClientOptions = {},
): Promise<TeachingConsolePublicState> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/display/class-sessions/{classSessionId}/teaching-console",
    {
      params: { path: { classSessionId } },
      headers: { Authorization: `Bearer ${grant}` },
    },
  );
  if (!response.ok || !data)
    throw requestError("readTeachingConsoleDisplay", response, error);
  return data;
}
export async function acknowledgeTeachingConsole(
  classSessionId: string,
  grant: string,
  body: TeachingConsoleReceipt,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/display/class-sessions/{classSessionId}/teaching-console/receipt",
    {
      params: { path: { classSessionId } },
      headers: { Authorization: `Bearer ${grant}` },
      body,
    },
  );
  if (!response.ok || !data)
    throw requestError("acknowledgeTeachingConsole", response, error);
  return data;
}

export type ClassroomPreparation =
  components["schemas"]["ClassroomPreparation"];
export type PreparationCommand = components["schemas"]["PreparationCommand"];
export type PreparationItem = components["schemas"]["PreparationItem"];
export type TeachingConsoleNotesCommand =
  components["schemas"]["TeachingConsoleNotesCommand"];
export async function readClassroomPreparation(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
): Promise<ClassroomPreparation> {
  return dataRequest(
    "readClassroomPreparation",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/preparation",
      { params: { path: { courseId, classSessionId } } },
    ),
  );
}
export async function changeClassroomPreparation(
  courseId: string,
  classSessionId: string,
  body: PreparationCommand,
  csrfToken: string,
  key: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "changeClassroomPreparation",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/preparation",
      {
        params: {
          path: { courseId, classSessionId },
          header: { "Idempotency-Key": key },
        },
        headers: { "X-CSRF-Token": csrfToken },
        body,
      },
    ),
  );
}
export async function saveTeachingConsoleNotes(
  courseId: string,
  classSessionId: string,
  body: TeachingConsoleNotesCommand,
  csrfToken: string,
  key: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "saveTeachingConsoleNotes",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/teaching-console/notes",
      {
        params: {
          path: { courseId, classSessionId },
          header: { "Idempotency-Key": key },
        },
        headers: { "X-CSRF-Token": csrfToken },
        body,
      },
    ),
  );
}

export async function materializeClassroomPreparation(
  courseId: string,
  classSessionId: string,
  body: { preparation_item_id: string },
  csrfToken: string,
  key: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "materializeClassroomPreparation",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/preparation/materialize",
      {
        params: {
          path: { courseId, classSessionId },
          header: { "Idempotency-Key": key },
        },
        headers: { "X-CSRF-Token": csrfToken },
        body,
      },
    ),
  );
}

export type TeachingConsoleResourceImported =
  components["schemas"]["TeachingConsoleResourceImported"];
export type TeachingConsoleResourcePackage =
  components["schemas"]["TeachingConsoleResourcePackage"];
async function teachingConsoleBinary(
  path: string,
  init: RequestInit,
  operation: string,
  options: ApiClientOptions,
): Promise<Response> {
  const response = await (options.fetch ?? globalThis.fetch)(
    `${options.baseUrl ?? defaultBaseUrl}${path}`,
    { ...init, ...(options.signal ? { signal: options.signal } : {}) },
  );
  options.onResponse?.(response);
  if (!response.ok)
    throw requestError(
      operation,
      response,
      await response.json().catch(() => undefined),
    );
  return response;
}
export async function importTeachingConsoleResources(
  courseId: string,
  classSessionId: string,
  zip: Blob,
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
): Promise<TeachingConsoleResourceImported> {
  const response = await teachingConsoleBinary(
    `/v1/operator/courses/${encodeURIComponent(courseId)}/class-sessions/${encodeURIComponent(classSessionId)}/teaching-console/resource-import`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/zip",
        "X-CSRF-Token": csrf,
        "Idempotency-Key": key,
      },
      body: zip,
    },
    "importTeachingConsoleResources",
    options,
  );
  return response.json() as Promise<TeachingConsoleResourceImported>;
}
async function teachingConsoleAssetBlob(
  response: Response,
  onProgress?: () => void,
): Promise<Blob> {
  if (!onProgress || !response.body) return response.blob();
  const reader = response.body.getReader();
  const chunks: ArrayBuffer[] = [];
  onProgress();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength) {
        chunks.push(new Uint8Array(value).buffer);
        onProgress();
      }
    }
  } finally {
    reader.releaseLock();
  }
  return new Blob(chunks, { type: response.headers.get("content-type") ?? "" });
}
export async function readTeachingConsoleAsset(
  courseId: string,
  classSessionId: string,
  deckId: string,
  assetId: string,
  options: ApiClientOptions & { onProgress?: () => void } = {},
): Promise<Blob> {
  return teachingConsoleAssetBlob(
    await teachingConsoleBinary(
      `/v1/operator/courses/${encodeURIComponent(courseId)}/class-sessions/${encodeURIComponent(classSessionId)}/teaching-console/decks/${encodeURIComponent(deckId)}/assets/${encodeURIComponent(assetId)}`,
      {},
      "readTeachingConsoleAsset",
      options,
    ),
    options.onProgress,
  );
}
export async function readTeachingConsoleDisplayAsset(
  classSessionId: string,
  grant: string,
  deckId: string,
  assetId: string,
  options: ApiClientOptions & { onProgress?: () => void } = {},
): Promise<Blob> {
  return teachingConsoleAssetBlob(
    await teachingConsoleBinary(
      `/v1/display/class-sessions/${encodeURIComponent(classSessionId)}/teaching-console/decks/${encodeURIComponent(deckId)}/assets/${encodeURIComponent(assetId)}`,
      { headers: { Authorization: `Bearer ${grant}` } },
      "readTeachingConsoleDisplayAsset",
      options,
    ),
    options.onProgress,
  );
}

export type TeachingConsoleMediaCommand =
  components["schemas"]["TeachingConsoleMediaCommand"];
export async function controlTeachingConsoleMedia(
  courseId: string,
  classSessionId: string,
  body: TeachingConsoleMediaCommand,
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "controlTeachingConsoleMedia",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/teaching-console/media",
      {
        body,
        params: {
          path: { courseId, classSessionId },
          header: { "Idempotency-Key": key },
        },
        headers: { "X-CSRF-Token": csrf },
      },
    ),
  );
}

export type SurveyDraft = components["schemas"]["SurveyDraft"];
export type SurveyDraftCommand = components["schemas"]["SurveyDraftCommand"];
export type SurveyDraftContent = components["schemas"]["SurveyDraftContent"];
export function listSurveyDrafts(
  courseId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "listSurveyDrafts",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/survey-drafts",
      {
        params: { path: { courseId } },
      },
    ),
  );
}
export function changeSurveyDraft(
  courseId: string,
  draftId: string,
  body: SurveyDraftCommand,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "changeSurveyDraft",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/survey-drafts/{draftId}",
      {
        body,
        params: {
          path: { courseId, draftId },
          header: { "Idempotency-Key": idempotencyKey },
        },
        headers: { "X-CSRF-Token": csrfToken },
      },
    ),
  );
}

export type DeckLanguage = components["schemas"]["DeckLanguage"];
export type DeckUploadOptions = ApiClientOptions & {
  language?: DeckLanguage;
  expectedRevision?: number;
};
function deckUploadQuery(options: DeckUploadOptions) {
  const query = new URLSearchParams();
  if (options.language) query.set("language", options.language);
  if (options.expectedRevision !== undefined)
    query.set("expected_revision", String(options.expectedRevision));
  return query.size ? `?${query}` : "";
}
export type CourseDeckSummary = components["schemas"]["CourseDeckSummary"];
export type CourseDeckPublic = components["schemas"]["CourseDeckPublic"];
export type CourseDeckDetail = components["schemas"]["CourseDeckDetail"];
export type StudentLearningSnapshot =
  components["schemas"]["StudentLearningSnapshot"];
export type StudentLearningState =
  components["schemas"]["StudentLearningState"];
export type StudentLearningHistory =
  components["schemas"]["StudentLearningHistory"];
export type StudentLearningWrite =
  components["schemas"]["StudentLearningWrite"];

export async function listCourseDecks(
  courseId: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/decks",
    { params: { path: { courseId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("listCourseDecks", response, error);
  return data;
}

export async function getCourseDeckUploadReceipt(
  courseId: string,
  kind: "create" | "publish",
  key: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getCourseDeckUploadReceipt",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/deck-upload-receipts/{kind}/{key}",
      { params: { path: { courseId, kind, key } } },
    ),
  );
}

export async function createCourseDeck(
  courseId: string,
  zip: Blob,
  csrf: string,
  key: string,
  options: DeckUploadOptions = {},
): Promise<CourseDeckSummary> {
  const response = await teachingConsoleBinary(
    `/v1/operator/courses/${encodeURIComponent(courseId)}/decks${deckUploadQuery(options)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/zip",
        "X-CSRF-Token": csrf,
        "Idempotency-Key": key,
      },
      body: zip,
    },
    "createCourseDeck",
    options,
  );
  return response.json() as Promise<CourseDeckSummary>;
}

export async function getCourseDeck(
  courseId: string,
  deckId: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/decks/{deckId}",
    { params: { path: { courseId, deckId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("getCourseDeck", response, error);
  return data;
}

export async function deleteCourseDeck(
  courseId: string,
  deckId: string,
  body: components["schemas"]["CourseDeckMutation"],
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).DELETE(
    "/v1/operator/courses/{courseId}/decks/{deckId}",
    {
      params: {
        path: { courseId, deckId },
        header: { "Idempotency-Key": key },
      },
      headers: { "X-CSRF-Token": csrf },
      body,
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("deleteCourseDeck", response, error);
  return data;
}

export async function publishCourseDeck(
  courseId: string,
  deckId: string,
  zip: Blob,
  csrf: string,
  key: string,
  options: DeckUploadOptions = {},
): Promise<CourseDeckSummary> {
  const response = await teachingConsoleBinary(
    `/v1/operator/courses/${encodeURIComponent(courseId)}/decks/${encodeURIComponent(deckId)}/versions${deckUploadQuery(options)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/zip",
        "X-CSRF-Token": csrf,
        "Idempotency-Key": key,
      },
      body: zip,
    },
    "publishCourseDeck",
    options,
  );
  return response.json() as Promise<CourseDeckSummary>;
}

export async function archiveCourseDeck(
  courseId: string,
  deckId: string,
  body: components["schemas"]["CourseDeckMutation"],
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/decks/{deckId}/archive",
    {
      params: {
        path: { courseId, deckId },
        header: { "Idempotency-Key": key },
      },
      headers: { "X-CSRF-Token": csrf },
      body,
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("archiveCourseDeck", response, error);
  return data;
}

export async function editCourseDeckContent(
  courseId: string,
  deckId: string,
  body: components["schemas"]["CourseDeckContent"],
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/decks/{deckId}/content",
    {
      params: {
        path: { courseId, deckId },
        header: { "Idempotency-Key": key },
      },
      headers: { "X-CSRF-Token": csrf },
      body,
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("editCourseDeckContent", response, error);
  return data;
}

export async function getClassDeck(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
): Promise<CourseDeckDetail | null> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/deck",
    { params: { path: { courseId, classSessionId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("getClassDeck", response, error);
  return data;
}

export async function bindClassDeck(
  courseId: string,
  classSessionId: string,
  body: components["schemas"]["ClassDeckBinding"],
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/deck",
    {
      params: {
        path: { courseId, classSessionId },
        header: { "Idempotency-Key": key },
      },
      headers: { "X-CSRF-Token": csrf },
      body,
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("bindClassDeck", response, error);
  return data;
}

export async function getStudentLearning(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/student/courses/{courseId}/class-sessions/{classSessionId}/learning",
    { params: { path: { courseId, classSessionId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("getStudentLearning", response, error);
  return data;
}

export async function saveStudentLearning(
  courseId: string,
  classSessionId: string,
  body: components["schemas"]["StudentLearningWrite"],
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/student/courses/{courseId}/class-sessions/{classSessionId}/learning",
    {
      params: {
        path: { courseId, classSessionId },
        header: { "Idempotency-Key": key },
      },
      headers: { "X-CSRF-Token": csrf },
      body,
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("saveStudentLearning", response, error);
  return data;
}

export async function getStudentLearningHistory(
  courseId: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/student/courses/{courseId}/learning-history",
    { params: { path: { courseId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("getStudentLearningHistory", response, error);
  return data;
}

export async function getCourseDeckAsset(
  courseId: string,
  deckId: string,
  versionId: string,
  assetId: string,
  options: ApiClientOptions = {},
): Promise<Blob> {
  return (
    await teachingConsoleBinary(
      `/v1/operator/courses/${encodeURIComponent(courseId)}/decks/${encodeURIComponent(deckId)}/versions/${encodeURIComponent(versionId)}/assets/${encodeURIComponent(assetId)}`,
      { method: "GET" },
      "getCourseDeckAsset",
      options,
    )
  ).blob();
}

export async function getStudentLearningAsset(
  courseId: string,
  classSessionId: string,
  deckId: string,
  versionId: string,
  assetId: string,
  options: ApiClientOptions & { onProgress?: () => void } = {},
): Promise<Blob> {
  return teachingConsoleAssetBlob(
    await teachingConsoleBinary(
      `/v1/student/courses/${encodeURIComponent(courseId)}/class-sessions/${encodeURIComponent(classSessionId)}/decks/${encodeURIComponent(deckId)}/versions/${encodeURIComponent(versionId)}/assets/${encodeURIComponent(assetId)}`,
      { method: "GET" },
      "getStudentLearningAsset",
      options,
    ),
    options.onProgress,
  );
}

export type DiscussionSnapshot = components["schemas"]["DiscussionSnapshot"];

export async function getStudentDiscussion(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/student/courses/{courseId}/class-sessions/{classSessionId}/discussion",
    { params: { path: { courseId, classSessionId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("getStudentDiscussion", response, error);
  return data;
}

export async function sendStudentDiscussion(
  courseId: string,
  classSessionId: string,
  body: components["schemas"]["DiscussionSend"],
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/student/courses/{courseId}/class-sessions/{classSessionId}/discussion/messages",
    {
      params: {
        path: { courseId, classSessionId },
        header: { "Idempotency-Key": key },
      },
      headers: { "X-CSRF-Token": csrf },
      body,
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("sendStudentDiscussion", response, error);
  return data;
}

export async function getOperatorDiscussion(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/discussion",
    { params: { path: { courseId, classSessionId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("getOperatorDiscussion", response, error);
  return data;
}

export async function sendOperatorDiscussion(
  courseId: string,
  classSessionId: string,
  body: components["schemas"]["DiscussionSend"],
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/discussion/messages",
    {
      params: {
        path: { courseId, classSessionId },
        header: { "Idempotency-Key": key },
      },
      headers: { "X-CSRF-Token": csrf },
      body,
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("sendOperatorDiscussion", response, error);
  return data;
}

export async function switchOperatorDiscussion(
  courseId: string,
  classSessionId: string,
  body: components["schemas"]["DiscussionSwitch"],
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/discussion/switch",
    {
      params: {
        path: { courseId, classSessionId },
        header: { "Idempotency-Key": key },
      },
      headers: { "X-CSRF-Token": csrf },
      body,
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("switchOperatorDiscussion", response, error);
  return data;
}

export async function deleteOperatorDiscussion(
  courseId: string,
  classSessionId: string,
  messageId: string,
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).DELETE(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/discussion/messages/{messageId}",
    {
      params: {
        path: { courseId, classSessionId, messageId },
        header: { "Idempotency-Key": key },
      },
      headers: { "X-CSRF-Token": csrf },
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("deleteOperatorDiscussion", response, error);
  return data;
}

export type QuizDefinition = components["schemas"]["QuizDefinition"];
export type QuizTiming = components["schemas"]["QuizTiming"];
export type QuizPublicQuestion = components["schemas"]["QuizPublicQuestion"];
export type QuizHeader = components["schemas"]["QuizHeader"];
export type QuizStudentSnapshot = components["schemas"]["QuizStudentSnapshot"];
export type QuizTeacherSnapshot = components["schemas"]["QuizTeacherSnapshot"];
export type QuizDisplaySnapshot = components["schemas"]["QuizDisplaySnapshot"];
export type QuizPreview = components["schemas"]["QuizPreview"];
export type QuizWriteRequest = components["schemas"]["QuizWriteRequest"];
export class QuizImportClientError extends ApiClientError {
  constructor(
    public readonly field: string,
    public readonly line: number,
    public readonly detail: string,
  ) {
    super("previewQuiz", 400, "request_invalid");
  }
}
export async function previewQuiz(
  courseId: string,
  classSessionId: string,
  body: components["schemas"]["QuizPreviewRequest"],
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/quizzes/preview",
    {
      params: {
        path: { courseId, classSessionId },
        header: { "Idempotency-Key": key },
      },
      headers: { "X-CSRF-Token": csrf },
      body,
    },
  );
  if (
    response.status === 400 &&
    error &&
    typeof error.field === "string" &&
    typeof error.line === "number" &&
    typeof error.detail === "string"
  )
    throw new QuizImportClientError(error.field, error.line, error.detail);
  if (!response.ok || data === undefined)
    throw requestError("previewQuiz", response, error);
  return data;
}
export async function createQuiz(
  courseId: string,
  classSessionId: string,
  body: components["schemas"]["QuizCreateRequest"],
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/quizzes",
    {
      params: {
        path: { courseId, classSessionId },
        header: { "Idempotency-Key": key },
      },
      headers: { "X-CSRF-Token": csrf },
      body,
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("createQuiz", response, error);
  return data;
}
export async function listTeacherQuizzes(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/quizzes",
    { params: { path: { courseId, classSessionId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("listTeacherQuizzes", response, error);
  return data;
}
export async function getTeacherQuiz(
  courseId: string,
  classSessionId: string,
  instanceId: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/quizzes/{instanceId}",
    { params: { path: { courseId, classSessionId, instanceId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("getTeacherQuiz", response, error);
  return data;
}
export async function listStudentQuizzes(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/student/courses/{courseId}/class-sessions/{classSessionId}/quizzes",
    { params: { path: { courseId, classSessionId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("listStudentQuizzes", response, error);
  return data;
}
export async function getStudentQuiz(
  courseId: string,
  classSessionId: string,
  instanceId: string,
  deviceId?: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/student/courses/{courseId}/class-sessions/{classSessionId}/quizzes/{instanceId}",
    {
      params: {
        path: { courseId, classSessionId, instanceId },
        query: deviceId ? { device_id: deviceId } : {},
      },
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("getStudentQuiz", response, error);
  return data;
}
export async function controlQuiz(
  courseId: string,
  classSessionId: string,
  instanceId: string,
  body: components["schemas"]["QuizControlRequest"],
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/quizzes/{instanceId}/control",
    {
      params: {
        path: { courseId, classSessionId, instanceId },
        header: { "Idempotency-Key": key },
      },
      headers: { "X-CSRF-Token": csrf },
      body,
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("controlQuiz", response, error);
  return data;
}
export async function gradeQuiz(
  courseId: string,
  classSessionId: string,
  instanceId: string,
  body: components["schemas"]["QuizGradeRequest"],
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/quizzes/{instanceId}/grade",
    {
      params: {
        path: { courseId, classSessionId, instanceId },
        header: { "Idempotency-Key": key },
      },
      headers: { "X-CSRF-Token": csrf },
      body,
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("gradeQuiz", response, error);
  return data;
}
export async function enterQuiz(
  courseId: string,
  classSessionId: string,
  instanceId: string,
  body: components["schemas"]["QuizEnterRequest"],
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/student/courses/{courseId}/class-sessions/{classSessionId}/quizzes/{instanceId}/enter",
    {
      params: {
        path: { courseId, classSessionId, instanceId },
        header: { "Idempotency-Key": key },
      },
      headers: { "X-CSRF-Token": csrf },
      body,
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("enterQuiz", response, error);
  return data;
}
export async function writeQuiz(
  courseId: string,
  classSessionId: string,
  instanceId: string,
  body: components["schemas"]["QuizWriteRequest"],
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/student/courses/{courseId}/class-sessions/{classSessionId}/quizzes/{instanceId}/write",
    {
      params: {
        path: { courseId, classSessionId, instanceId },
        header: { "Idempotency-Key": key },
      },
      headers: { "X-CSRF-Token": csrf },
      body,
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("writeQuiz", response, error);
  return data;
}
export async function getDisplayQuiz(
  classSessionId: string,
  instanceId: string,
  grant: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/display/class-sessions/{classSessionId}/quizzes/{instanceId}",
    {
      params: { path: { classSessionId, instanceId } },
      headers: { Authorization: `Bearer ${grant}` },
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("getDisplayQuiz", response, error);
  return data;
}

export type StudentProfile = components["schemas"]["StudentProfile"];
export function getStudentProfile(options: ApiClientOptions = {}) {
  return dataRequest(
    "getStudentProfile",
    createApiClient(options).GET("/v1/student/profile"),
  );
}
export function saveStudentNickname(
  body: SaveClassSessionDisplayNameRequest,
  csrfToken: string,
  idempotencyKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "saveStudentNickname",
    createApiClient(options).PUT("/v1/student/profile/nickname", {
      body,
      params: { header: { "Idempotency-Key": idempotencyKey } },
      headers: { "X-CSRF-Token": csrfToken },
    }),
  );
}

export function getStudentDeckCover(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getStudentDeckCover",
    createApiClient(options).GET(
      "/v1/student/courses/{courseId}/class-sessions/{classSessionId}/cover",
      { params: { path: { courseId, classSessionId } } },
    ),
  );
}

export type QuizCreateRequest = components["schemas"]["QuizCreateRequest"];
export type QuizLibraryItem = components["schemas"]["QuizLibraryItem"];
export type QuizTimingOverrides = components["schemas"]["QuizTimingOverrides"];
export function listQuizLibrary(
  courseId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "listQuizLibrary",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/quiz-library",
      { params: { path: { courseId } } },
    ),
  );
}
export function previewQuizLibrary(
  courseId: string,
  body: { markdown: string },
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "previewQuizLibrary",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/quiz-library/preview",
      {
        params: { path: { courseId }, header: { "Idempotency-Key": key } },
        headers: { "X-CSRF-Token": csrf },
        body,
      },
    ),
  );
}
export function publishQuizLibrary(
  courseId: string,
  libraryId: string | null,
  body: QuizCreateRequest & { expectedVersion?: number },
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const client = createApiClient(options),
    headers = { "X-CSRF-Token": csrf },
    header = { "Idempotency-Key": key };
  return libraryId
    ? dataRequest(
        "publishQuizLibrary",
        client.POST(
          "/v1/operator/courses/{courseId}/quiz-library/{libraryId}/versions",
          {
            params: { path: { courseId, libraryId }, header },
            headers,
            body: { ...body, expectedVersion: body.expectedVersion! },
          },
        ),
      )
    : dataRequest(
        "createQuizLibrary",
        client.POST("/v1/operator/courses/{courseId}/quiz-library", {
          params: { path: { courseId }, header },
          headers,
          body,
        }),
      );
}
export function applyQuizLibrary(
  courseId: string,
  classSessionId: string,
  body: {
    library_id: string;
    expected_revision: number;
    timing_overrides: QuizTimingOverrides;
  },
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "applyQuizLibrary",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/quizzes/from-library",
      {
        params: {
          path: { courseId, classSessionId },
          header: { "Idempotency-Key": key },
        },
        headers: { "X-CSRF-Token": csrf },
        body,
      },
    ),
  );
}
export function reviewQuizTiming(
  courseId: string,
  classSessionId: string,
  instanceId: string,
  body: {
    expected_version: number;
    library_revision: number;
    timing_overrides: QuizTimingOverrides;
  },
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "reviewQuizTiming",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/class-sessions/{classSessionId}/quizzes/{instanceId}/timing",
      {
        params: {
          path: { courseId, classSessionId, instanceId },
          header: { "Idempotency-Key": key },
        },
        headers: { "X-CSRF-Token": csrf },
        body,
      },
    ),
  );
}

export async function listStudentClassroomSurveys(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/student/courses/{courseId}/class-sessions/{classSessionId}/surveys",
    { params: { path: { courseId, classSessionId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("listStudentClassroomSurveys", response, error);
  return data;
}

export * from "@classroom-tool/api-client/after-class-discussion";
export type MaterialLocator =
  components["schemas"]["DiscussionMaterialLocator"];
export type MaterialReferenceInput =
  components["schemas"]["DiscussionMaterialReferenceInput"];
export type MaterialReferenceView =
  components["schemas"]["DiscussionMaterialReference"];
export type DiscussionMaterialSummary =
  components["schemas"]["DiscussionMaterialSummary"];
export type DiscussionMaterialRead =
  components["schemas"]["DiscussionMaterialRead"];
export type DiscussionMaterialPublicationCommand =
  components["schemas"]["DiscussionMaterialPublicationCommand"];
export async function listDiscussionMaterials(
  activityId: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/after-class-discussions/{activityId}/materials",
    { params: { path: { activityId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("listDiscussionMaterials", response, error);
  return data;
}
export async function listDiscussionMaterialCandidates(
  activityId: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/after-class-discussions/{activityId}/materials/candidates",
    { params: { path: { activityId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("listDiscussionMaterialCandidates", response, error);
  return data;
}
export async function readDiscussionMaterial(
  activityId: string,
  publicationId: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/after-class-discussions/{activityId}/materials/{publicationId}",
    { params: { path: { activityId, publicationId } } },
  );
  if (!response.ok || data === undefined)
    throw requestError("readDiscussionMaterial", response, error);
  return data;
}
export async function readDiscussionMaterialAsset(
  activityId: string,
  publicationId: string,
  assetId: string,
  options: ApiClientOptions = {},
): Promise<Blob> {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/after-class-discussions/{activityId}/materials/{publicationId}/assets/{assetId}",
    {
      params: { path: { activityId, publicationId, assetId } },
      parseAs: "blob" as const,
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("readDiscussionMaterialAsset", response, error);
  return data;
}
export async function setDiscussionMaterialPublication(
  activityId: string,
  body: DiscussionMaterialPublicationCommand,
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/after-class-discussions/{activityId}/materials/publication",
    {
      params: {
        path: { activityId },
        header: {
          "Idempotency-Key": key,
          Origin:
            typeof location === "undefined"
              ? "http://localhost"
              : location.origin,
        },
      },
      headers: { "X-CSRF-Token": csrf },
      body,
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("setDiscussionMaterialPublication", response, error);
  return data;
}
export type PreparationImportJob =
  components["schemas"]["PreparationImportJob"];
export type PreparationImportSelection =
  components["schemas"]["PreparationImportSelection"];
export type PreparationImportItem =
  components["schemas"]["PreparationImportItem"];
export async function inspectPreparationImport(
  courseId: string,
  zip: Blob,
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
): Promise<PreparationImportJob> {
  const response = await teachingConsoleBinary(
    `/v1/operator/courses/${encodeURIComponent(courseId)}/preparation-imports`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/zip",
        "X-CSRF-Token": csrf,
        "Idempotency-Key": key,
      },
      body: zip,
    },
    "inspectPreparationImport",
    options,
  );
  return response.json();
}
export function getPreparationImport(
  courseId: string,
  jobId: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getPreparationImport",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/preparation-imports/{jobId}",
      { params: { path: { courseId, jobId } } },
    ),
  );
}
export function getPreparationImportByKey(
  courseId: string,
  uploadKey: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "getPreparationImportByKey",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/preparation-imports/uploads/{uploadKey}/result",
      { params: { path: { courseId, uploadKey } } },
    ),
  );
}
export function confirmPreparationImport(
  courseId: string,
  jobId: string,
  body: PreparationImportSelection,
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "confirmPreparationImport",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/preparation-imports/{jobId}/confirm",
      {
        params: {
          path: { courseId, jobId },
          header: { "Idempotency-Key": key },
        },
        headers: { "X-CSRF-Token": csrf },
        body,
      },
    ),
  );
}
export function retryPreparationImport(
  courseId: string,
  jobId: string,
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  return dataRequest(
    "retryPreparationImport",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/preparation-imports/{jobId}/retry",
      {
        params: {
          path: { courseId, jobId },
          header: { "Idempotency-Key": key },
        },
        headers: { "X-CSRF-Token": csrf },
        body: {},
      },
    ),
  );
}

export type HistoryClass = components["schemas"]["HistoryClass"] & {
  helper_enabled: boolean;
};
export type HistoryManagement = components["schemas"]["HistoryManagement"] & {
  helper_enabled: boolean;
  can_manage_helper: boolean;
};
export type HistoryItem = components["schemas"]["HistoryItem"];
export type HistoryCommand = components["schemas"]["HistoryCommand"];
export interface HistoryContent {
  history_id: string;
  helper_enabled: boolean;
  title: string;
  manual: boolean;
  published: boolean;
  archived: boolean;
  revision: number;
  items: Array<{
    item_id: string;
    kind: "deck" | "survey" | "quiz";
    deck?: CourseDeckPublic;
    title?: string;
    questions?: Array<{
      questionId: string;
      prompt: string;
      options?: Array<{ optionId: string; label: string }>;
    }>;
    definition?: {
      title: Record<"zh-CN" | "en", string>;
      instructions: Record<"zh-CN" | "en", string>;
      questions: Array<{
        id: string;
        body: Record<"zh-CN" | "en", string>;
        options: Array<{ id: string; text: Record<"zh-CN" | "en", string> }>;
        correctOptions?: string[];
        explanation?: string;
        assessment?: string;
        scoring?: unknown;
      }>;
    };
    own_answers?: Array<Record<string, unknown>>;
    other_answers?: Array<Record<string, unknown>>;
    anonymous?: boolean;
    others_visible?: boolean;
  }>;
}
export async function listHistoryClasses(
  courseId: string,
  teacher: boolean,
  options: ApiClientOptions = {},
) {
  const path = teacher
    ? "/v1/operator/courses/{courseId}/history-classes"
    : "/v1/student/courses/{courseId}/history-classes";
  const { data, error, response } = await createApiClient(options).GET(path, {
    params: { path: { courseId } },
  });
  if (!response.ok || !data)
    throw requestError("listHistoryClasses", response, error);
  return {
    ...data,
    classes: data.classes.map(
      (history): HistoryClass => ({
        ...history,
        helper_enabled: history.helper_enabled ?? true,
      }),
    ),
  };
}
export async function getHistoryManagement(
  courseId: string,
  historyId: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).GET(
    "/v1/operator/courses/{courseId}/history-classes/{historyId}",
    { params: { path: { courseId, historyId } } },
  );
  if (!response.ok || !data)
    throw requestError("getHistoryManagement", response, error);
  return {
    ...data,
    helper_enabled: data.helper_enabled ?? true,
    can_manage_helper: data.can_manage_helper ?? false,
  } satisfies HistoryManagement;
}
export async function getHistoryContent(
  courseId: string,
  historyId: string,
  teacher: boolean,
  options: ApiClientOptions = {},
) {
  const path = teacher
    ? "/v1/operator/courses/{courseId}/history-classes/{historyId}/preview"
    : "/v1/student/courses/{courseId}/history-classes/{historyId}";
  const { data, error, response } = await createApiClient(options).GET(path, {
    params: { path: { courseId, historyId } },
  });
  if (!response.ok || !data)
    throw requestError("getHistoryContent", response, error);
  return {
    ...data,
    helper_enabled: data.helper_enabled ?? true,
  } as unknown as HistoryContent;
}
export async function changeHistoryClass(
  courseId: string,
  historyId: string | undefined,
  body: HistoryCommand,
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const path = historyId
    ? "/v1/operator/courses/{courseId}/history-classes/{historyId}"
    : "/v1/operator/courses/{courseId}/history-classes";
  const { data, error, response } = await createApiClient(options).POST(path, {
    params: {
      path: { courseId, historyId: historyId ?? "" },
      header: { "Idempotency-Key": key, "X-CSRF-Token": csrf },
    },
    body,
  });
  if (!response.ok || !data)
    throw requestError("changeHistoryClass", response, error);
  return data;
}
export async function getHistoryAsset(
  courseId: string,
  historyId: string,
  versionId: string,
  assetId: string,
  teacher: boolean,
  options: ApiClientOptions & { onProgress?: () => void } = {},
) {
  const role = teacher ? "operator" : "student";
  const path = `/v1/${role}/courses/${encodeURIComponent(courseId)}/history-classes/${encodeURIComponent(historyId)}/assets/${encodeURIComponent(versionId)}/${encodeURIComponent(assetId)}`;
  const response = await teachingConsoleBinary(
    path,
    {},
    "getHistoryAsset",
    options,
  );
  return (
    await teachingConsoleAssetBlob(response, options.onProgress)
  ).arrayBuffer();
}

export async function restoreCourseDeck(
  courseId: string,
  deckId: string,
  body: components["schemas"]["CourseDeckMutation"],
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/decks/{deckId}/restore",
    {
      params: {
        path: { courseId, deckId },
        header: { "Idempotency-Key": key },
      },
      headers: { "X-CSRF-Token": csrf },
      body,
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("restoreCourseDeck", response, error);
  return data;
}

export async function changeQuizLibrary(
  courseId: string,
  libraryId: string,
  body: { action: "archive" | "restore" | "delete"; expected_revision: number },
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
) {
  const { data, error, response } = await createApiClient(options).POST(
    "/v1/operator/courses/{courseId}/quiz-library/{libraryId}/lifecycle",
    {
      params: {
        path: { courseId, libraryId },
        header: { "Idempotency-Key": key },
      },
      headers: { "X-CSRF-Token": csrf },
      body,
    },
  );
  if (!response.ok || data === undefined)
    throw requestError("changeQuizLibrary", response, error);
  return data;
}

export type ProjectTeamsView = components["schemas"]["ProjectTeamsView"];
export type ProjectTeamCommand = components["schemas"]["ProjectTeamCommand"];
export async function getProjectTeams(
  courseId: string,
  teacher: boolean,
  options: ApiClientOptions = {},
) {
  const path = teacher
    ? "/v1/operator/courses/{courseId}/project-teams"
    : "/v1/student/courses/{courseId}/project-teams";
  const { data, error, response } = await createApiClient(options).GET(path, {
    params: { path: { courseId } },
  });
  if (!response.ok || !data)
    throw requestError("getProjectTeams", response, error);
  return data;
}
export async function changeProjectTeam(
  courseId: string,
  teacher: boolean,
  body: ProjectTeamCommand,
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
): Promise<{ group_id: string | null }> {
  const path = teacher
    ? "/v1/operator/courses/{courseId}/project-teams"
    : "/v1/student/courses/{courseId}/project-teams";
  const { data, error, response } = await createApiClient(options).POST(path, {
    params: {
      path: { courseId },
      header: { "Idempotency-Key": key, "X-CSRF-Token": csrf },
    },
    headers: { "X-CSRF-Token": csrf },
    body,
  });
  if (!response.ok || !data)
    throw requestError(
      "changeProjectTeam",
      response,
      error,
      teacher && body.action === "set_course_capacity",
    );
  return data;
}

export type ExitPulseDefault = components["schemas"]["ExitPulseDefault"];
export type ExitPulseDefaultCommand =
  components["schemas"]["ExitPulseDefaultCommand"];
export async function readExitPulseDefault(
  courseId: string,
  options: ApiClientOptions = {},
): Promise<ExitPulseDefault> {
  return dataRequest(
    "readExitPulseDefault",
    createApiClient(options).GET(
      "/v1/operator/courses/{courseId}/exit-pulse-default",
      { params: { path: { courseId } } },
    ),
  );
}
export async function changeExitPulseDefault(
  courseId: string,
  body: ExitPulseDefaultCommand,
  csrfToken: string,
  key: string,
  options: ApiClientOptions = {},
): Promise<ExitPulseDefault> {
  return dataRequest(
    "changeExitPulseDefault",
    createApiClient(options).POST(
      "/v1/operator/courses/{courseId}/exit-pulse-default",
      {
        params: { path: { courseId }, header: { "Idempotency-Key": key } },
        headers: { "X-CSRF-Token": csrfToken },
        body,
      },
    ),
  );
}

export * from "./classroom-materials.js";
