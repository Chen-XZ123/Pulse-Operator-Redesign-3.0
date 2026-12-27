import type { components } from "./generated/schema.js";
import {
  ApiClientError,
  type ApiClientOptions,
} from "@classroom-tool/api-client";
type Schemas = components["schemas"];
export type AfterClassSnapshot = Schemas["AfterClassDiscussionSnapshot"];
export type DiscussionContent = Schemas["AfterClassDiscussionThreadContent"];
export type DiscussionModerationContent =
  Schemas["AfterClassDiscussionModerationContent"];
export type DiscussionSummary = Schemas["DiscussionUiSummary"];
export type DiscussionCandidate = Schemas["DiscussionModeratorCandidate"];
export type DiscussionGrantSummary = Schemas["DiscussionGrantSummary"];
export type DiscussionIdentity = Schemas["AfterClassDiscussionIdentity"];
export type DiscussionRevision = Schemas["AfterClassDiscussionRevision"];
export type DiscussionAudit = Schemas["AfterClassDiscussionAudit"];
export type DiscussionActivity = Schemas["AfterClassDiscussionActivity"];
export interface DiscussionPage<T> {
  items: T[];
  total: number;
  next_cursor: string | null;
}
export type DiscussionCreateContent =
  Schemas["AfterClassDiscussionCreateContent"];
export type DiscussionEdit = Schemas["AfterClassDiscussionEdit"];
export type DiscussionWritePayload =
  | DiscussionCreateContent
  | DiscussionEdit
  | Schemas["AfterClassDiscussionWithdraw"]
  | Schemas["AfterClassDiscussionAccept"]
  | Schemas["AfterClassDiscussionState"]
  | Schemas["AfterClassDiscussionSetGrant"]
  | Schemas["AfterClassDiscussionModerate"]
  | Schemas["AfterClassDiscussionCreate"];
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
export function discussionPath(activity: string, suffix = "") {
  if (!uuid.test(activity)) throw new Error("Invalid activity");
  return `/v1/after-class-discussions/${activity}${suffix}`;
}
/** Transport only: callers must supply a verified session lease for writes. */
export async function discussionRequest<T>(
  path: string,
  options: ApiClientOptions = {},
  command?: { payload: DiscussionWritePayload; key: string; csrfToken: string },
): Promise<T> {
  const base = options.baseUrl ?? "/api";
  const url =
    typeof window === "undefined"
      ? base + path
      : new URL(base + path, window.location.origin).href;
  const response = await (options.fetch ?? fetch)(url, {
    method: command ? "POST" : "GET",
    credentials: "include",
    cache: "no-store",
    ...(options.signal ? { signal: options.signal } : {}),
    headers: command
      ? {
          "Content-Type": "application/json",
          "X-CSRF-Token": command.csrfToken,
          "Idempotency-Key": command.key,
        }
      : {},
    ...(command ? { body: JSON.stringify(command.payload) } : {}),
  });
  options.onResponse?.(response);
  const body: unknown = await response.json();
  if (!response.ok)
    throw new ApiClientError(
      "afterClassDiscussion",
      response.status,
      body && typeof body === "object" && "code" in body
        ? String(body.code)
        : undefined,
    );
  return body as T;
}
export function discussionPagePath(
  path: string,
  cursor?: string | null,
  query: Record<string, string> = {},
) {
  const params = new URLSearchParams({
    ...query,
    limit: "50",
    ...(cursor ? { cursor } : {}),
  });
  return path + "?" + params.toString();
}
