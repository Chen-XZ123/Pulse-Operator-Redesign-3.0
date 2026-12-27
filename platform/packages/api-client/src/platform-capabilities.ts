import type { components } from "./generated/schema.js";

export type PlatformQuizTargetInput =
  components["schemas"]["PlatformQuizTargetInput"];
export type PlatformQuizProposalInput =
  components["schemas"]["PlatformQuizProposalInput"];
export type PlatformQuizReplacementInput =
  components["schemas"]["PlatformQuizReplacementInput"];
export type PlatformQuizDecisionInput =
  components["schemas"]["PlatformQuizDecisionInput"];
export type PlatformQuizRecoveryInput =
  components["schemas"]["PlatformQuizRecoveryInput"];
export type PlatformQuizReceiptListInput =
  components["schemas"]["PlatformQuizReceiptListInput"];
export type PlatformQuizTarget = components["schemas"]["PlatformQuizTarget"];
export type PlatformQuizReceipt = components["schemas"]["PlatformQuizReceipt"];
export type PlatformQuizProposal =
  components["schemas"]["PlatformQuizProposal"];
export type PlatformQuizReceiptList =
  components["schemas"]["PlatformQuizReceiptList"];
export type PlatformQuizAction = PlatformQuizTargetInput["action"];
export type PlatformQuizServerError =
  components["schemas"]["PlatformCapabilityError"];
export type PlatformQuizServerErrorCode = PlatformQuizServerError["code"];

export type PlatformQuizClientErrorCode =
  | PlatformQuizServerErrorCode
  | "consumer_changed"
  | "response_invalid";

export class PlatformQuizClientError extends Error {
  constructor(readonly code: PlatformQuizClientErrorCode) {
    super(code);
    this.name = "PlatformQuizClientError";
    Reflect.deleteProperty(this, "stack");
  }
}

export interface PlatformQuizInputs {
  target: PlatformQuizTargetInput;
  propose: PlatformQuizProposalInput;
  replaceHuman: PlatformQuizReplacementInput;
  confirmHuman: PlatformQuizDecisionInput;
  dismissHuman: PlatformQuizDecisionInput;
  readReceipt: PlatformQuizRecoveryInput;
  listReceipts: PlatformQuizReceiptListInput;
}
export interface PlatformQuizOutputs {
  target: PlatformQuizTarget;
  propose: PlatformQuizProposal;
  replaceHuman: PlatformQuizProposal;
  confirmHuman: PlatformQuizReceipt;
  dismissHuman: PlatformQuizReceipt;
  readReceipt: PlatformQuizReceipt;
  listReceipts: PlatformQuizReceiptList;
}
export type PlatformQuizStage = keyof PlatformQuizInputs;

/** Transport comes from a trusted host. This module defines no HTTP endpoint,
 * consumer identity, actor, activation switch or model confirmation tool. */
export type PlatformQuizTransport = (
  stage: PlatformQuizStage,
  input: PlatformQuizInputs[PlatformQuizStage],
  signal?: AbortSignal,
) => Promise<unknown>;

export interface PlatformQuizClientScope {
  readonly courseId: string;
  readonly classSessionId: string;
  readonly pageEpoch: string;
}
export interface PlatformQuizPort {
  readonly signal?: AbortSignal;
  target(input: PlatformQuizTargetInput): Promise<PlatformQuizTarget>;
  propose(input: PlatformQuizProposalInput): Promise<PlatformQuizProposal>;
  replaceHuman(
    input: PlatformQuizReplacementInput,
  ): Promise<PlatformQuizProposal>;
  confirmHuman(input: PlatformQuizDecisionInput): Promise<PlatformQuizReceipt>;
  dismissHuman(input: PlatformQuizDecisionInput): Promise<PlatformQuizReceipt>;
  readReceipt(input: PlatformQuizRecoveryInput): Promise<PlatformQuizReceipt>;
  listReceipts(
    input?: PlatformQuizReceiptListInput,
  ): Promise<PlatformQuizReceiptList>;
}

const uuid =
  /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/;
const timestamp =
  /^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z))$/;
const statuses = [
  "awaiting_confirmation",
  "succeeded",
  "conflict",
  "expired",
  "dismissed",
  "invalidated",
];
const actions = ["quiz.start", "quiz.end"];
const states = ["ready", "running", "ended"];
const maxBytes = 65536;
export const platformQuizRequestTimeoutMs = 15000;
export const platformQuizServerErrorCodes: readonly PlatformQuizServerErrorCode[] =
  [
    "request_invalid",
    "unauthenticated",
    "forbidden",
    "resource_not_found",
    "conflict",
    "unavailable",
    "outcome_unknown",
    "consumer_disabled",
    "consumer_not_allowed",
    "unsupported_version",
    "stale_context",
    "cancelled",
  ];

export function parsePlatformQuizError(
  value: unknown,
): PlatformQuizServerError {
  const row = object(value, ["code"]);
  if (!row || !oneOf(row.code, platformQuizServerErrorCodes))
    throw new PlatformQuizClientError("response_invalid");
  return { code: row.code as PlatformQuizServerErrorCode };
}

function object(
  value: unknown,
  required: readonly string[],
  optional: readonly string[] = [],
): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return undefined;
  const row = value as Record<string, unknown>;
  const keys = Object.keys(row);
  if (
    !required.every((key) => Object.hasOwn(row, key)) ||
    keys.some((key) => !required.includes(key) && !optional.includes(key))
  )
    return undefined;
  return row;
}
function isUuid(value: unknown): value is string {
  return typeof value === "string" && uuid.test(value);
}
function isTimestamp(value: unknown): value is string {
  return typeof value === "string" && timestamp.test(value);
}
function integer(value: unknown, min = 1, max = 2147483647): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}
function oneOf(value: unknown, values: readonly string[]): boolean {
  return typeof value === "string" && values.includes(value);
}
function validTitle(value: unknown): boolean {
  const row = object(value, ["zh-CN", "en"]);
  return Boolean(
    row &&
      Object.values(row).every(
        (text) =>
          typeof text === "string" && text.length >= 1 && text.length <= 256,
      ),
  );
}
function validTarget(value: unknown): boolean {
  const row = object(value, ["course_id", "class_session_id", "instance_id"]);
  return Boolean(row && Object.values(row).every(isUuid));
}
function validCursor(value: unknown): boolean {
  const row = object(value, ["created_at", "operation_ref"]);
  return Boolean(
    row && isTimestamp(row.created_at) && isUuid(row.operation_ref),
  );
}
function validTargetInput(value: unknown, proposal = false): boolean {
  const row = object(value, [
    "action",
    "classSessionId",
    "instanceId",
    ...(proposal ? ["expectedVersion", "requestRef", "pageEpoch"] : []),
  ]);
  return Boolean(
    row &&
      oneOf(row.action, actions) &&
      isUuid(row.classSessionId) &&
      isUuid(row.instanceId) &&
      (!proposal ||
        (integer(row.expectedVersion) &&
          isUuid(row.requestRef) &&
          isUuid(row.pageEpoch))),
  );
}
function validDecisionInput(value: unknown, replacement = false): boolean {
  const row = object(value, [
    "operationRef",
    "pageEpoch",
    ...(replacement ? ["requestRef", "pauseStudentAssistant"] : []),
  ]);
  return Boolean(
    row &&
      isUuid(row.operationRef) &&
      isUuid(row.pageEpoch) &&
      (!replacement ||
        (isUuid(row.requestRef) &&
          typeof row.pauseStudentAssistant === "boolean")),
  );
}
function validRecoveryInput(value: unknown): boolean {
  const row = object(value, ["operationRef"]);
  return Boolean(row && isUuid(row.operationRef));
}
function validListInput(value: unknown): boolean {
  const row = object(value, [], ["limit", "cursor"]);
  return Boolean(
    row &&
      (row.limit === undefined || integer(row.limit, 1, 50)) &&
      (row.cursor === undefined || validCursor(row.cursor)),
  );
}
function validTargetResult(value: unknown): boolean {
  const row = object(value, [
    "schema_version",
    "action",
    "target",
    "title",
    "state",
    "instance_version",
    "duration_seconds",
    "review_required",
    "can_propose",
    "unavailable_reason",
    "observed_at",
  ]);
  return Boolean(
    row &&
      row.schema_version === 1 &&
      oneOf(row.action, actions) &&
      validTarget(row.target) &&
      validTitle(row.title) &&
      oneOf(row.state, states) &&
      integer(row.instance_version) &&
      integer(row.duration_seconds, 30, 10800) &&
      typeof row.review_required === "boolean" &&
      typeof row.can_propose === "boolean" &&
      (row.unavailable_reason === null ||
        oneOf(row.unavailable_reason, [
          "invalid_state",
          "student_input_activity_conflict",
        ])) &&
      row.can_propose === (row.unavailable_reason === null) &&
      isTimestamp(row.observed_at),
  );
}
function validReceipt(value: unknown): boolean {
  const row = object(value, [
    "schema_version",
    "operation_ref",
    "action",
    "target",
    "status",
    "result_version",
    "rejection_code",
    "created_at",
    "settled_at",
  ]);
  return Boolean(
    row &&
      row.schema_version === 1 &&
      isUuid(row.operation_ref) &&
      oneOf(row.action, actions) &&
      validTarget(row.target) &&
      oneOf(row.status, statuses) &&
      (row.result_version === null || integer(row.result_version)) &&
      (row.rejection_code === null ||
        oneOf(row.rejection_code, [
          "stale_version",
          "invalid_state",
          "student_input_activity_conflict",
          "consumer_changed",
        ])) &&
      isTimestamp(row.created_at) &&
      (row.settled_at === null || isTimestamp(row.settled_at)) &&
      (row.status === "succeeded") === (row.result_version !== null) &&
      (row.status === "awaiting_confirmation") === (row.settled_at === null) &&
      (!oneOf(row.status, [
        "awaiting_confirmation",
        "succeeded",
        "expired",
        "dismissed",
      ]) ||
        row.rejection_code === null),
  );
}
function validProposal(value: unknown): boolean {
  const row = object(value, ["receipt", "preview"]);
  if (!row || !validReceipt(row.receipt)) return false;
  const receipt = row.receipt as PlatformQuizReceipt;
  if ((receipt.status === "awaiting_confirmation") !== (row.preview !== null))
    return false;
  if (row.preview === null) return true;
  const preview = object(row.preview, [
    "title",
    "state",
    "duration_seconds",
    "expected_version",
    "expires_at",
    "pause_student_assistant",
  ]);
  return Boolean(
    preview &&
      validTitle(preview.title) &&
      oneOf(preview.state, states) &&
      integer(preview.duration_seconds, 30, 10800) &&
      integer(preview.expected_version) &&
      isTimestamp(preview.expires_at) &&
      (preview.pause_student_assistant === null ||
        typeof preview.pause_student_assistant === "boolean") &&
      (receipt.action === "quiz.start") ===
        (preview.pause_student_assistant !== null),
  );
}
function validList(value: unknown): boolean {
  const row = object(value, ["receipts", "next_cursor"]);
  return Boolean(
    row &&
      Array.isArray(row.receipts) &&
      row.receipts.length <= 50 &&
      row.receipts.every(validReceipt) &&
      (row.next_cursor === null || validCursor(row.next_cursor)),
  );
}
function parsed<T>(
  value: unknown,
  check: (value: unknown) => boolean,
  code: "request_invalid" | "response_invalid",
): T {
  try {
    if (!check(value)) throw new Error();
    const json = JSON.stringify(value);
    if (new TextEncoder().encode(json).byteLength > maxBytes) throw new Error();
    // Preserve exactly validated fields; later mutation by the caller grants nothing.
    return JSON.parse(json) as T;
  } catch {
    throw new PlatformQuizClientError(code);
  }
}

export function parsePlatformQuizInput<S extends PlatformQuizStage>(
  stage: S,
  value: unknown,
): PlatformQuizInputs[S] {
  const check: Record<PlatformQuizStage, (value: unknown) => boolean> = {
    target: validTargetInput,
    propose: (input) => validTargetInput(input, true),
    replaceHuman: (input) => validDecisionInput(input, true),
    confirmHuman: validDecisionInput,
    dismissHuman: validDecisionInput,
    readReceipt: validRecoveryInput,
    listReceipts: validListInput,
  };
  if (!Object.hasOwn(check, stage))
    throw new PlatformQuizClientError("request_invalid");
  return parsed(value, check[stage], "request_invalid");
}
export function parsePlatformQuizTarget(value: unknown): PlatformQuizTarget {
  return parsed(value, validTargetResult, "response_invalid");
}
export function parsePlatformQuizReceipt(value: unknown): PlatformQuizReceipt {
  return parsed(value, validReceipt, "response_invalid");
}
export function parsePlatformQuizProposal(
  value: unknown,
): PlatformQuizProposal {
  return parsed(value, validProposal, "response_invalid");
}
export function parsePlatformQuizReceiptList(
  value: unknown,
): PlatformQuizReceiptList {
  return parsed(value, validList, "response_invalid");
}

/** V1 only. Unknown shapes are rejected, and no method retries or falls back
 * to the original Quiz control API. Human methods are separate from propose. */
export function createPlatformQuizClient(
  transport: PlatformQuizTransport,
  context: PlatformQuizClientScope,
  signal?: AbortSignal,
): PlatformQuizPort {
  if (
    !object(context, ["courseId", "classSessionId", "pageEpoch"]) ||
    !Object.values(context).every(isUuid)
  )
    throw new PlatformQuizClientError("request_invalid");
  const scope = Object.freeze({ ...context });
  async function call<S extends PlatformQuizStage>(
    stage: S,
    raw: PlatformQuizInputs[S],
  ): Promise<PlatformQuizOutputs[S]> {
    if (signal?.aborted) throw new PlatformQuizClientError("stale_context");
    const input = parsePlatformQuizInput(stage, raw);
    if (
      ("classSessionId" in input &&
        input.classSessionId !== scope.classSessionId) ||
      ("pageEpoch" in input && input.pageEpoch !== scope.pageEpoch)
    )
      throw new PlatformQuizClientError("stale_context");
    const write = [
      "propose",
      "replaceHuman",
      "confirmHuman",
      "dismissHuman",
    ].includes(stage);
    let response: unknown;
    const request = new AbortController();
    const relayAbort = () => request.abort(signal?.reason);
    signal?.addEventListener("abort", relayAbort, { once: true });
    let rejectAborted!: () => void;
    const aborted = new Promise<never>((_resolve, reject) => {
      rejectAborted = () =>
        reject(
          new PlatformQuizClientError(
            write
              ? "outcome_unknown"
              : signal?.aborted
                ? "stale_context"
                : "unavailable",
          ),
        );
      request.signal.addEventListener("abort", rejectAborted, { once: true });
    });
    // Per-call scope: expiry never poisons later read/recovery calls. The race
    // also bounds injected transports that ignore AbortSignal entirely.
    const timeout = setTimeout(
      () => request.abort(),
      platformQuizRequestTimeoutMs,
    );
    try {
      response = await Promise.race([
        transport(stage, input, request.signal),
        aborted,
      ]);
    } catch (error) {
      if (request.signal.aborted)
        throw new PlatformQuizClientError(
          write
            ? "outcome_unknown"
            : signal?.aborted
              ? "stale_context"
              : "unavailable",
        );
      if (error instanceof PlatformQuizClientError) throw error;
      throw new PlatformQuizClientError(
        write ? "outcome_unknown" : "unavailable",
      );
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", relayAbort);
      request.signal.removeEventListener("abort", rejectAborted);
    }
    try {
      if (signal?.aborted) throw new Error();
      const result =
        stage === "target"
          ? parsePlatformQuizTarget(response)
          : stage === "propose" || stage === "replaceHuman"
            ? parsePlatformQuizProposal(response)
            : stage === "listReceipts"
              ? parsePlatformQuizReceiptList(response)
              : parsePlatformQuizReceipt(response);
      const receipts =
        "receipts" in result
          ? result.receipts
          : ["receipt" in result ? result.receipt : result];
      for (const receipt of receipts) {
        if (receipt.target.course_id !== scope.courseId) throw new Error();
        if (
          !["readReceipt", "listReceipts"].includes(stage) &&
          receipt.target.class_session_id !== scope.classSessionId
        )
          throw new Error();
        if (
          "instanceId" in input &&
          (receipt.target.instance_id !== input.instanceId ||
            receipt.action !== input.action)
        )
          throw new Error();
        if (
          "operationRef" in input &&
          stage !== "replaceHuman" &&
          (!("operation_ref" in receipt) ||
            receipt.operation_ref !== input.operationRef)
        )
          throw new Error();
      }
      if (
        stage === "propose" &&
        "preview" in result &&
        result.preview &&
        "expectedVersion" in input &&
        result.preview.expected_version !== input.expectedVersion
      )
        throw new Error();
      if (
        stage === "replaceHuman" &&
        "receipt" in result &&
        "operationRef" in input
      ) {
        if (result.receipt.action !== "quiz.start") throw new Error();
        if (
          result.preview
            ? result.receipt.operation_ref === input.operationRef
            : result.receipt.operation_ref !== input.operationRef
        )
          throw new Error();
        if (
          result.preview &&
          "pauseStudentAssistant" in input &&
          result.preview.pause_student_assistant !== input.pauseStudentAssistant
        )
          throw new Error();
      }
      return result as PlatformQuizOutputs[S];
    } catch {
      throw new PlatformQuizClientError(
        write
          ? "outcome_unknown"
          : signal?.aborted
            ? "stale_context"
            : "response_invalid",
      );
    }
  }
  return {
    ...(signal ? { signal } : {}),
    target: (input) => call("target", input),
    propose: (input) => call("propose", input),
    replaceHuman: (input) => call("replaceHuman", input),
    confirmHuman: (input) => call("confirmHuman", input),
    dismissHuman: (input) => call("dismissHuman", input),
    readReceipt: (input) => call("readReceipt", input),
    listReceipts: (input = {}) => call("listReceipts", input),
  };
}
