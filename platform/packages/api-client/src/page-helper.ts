import type { ApiClientOptions } from "./index.js";
import type { components } from "./generated/schema.js";

export type StudentPageHelperInput =
  components["schemas"]["StudentPageHelperInput"];
export type StudentPageHelperResponse =
  components["schemas"]["StudentPageHelperResponse"];
export type HistoryPageHelperInput =
  components["schemas"]["HistoryPageHelperInput"];
export type HistoryPageHelperResponse =
  components["schemas"]["HistoryPageHelperResponse"];
export type LearningHelperInput =
  | StudentPageHelperInput
  | HistoryPageHelperInput;
export type LearningHelperResponse = Omit<
  StudentPageHelperResponse,
  "source"
> & {
  source:
    | StudentPageHelperResponse["source"]
    | HistoryPageHelperResponse["source"];
};
export type LearningHelperTurn = components["schemas"]["LearningHelperTurn"];
export type StudentPageHelperSource =
  components["schemas"]["StudentPageHelperSource"];
export type StudentPageHelperServerError =
  components["schemas"]["StudentPageHelperError"];
export type StudentPageHelperErrorCode =
  | StudentPageHelperServerError["code"]
  | "response_invalid";

export class StudentPageHelperError extends Error {
  constructor(readonly code: StudentPageHelperErrorCode) {
    super(code);
    this.name = "StudentPageHelperError";
    Reflect.deleteProperty(this, "stack");
  }
}

export const studentPageHelperTimeoutMs = 67_000;
const maxResponseBytes = 65_536;
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const fingerprint = /^[a-f0-9]{64}$/u;
const selectors = [
  "courseId",
  "deckId",
  "versionId",
  "slideId",
  "language",
  "pageKey",
] as const;
const codes: readonly StudentPageHelperServerError["code"][] = [
  "request_invalid",
  "unauthenticated",
  "csrf_invalid",
  "forbidden",
  "resource_not_found",
  "consumer_disabled",
  "consumer_not_allowed",
  "policy_paused",
  "stale_context",
  "cancelled",
  "page_too_large",
  "page_empty",
  "rate_limited",
  "model_timeout",
  "model_unavailable",
  "model_response_invalid",
  "unavailable",
];

function object(
  value: unknown,
  keys: readonly string[],
): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return undefined;
  const row = value as Record<string, unknown>;
  if (
    Reflect.ownKeys(row).length !== keys.length ||
    !keys.every((key) => Object.hasOwn(row, key))
  )
    return undefined;
  return row;
}
const text = (value: unknown, min: number, max: number): value is string =>
  typeof value === "string" && value.length >= min && value.length <= max;
const integer = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isSafeInteger(value) &&
  value >= 1 &&
  value <= 2_147_483_647;

function referenceKey(row: object) {
  return Object.hasOwn(row, "historyId") ? "historyId" : "classSessionId";
}
function validSelectors(row: Record<string, unknown>): boolean {
  return (
    ["courseId", referenceKey(row), "deckId", "versionId"].every(
      (key) => typeof row[key] === "string" && uuid.test(row[key]),
    ) &&
    text(row.slideId, 1, 64) &&
    !/[\u0000-\u001f\u007f]/u.test(row.slideId) &&
    (row.language === "zh-CN" || row.language === "en") &&
    typeof row.pageKey === "string" &&
    fingerprint.test(row.pageKey)
  );
}

function checkInput(input: unknown): asserts input is LearningHelperInput {
  const ref =
    input && typeof input === "object" ? referenceKey(input) : "classSessionId";
  const hasTurns = Boolean(
    input && typeof input === "object" && Object.hasOwn(input, "turns"),
  );
  const row = object(input, [
    ...selectors,
    ref,
    "pageGeneration",
    "question",
    ...(hasTurns ? ["turns"] : []),
  ]);
  if (
    !row ||
    !validSelectors(row) ||
    !text(row.pageGeneration, 1, 128) ||
    !text(row.question, 1, 1000) ||
    !row.question.trim() ||
    (hasTurns && !validTurns(row.turns, row)) ||
    new TextEncoder().encode(JSON.stringify(input)).byteLength > 8192
  )
    throw new StudentPageHelperError("request_invalid");
}

function validTurns(value: unknown, input: Record<string, unknown>): boolean {
  return (
    Array.isArray(value) &&
    value.length <= 2 &&
    new TextEncoder().encode(JSON.stringify(value)).byteLength <= 3000 &&
    value.every((turn) => {
      const row = object(turn, ["question", "answer", "context"]);
      const context =
        row && object(row.context, [...selectors, referenceKey(input)]);
      return (
        row &&
        text(row.question, 1, 1000) &&
        text(row.answer, 1, 3000) &&
        context &&
        [...selectors, referenceKey(input)].every(
          (key) => context[key] === input[key],
        )
      );
    })
  );
}

/** A successful HTTP status never substitutes for the strict consumer contract. */
export function parseStudentPageHelperResponse(
  value: unknown,
  input: StudentPageHelperInput,
): StudentPageHelperResponse;
export function parseStudentPageHelperResponse(
  value: unknown,
  input: LearningHelperInput,
): LearningHelperResponse;
export function parseStudentPageHelperResponse(
  value: unknown,
  input: LearningHelperInput,
): LearningHelperResponse {
  const invalid = (): never => {
    throw new StudentPageHelperError("response_invalid");
  };
  const row = object(value, [
    "requestId",
    "pageGeneration",
    "policyVersion",
    "answer",
    "source",
  ]);
  if (
    !row ||
    !text(row.requestId, 1, 128) ||
    row.pageGeneration !== input.pageGeneration ||
    !integer(row.policyVersion)
  )
    return invalid();
  const answer = object(row.answer, ["grounded", "supplement"]);
  const source = object(row.source, [
    ...selectors,
    referenceKey(input),
    "pageNumber",
    "title",
    "inputFingerprint",
  ]);
  if (
    !answer ||
    !text(answer.grounded, 1, 8000) ||
    !answer.grounded.trim() ||
    !text(answer.supplement, 0, 8000) ||
    !source ||
    !validSelectors(source) ||
    ![...selectors, referenceKey(input)].every(
      (key) =>
        source[key] === (input as unknown as Record<string, unknown>)[key],
    ) ||
    !integer(source.pageNumber) ||
    !text(source.title, 1, 16000) ||
    typeof source.inputFingerprint !== "string" ||
    !fingerprint.test(source.inputFingerprint)
  )
    return invalid();
  return value as LearningHelperResponse;
}

function parseError(value: unknown): StudentPageHelperErrorCode {
  const row = object(value, ["code", "message", "requestId"]);
  if (
    !row ||
    typeof row.code !== "string" ||
    !codes.includes(row.code as StudentPageHelperServerError["code"]) ||
    !text(row.message, 1, 256) ||
    !text(row.requestId, 1, 128)
  )
    return "response_invalid";
  // The server message and diagnostic reference are not user-facing content.
  return row.code as StudentPageHelperErrorCode;
}

async function boundedJson(response: Response, signal: AbortSignal) {
  if (
    !/^application\/json(?:\s*;|$)/iu.test(
      response.headers.get("content-type") ?? "",
    )
  )
    throw new StudentPageHelperError("response_invalid");
  const declared = response.headers.get("content-length");
  if (
    declared !== null &&
    (!/^\d+$/u.test(declared) || +declared > maxResponseBytes)
  )
    throw new StudentPageHelperError("response_invalid");
  if (!response.body) throw new StudentPageHelperError("response_invalid");
  const reader = response.body.getReader();
  const abort = () => void reader.cancel().catch(() => undefined);
  signal.addEventListener("abort", abort, { once: true });
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      signal.throwIfAborted();
      const part = await reader.read();
      signal.throwIfAborted();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > maxResponseBytes)
        throw new StudentPageHelperError("response_invalid");
      chunks.push(part.value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    try {
      return JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      ) as unknown;
    } catch {
      throw new StudentPageHelperError("response_invalid");
    }
  } finally {
    signal.removeEventListener("abort", abort);
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

/** One bounded POST, with optional same-page turns and no retry or persistent cache. */
export function answerStudentPageHelper(
  body: StudentPageHelperInput,
  csrfToken: string,
  options?: ApiClientOptions,
): Promise<StudentPageHelperResponse>;
export function answerStudentPageHelper(
  body: LearningHelperInput,
  csrfToken: string,
  options?: ApiClientOptions,
): Promise<LearningHelperResponse>;
export async function answerStudentPageHelper(
  body: LearningHelperInput,
  csrfToken: string,
  options: ApiClientOptions = {},
): Promise<LearningHelperResponse> {
  checkInput(body);
  const input = { ...body };
  if (!text(csrfToken, 1, 4096))
    throw new StudentPageHelperError("request_invalid");
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), studentPageHelperTimeoutMs);
  const signal = options.signal
    ? AbortSignal.any([options.signal, timeout.signal])
    : timeout.signal;
  try {
    signal.throwIfAborted();
    const response = await (options.fetch ?? globalThis.fetch)(
      `${(options.baseUrl ?? "/api").replace(/\/$/u, "")}/v1/student/${"historyId" in input ? "history-page-helper" : "page-helper"}/answer`,
      {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        redirect: "error",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify(input),
        signal,
      },
    );
    options.onResponse?.(response);
    const value = await boundedJson(response, signal);
    if (!response.ok) throw new StudentPageHelperError(parseError(value));
    return parseStudentPageHelperResponse(value, input);
  } catch (error) {
    if (signal.aborted)
      throw new StudentPageHelperError(
        options.signal?.aborted ? "cancelled" : "unavailable",
      );
    if (error instanceof StudentPageHelperError) throw error;
    throw new StudentPageHelperError("unavailable");
  } finally {
    clearTimeout(timer);
    timeout.abort();
  }
}
