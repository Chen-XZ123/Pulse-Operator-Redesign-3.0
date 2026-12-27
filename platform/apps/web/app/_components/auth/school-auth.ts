import type {
  AuthenticationMethod,
  SessionView,
  IaaaCallbackErrorCode,
} from "@classroom-tool/api-client";
import type { MessageKey } from "../i18n/messages";

const messages: Record<IaaaCallbackErrorCode, MessageKey> = {
  iaaa_unavailable: "auth.schoolUnavailable",
  iaaa_invalid_request: "auth.schoolFlowFailure",
  iaaa_flow_invalid: "auth.schoolFlowFailure",
  iaaa_authentication_failed: "auth.schoolAuthenticationFailure",
  iaaa_identity_rejected: "auth.schoolIdentityRejected",
  iaaa_dependency_unavailable: "auth.schoolDependencyFailure",
};

export function iaaaErrorMessageKey(code: string | undefined): MessageKey {
  return code && Object.hasOwn(messages, code)
    ? messages[code as IaaaCallbackErrorCode]
    : "auth.schoolAuthenticationFailure";
}

export function isFormalAuthenticationMethod(
  method: AuthenticationMethod["method"],
): boolean {
  return method === "iaaa" || method === "password" || method === "dual";
}

export function hasPasswordAuthentication(
  authentication: AuthenticationMethod,
): boolean {
  return (
    authentication.method === "password" ||
    (authentication.method === "dual" && authentication.password_available)
  );
}

export function schoolAuthentication(
  authentication: AuthenticationMethod,
):
  | { readonly source: "mock" | "school"; readonly available: boolean }
  | undefined {
  if (authentication.method === "iaaa") return authentication;
  if (authentication.method === "dual")
    return {
      source: authentication.source,
      available: authentication.iaaa_available,
    };
  return undefined;
}

export function canChangePersonalPassword(
  authentication: AuthenticationMethod,
  session: SessionView,
): boolean {
  return (
    hasPasswordAuthentication(authentication) &&
    (session.password_available ?? authentication.method === "password")
  );
}
