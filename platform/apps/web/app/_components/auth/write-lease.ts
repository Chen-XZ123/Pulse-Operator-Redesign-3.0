import {
  ApiClientError,
  getSessionWriteContext,
  type SessionView,
} from "@classroom-tool/api-client";
import { subscribeAnonymousInvalidation } from "../../../lib/anonymous/session-vault";

export interface SessionWriteLease {
  readonly accountId: string;
  readonly csrfToken: string;
  readonly generation: number;
  readonly id: string;
  readonly signal: AbortSignal;
}
const baseUrl = process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim();
let current: SessionWriteLease | undefined;
const sessions = new WeakMap<SessionView, SessionWriteLease>();
let verificationAvailable = false;
let controller: AbortController | undefined;
let generation = 0;
let request = 0;
let subscribed = false;

export function invalidateSessionWriteLease(): void {
  generation++;
  request++;
  controller?.abort();
  current = undefined;
  verificationAvailable = false;
}
function listen(): void {
  if (subscribed || typeof window === "undefined") return;
  subscribed = true;
  subscribeAnonymousInvalidation(invalidateSessionWriteLease);
}
export function currentSessionWriteLease(): SessionWriteLease | undefined {
  listen();
  return current;
}
export function assertSessionWriteLease(
  lease: SessionWriteLease | undefined,
  accountId?: string,
): SessionWriteLease {
  listen();
  if (
    !lease ||
    lease !== current ||
    lease.signal.aborted ||
    (accountId !== undefined && lease.accountId !== accountId)
  )
    throw new ApiClientError("sessionWriteLease", 401, "unauthenticated");
  if (!verificationAvailable)
    throw new TypeError(
      "Session write verification is temporarily unavailable",
    );
  return lease;
}
/** The response itself pairs identity with CSRF. No document.cookie read can grant writes. */
export async function refreshSessionWriteLease(
  signal?: AbortSignal,
): Promise<SessionView> {
  listen();
  const ticket = ++request;
  const boundary = generation;
  try {
    const paired = await getSessionWriteContext({
      ...(baseUrl ? { baseUrl } : {}),
      signal: AbortSignal.any([
        AbortSignal.timeout(10000),
        ...(signal ? [signal] : []),
      ]),
    });
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(paired.csrf_token),
    );
    const sessionId = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    if (ticket !== request || boundary !== generation)
      throw new TypeError("Session write verification was superseded");
    if (
      !current ||
      current.accountId !== paired.session.account_id ||
      current.csrfToken !== paired.csrf_token
    ) {
      controller?.abort();
      controller = new AbortController();
      generation++;
      current = Object.freeze({
        accountId: paired.session.account_id,
        csrfToken: paired.csrf_token,
        generation,
        id: sessionId,
        signal: controller.signal,
      });
    }
    verificationAvailable = true;
    sessions.set(paired.session, current);
    return paired.session;
  } catch (error) {
    if (ticket === request) verificationAvailable = false;
    if (
      ticket === request &&
      error instanceof ApiClientError &&
      [401, 403].includes(error.status)
    )
      invalidateSessionWriteLease();
    throw error;
  }
}
export function sessionWriteLeaseFor(
  session: SessionView,
): SessionWriteLease | undefined {
  return sessions.get(session);
}

/** Final transport fence and cancellation after a component has captured its lease. */
export const sessionWriteFetch: typeof fetch = async (input, init) => {
  const request = new Request(input, init);
  const token = request.headers.get("x-csrf-token");
  if (!token) return fetch(request);
  const lease = assertSessionWriteLease(current);
  if (token !== lease.csrfToken)
    throw new ApiClientError("sessionWriteLease", 401, "unauthenticated");
  return fetch(
    new Request(request, {
      signal: AbortSignal.any([request.signal, lease.signal]),
    }),
  );
};
