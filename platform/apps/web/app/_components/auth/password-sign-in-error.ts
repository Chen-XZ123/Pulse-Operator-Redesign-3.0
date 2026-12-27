import { ApiClientError } from "@classroom-tool/api-client";
import type { MessageKey } from "../i18n/messages";

export type PasswordSignInStage = "bootstrap" | "login" | "verification";
const safeCodes = new Set([
  "invalid_credentials",
  "csrf_invalid",
  "rate_limited",
  "dependency_unavailable",
  "unauthenticated",
  "forbidden",
  "password_auth_unavailable",
  "request_invalid",
]);

/** Bounded metadata only; passwords and response bodies never belong to an error. */
export class PasswordSignInError extends Error {
  readonly status: number | undefined;
  readonly code: string | undefined;
  readonly uncertain: boolean;

  constructor(
    readonly stage: PasswordSignInStage,
    error: unknown,
    readonly retryAfterSeconds?: number,
    outcomeUnconfirmed = false,
  ) {
    super("Password sign-in could not be completed");
    this.name = "PasswordSignInError";
    this.status =
      error instanceof ApiClientError || error instanceof PasswordSignInError
        ? error.status
        : undefined;
    const code =
      error instanceof ApiClientError || error instanceof PasswordSignInError
        ? error.code
        : undefined;
    this.code = code && safeCodes.has(code) ? code : undefined;
    this.uncertain =
      outcomeUnconfirmed ||
      error instanceof TypeError ||
      (error instanceof PasswordSignInError && error.uncertain) ||
      (error instanceof DOMException &&
        ["AbortError", "TimeoutError"].includes(error.name));
  }
}

export function retryAfterSeconds(
  value: string | null,
  now = Date.now(),
): number | undefined {
  if (!value) return undefined;
  const seconds = /^\d+$/u.test(value.trim())
    ? Number(value.trim())
    : Math.ceil((Date.parse(value) - now) / 1000);
  return Number.isSafeInteger(seconds) &&
    seconds > 0 &&
    seconds <= Math.floor((Number.MAX_SAFE_INTEGER - now) / 1000)
    ? seconds
    : undefined;
}

export function passwordSignInMessage(error: unknown): MessageKey {
  if (!(error instanceof PasswordSignInError)) return "auth.signInFailure";
  if (error.stage === "verification") return "auth.sessionVerificationFailure";
  if (error.status === 429) return "auth.signInRateLimited";
  if (error.stage === "login" && error.code === "invalid_credentials")
    return "auth.invalidCredentials";
  if (error.code === "csrf_invalid") return "auth.signInRequestExpired";
  if (error.status !== undefined && error.status >= 500)
    return "auth.signInDependencyFailure";
  if (error.uncertain) return "auth.signInNetworkFailure";
  return "auth.signInFailure";
}

export function needsPasswordSessionRecovery(error: unknown): boolean {
  return (
    error instanceof PasswordSignInError &&
    (error.stage === "verification" ||
      (error.stage === "login" && error.uncertain))
  );
}
