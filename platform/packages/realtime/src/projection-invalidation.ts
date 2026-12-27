export interface ProjectionScopeV1 {
  readonly course_reference: string;
  readonly session_reference: string | null;
  readonly projection: string;
}

export interface ProjectionInvalidationV1 {
  readonly schema_version: 1;
  readonly event_id: string;
  readonly scope: Readonly<ProjectionScopeV1>;
  readonly version: number;
}

export type ProjectionInvalidationErrorCode =
  | "projection_invalidation_invalid"
  | "unsupported_projection_invalidation_schema";

export class ProjectionInvalidationError extends Error {
  readonly code: ProjectionInvalidationErrorCode;

  constructor(code: ProjectionInvalidationErrorCode) {
    super("Projection invalidation is invalid");
    this.name = "ProjectionInvalidationError";
    this.code = code;
  }
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
// Course stable keys are namespaced opaque references (for example
// `ct-s02-minimal-v1:course-a`). A colon is data here, not a URL delimiter;
// retain the same bounded grammar on the browser decoder as the outbox writer.
const OPAQUE_REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._~:-]{0,127}$/u;
// Projection namespaces may be hierarchical (for example the frozen
// `speed-networking.teacher-a1.v1`) while every segment remains bounded and
// lowercase. The total bound also keeps decoder work predictable for untrusted
// SSE payloads.
const PROJECTION =
  /^[a-z][a-z0-9-]{0,63}(?:\.[a-z][a-z0-9-]{0,63})*\.v[1-9][0-9]*$/u;
const MAX_PROJECTION_LENGTH = 255;
const SCOPE_KEYS = [
  "course_reference",
  "session_reference",
  "projection",
] as const;
const INVALIDATION_KEYS = [
  "schema_version",
  "event_id",
  "scope",
  "version",
] as const;

export function decodeProjectionScopeV1(
  value: unknown,
): Readonly<ProjectionScopeV1> {
  if (!isRecord(value) || !hasExactKeys(value, SCOPE_KEYS)) invalid();
  if (
    !opaqueReference(value.course_reference) ||
    (value.session_reference !== null &&
      !opaqueReference(value.session_reference)) ||
    !projectionName(value.projection)
  ) {
    invalid();
  }
  return Object.freeze({
    course_reference: value.course_reference,
    session_reference: value.session_reference,
    projection: value.projection,
  });
}

export function encodeProjectionScopeV1(value: unknown): string {
  const scope = decodeProjectionScopeV1(value);
  return JSON.stringify({
    course_reference: scope.course_reference,
    session_reference: scope.session_reference,
    projection: scope.projection,
  });
}

export function decodeProjectionInvalidationV1(
  value: unknown,
): Readonly<ProjectionInvalidationV1> {
  const parsed = typeof value === "string" ? parseJson(value) : value;
  if (!isRecord(parsed) || !hasExactKeys(parsed, INVALIDATION_KEYS)) invalid();
  if (parsed.schema_version !== 1) {
    if (typeof parsed.schema_version === "number") unsupported();
    invalid();
  }
  if (!uuid(parsed.event_id) || !positiveVersion(parsed.version)) invalid();
  const scope = decodeProjectionScopeV1(parsed.scope);
  return Object.freeze({
    schema_version: 1,
    event_id: parsed.event_id,
    scope,
    version: parsed.version,
  });
}

export function encodeProjectionInvalidationV1(value: unknown): string {
  const invalidation = decodeProjectionInvalidationV1(value);
  return JSON.stringify({
    schema_version: 1,
    event_id: invalidation.event_id,
    scope: {
      course_reference: invalidation.scope.course_reference,
      session_reference: invalidation.scope.session_reference,
      projection: invalidation.scope.projection,
    },
    version: invalidation.version,
  });
}

export function projectionScopeKey(scope: ProjectionScopeV1): string {
  return encodeProjectionScopeV1(scope);
}

export function projectionScopesEqual(
  left: ProjectionScopeV1,
  right: ProjectionScopeV1,
): boolean {
  return projectionScopeKey(left) === projectionScopeKey(right);
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return invalid();
  }
}

function hasExactKeys(
  value: Readonly<Record<string, unknown>>,
  expected: readonly string[],
): boolean {
  const keys = Object.keys(value).sort();
  return (
    keys.length === expected.length &&
    keys.every((key, index) => key === [...expected].sort()[index])
  );
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function opaqueReference(value: unknown): value is string {
  return typeof value === "string" && OPAQUE_REFERENCE.test(value);
}

function projectionName(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_PROJECTION_LENGTH &&
    PROJECTION.test(value)
  );
}

function positiveVersion(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 1 &&
    value <= 2_147_483_647
  );
}

function uuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

function invalid(): never {
  throw new ProjectionInvalidationError("projection_invalidation_invalid");
}

function unsupported(): never {
  throw new ProjectionInvalidationError(
    "unsupported_projection_invalidation_schema",
  );
}
