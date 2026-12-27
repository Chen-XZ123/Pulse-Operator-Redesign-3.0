import { ApiClientError } from "@classroom-tool/api-client";
import { RecoveryStorageUnavailableError } from "../_components/auth/session-client";

export type SurveyLibraryOperation =
  | { kind: "archive"; id: string; archived: boolean }
  | { kind: "copy"; id: string; title: string; version: number }
  | { kind: "delete"; id: string; version: number };

/** A failed enumeration is not evidence that an already sent write was rejected. */
export function retainSurveyRecovery({
  error,
  hasStoredRecord,
  recovering,
  dispatched,
}: {
  error: unknown;
  hasStoredRecord: boolean;
  recovering: boolean;
  dispatched: boolean;
}) {
  if (
    error instanceof RecoveryStorageUnavailableError &&
    !recovering &&
    !dispatched
  )
    return false;
  if (hasStoredRecord) return true;
  if (
    error instanceof ApiClientError &&
    error.status >= 400 &&
    error.status < 500 &&
    ![401, 403].includes(error.status)
  )
    return false;
  return dispatched || recovering;
}

/** Match the existing operator-client serialization, including property order. */
export function surveyLibraryOperationPayload(
  operation: SurveyLibraryOperation,
) {
  if (operation.kind === "archive") return { archived: operation.archived };
  if (operation.kind === "copy")
    return {
      destination_title: operation.title,
      source_expected_version: operation.version,
    };
  return {
    survey_definition_id: operation.id,
    expected_version: operation.version,
    confirmed: true as const,
  };
}

/** A saved payload wins over a new local edit that collided with its slot. */
export function originalSurveyLibraryOperation(
  operation: SurveyLibraryOperation,
  payload: unknown,
): SurveyLibraryOperation | undefined {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return;
  const value = payload as Record<string, unknown>;
  if (operation.kind === "archive")
    return typeof value.archived === "boolean"
      ? { ...operation, archived: value.archived }
      : undefined;
  const version =
    operation.kind === "copy"
      ? value.source_expected_version
      : value.expected_version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1)
    return;
  if (operation.kind === "copy")
    return typeof value.destination_title === "string"
      ? { ...operation, title: value.destination_title, version }
      : undefined;
  return value.survey_definition_id === operation.id && value.confirmed === true
    ? { ...operation, version }
    : undefined;
}
