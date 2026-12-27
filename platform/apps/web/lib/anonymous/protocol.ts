import * as rsa from "../../public/vendor/anonymous-rsabssa-0.4.6.js";
import type { AnonymousVaultAccess } from "./session-vault";

export interface AnonymousScope {
  recovery_mode?: "legacy" | "account";
  scope_id: string;
  key_id: string;
  capability_epoch: string;
  configuration_digest: string;
  public_key_pem: string;
  purpose: "survey-response-v1";
  state: "ready" | "open" | "locked" | "closed";
  closes_at: string | null;
  activity_paused?: boolean;
  configuration: { title: string; questions: unknown[] };
}
interface PendingAnswer {
  attempt_id: string;
  expected_version: number;
  answers: Record<string, unknown>;
}
export interface AnonymousSavedCapability {
  format: 1;
  scope_id: string;
  key_id: string;
  capability_epoch: string;
  configuration_digest: string;
  prepared_message: string;
  issuance_attempt?: string;
  blinded_request?: string;
  inverse?: string;
  managed?: true;
  signature?: string;
  claim_started: boolean;
  imported?: true;
  pending?: PendingAnswer;
}
export interface AnonymousOwnAnswer {
  status: "ok";
  state: AnonymousScope["state"];
  version: number;
  answers: Record<string, unknown> | null;
}
export class AnonymousProtocolError extends Error {
  constructor(
    public readonly code:
      | "invalid_request"
      | "rejected"
      | "unavailable"
      | "closed"
      | "conflict"
      | "invalid_answer"
      | "invalid_capability"
      | "attempt_reused"
      | "recovery_invalid",
  ) {
    super(code);
  }
}
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function encodeBytes(value: Uint8Array): string {
  return btoa(String.fromCharCode(...value))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
export function decodeBytes(
  value: string,
  length?: number,
): Uint8Array<ArrayBuffer> {
  if (
    typeof value !== "string" ||
    value.length > 16384 ||
    !/^[A-Za-z0-9_-]+$/.test(value)
  )
    throw new AnonymousProtocolError("recovery_invalid");
  const bytes = Uint8Array.from(
    atob(value.replaceAll("-", "+").replaceAll("_", "/")),
    (character) => character.charCodeAt(0),
  );
  if (
    encodeBytes(bytes) !== value ||
    (length !== undefined && bytes.length !== length)
  )
    throw new AnonymousProtocolError("recovery_invalid");
  return bytes;
}
/** Shared versioned wire format, checked against the server encoder in browser tests. */
export function encodeCapabilityMessage(
  scope: AnonymousScope,
  secret: Uint8Array,
): Uint8Array {
  const text = new TextEncoder();
  const id = (value: string) => {
    if (!uuid.test(value)) throw new AnonymousProtocolError("recovery_invalid");
    return Uint8Array.from(value.replaceAll("-", "").match(/../g)!, (byte) =>
      Number.parseInt(byte, 16),
    );
  };
  if (scope.purpose !== "survey-response-v1" || secret.length !== 32)
    throw new AnonymousProtocolError("recovery_invalid");
  const fields = [
    text.encode("ct-anonymous-survey-capability-v1"),
    id(scope.scope_id),
    decodeBytes(scope.configuration_digest, 48),
    text.encode(scope.purpose),
    id(scope.key_id),
    id(scope.capability_epoch),
    secret,
  ];
  const value = new Uint8Array(
    fields.reduce((n, field) => n + 4 + field.length, 0),
  );
  const view = new DataView(value.buffer);
  let offset = 0;
  for (const field of fields) {
    view.setUint32(offset, field.length, false);
    offset += 4;
    value.set(field, offset);
    offset += field.length;
  }
  return value;
}
async function key(scope: AnonymousScope): Promise<CryptoKey> {
  const pem = scope.public_key_pem.replace(
    /-----(BEGIN|END) PUBLIC KEY-----|\s/g,
    "",
  );
  const der = Uint8Array.from(atob(pem), (value) => value.charCodeAt(0));
  return crypto.subtle.importKey(
    "spki",
    der,
    { name: "RSA-PSS", hash: "SHA-384" },
    true,
    ["verify"],
  );
}
async function request<T>(
  path: string,
  signal: AbortSignal,
  body?: object,
  csrf?: string,
): Promise<T> {
  // No shared API client/interceptor: Content never receives cookies, CSRF, IDs, or trace metadata.
  const response = await fetch(`/api/v1/${path}`, {
    method: body ? "POST" : "GET",
    credentials: csrf === undefined ? "omit" : "same-origin",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    redirect: "error",
    signal,
    headers: body
      ? {
          "content-type": "application/json",
          ...(csrf === undefined ? {} : { "x-csrf-token": csrf }),
        }
      : {},
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const value: unknown = await response.json();
  if (!response.ok) {
    const code =
      value && typeof value === "object" && "status" in value
        ? value.status
        : "unavailable";
    const allowed = [
      "invalid_request",
      "rejected",
      "unavailable",
      "closed",
      "conflict",
      "invalid_answer",
      "invalid_capability",
      "attempt_reused",
    ] as const;
    throw new AnonymousProtocolError(
      allowed.find((item) => item === code) ?? "unavailable",
    );
  }
  return value as T;
}
export function loadAnonymousScope(
  scopeId: string,
  signal: AbortSignal,
): Promise<AnonymousScope> {
  if (!uuid.test(scopeId)) throw new AnonymousProtocolError("invalid_request");
  return request(`anonymous/scopes/${scopeId}`, signal);
}
export async function validateCapability(
  scope: AnonymousScope,
  record: AnonymousSavedCapability,
): Promise<void> {
  if (
    record.format !== 1 ||
    record.scope_id !== scope.scope_id ||
    record.key_id !== scope.key_id ||
    record.capability_epoch !== scope.capability_epoch ||
    record.configuration_digest !== scope.configuration_digest
  )
    throw new AnonymousProtocolError("recovery_invalid");
  const prepared = decodeBytes(record.prepared_message);
  const message = encodeCapabilityMessage(scope, prepared.slice(-32));
  if (
    prepared.length !== message.length + 32 ||
    !message.every((byte, i) => prepared[i + 32] === byte)
  )
    throw new AnonymousProtocolError("recovery_invalid");
  if (!record.managed) {
    decodeBytes(record.issuance_attempt ?? "", 32);
    decodeBytes(record.blinded_request ?? "", 512);
    decodeBytes(record.inverse ?? "", 512);
  } else if (!record.signature)
    throw new AnonymousProtocolError("invalid_capability");
  if (
    record.signature &&
    !(await rsa.verify(
      await key(scope),
      decodeBytes(record.signature, 512),
      prepared,
    ))
  )
    throw new AnonymousProtocolError("recovery_invalid");
}
export async function createCapability(scope: AnonymousScope): Promise<
  AnonymousSavedCapability & {
    issuance_attempt: string;
    blinded_request: string;
    inverse: string;
  }
> {
  const prepared = rsa.prepare(
    encodeCapabilityMessage(scope, crypto.getRandomValues(new Uint8Array(32))),
  );
  const { blindedMsg, inv } = await rsa.blind(await key(scope), prepared);
  return {
    format: 1,
    scope_id: scope.scope_id,
    key_id: scope.key_id,
    capability_epoch: scope.capability_epoch,
    configuration_digest: scope.configuration_digest,
    prepared_message: encodeBytes(prepared),
    blinded_request: encodeBytes(blindedMsg),
    inverse: encodeBytes(inv),
    issuance_attempt: encodeBytes(crypto.getRandomValues(new Uint8Array(32))),
    claim_started: false,
  };
}
export async function obtainCapability(
  vault: AnonymousVaultAccess<AnonymousSavedCapability>,
  scope: AnonymousScope,
  csrf?: string,
): Promise<AnonymousSavedCapability> {
  let record = await vault.load();
  if (!record) {
    if (!vault.authenticated || !csrf)
      throw new AnonymousProtocolError("rejected");
    if (scope.recovery_mode === "account") {
      record = await request<AnonymousSavedCapability>(
        `student/anonymous-scopes/${scope.scope_id}/account-capability`,
        vault.signal,
        {},
        csrf,
      );
    } else {
      if (scope.state !== "open") throw new AnonymousProtocolError("rejected");
      record = await createCapability(scope);
    }
    await validateCapability(scope, record);
    await vault.save(record);
  }
  await validateCapability(scope, record);
  if (record.signature) return record;
  const first = !record.claim_started && !record.imported;
  record = { ...record, claim_started: true };
  await vault.save(record);
  const body = {
    issuance_attempt: record.issuance_attempt,
    blinded_request: record.blinded_request,
  };
  let issued: { status: "issued"; blind_signature: string } | undefined;
  if (!first) {
    try {
      issued = await request(
        `anonymous/scopes/${scope.scope_id}/issued-replay`,
        vault.signal,
        body,
      );
    } catch (error) {
      if (
        !(error instanceof AnonymousProtocolError) ||
        error.code !== "rejected"
      )
        throw error;
    }
  }
  if (!issued) {
    if (!vault.authenticated || !csrf)
      throw new AnonymousProtocolError("rejected");
    issued = await request(
      // A locally created tuple may never have reached the issuer. Retrying
      // that exact tuple through claims is safe while open: the server still
      // reauthorizes current eligibility and rejects any different tuple.
      // Imported records and closed scopes can only resume an existing claim.
      `student/anonymous-scopes/${scope.scope_id}/claims${!record.imported && scope.state === "open" ? "" : "/resume"}`,
      vault.signal,
      body,
      csrf,
    );
  }
  const signature = await rsa.finalize(
    await key(scope),
    decodeBytes(record.prepared_message),
    decodeBytes(issued!.blind_signature, 512),
    decodeBytes(record.inverse ?? "", 512),
  );
  record = { ...record, signature: encodeBytes(signature) };
  await validateCapability(scope, record);
  await vault.save(record);
  return record;
}
function credential(record: AnonymousSavedCapability) {
  if (!record.signature) throw new AnonymousProtocolError("invalid_capability");
  return {
    prepared_message: record.prepared_message,
    signature: record.signature,
  };
}
export function readOwnAnonymousAnswer(
  record: AnonymousSavedCapability,
  signal: AbortSignal,
): Promise<AnonymousOwnAnswer> {
  return request(
    `anonymous/scopes/${record.scope_id}/answer/read`,
    signal,
    credential(record),
  );
}
export async function sendAnonymousAnswer(
  vault: AnonymousVaultAccess<AnonymousSavedCapability>,
  record: AnonymousSavedCapability,
  answers?: Record<string, unknown>,
  version?: number,
): Promise<AnonymousSavedCapability> {
  if (!record.pending) {
    if (!answers || version === undefined) return record;
    record = {
      ...record,
      pending: {
        attempt_id: crypto.randomUUID(),
        expected_version: version,
        answers: structuredClone(answers),
      },
    };
    await vault.save(record);
  }
  try {
    await request(`anonymous/scopes/${record.scope_id}/answer`, vault.signal, {
      ...credential(record),
      ...record.pending,
    });
  } catch (error) {
    if (
      error instanceof AnonymousProtocolError &&
      ["closed", "conflict", "invalid_answer"].includes(error.code)
    ) {
      const settled = { ...record };
      delete settled.pending;
      await vault.save(settled);
    }
    throw error;
  }
  const settled = { ...record };
  delete settled.pending;
  await vault.save(settled);
  return settled;
}
export async function exportRecoveryCode(
  record: AnonymousSavedCapability,
): Promise<string> {
  if (record.managed) throw new AnonymousProtocolError("rejected");
  // Explicit projection: never serialize local account slots, drafts, answers, or mutation attempts.
  const payload = {
    format: record.format,
    scope_id: record.scope_id,
    key_id: record.key_id,
    capability_epoch: record.capability_epoch,
    configuration_digest: record.configuration_digest,
    prepared_message: record.prepared_message,
    issuance_attempt: record.issuance_attempt,
    blinded_request: record.blinded_request,
    inverse: record.inverse,
    ...(record.signature ? { signature: record.signature } : {}),
    claim_started: record.claim_started,
  };
  const raw = new TextEncoder().encode(JSON.stringify(payload));
  const checksum = new Uint8Array(
    await crypto.subtle.digest("SHA-384", raw),
  ).slice(0, 16);
  return `CTAN1.${encodeBytes(raw)}.${encodeBytes(checksum)}`;
}
export async function importRecoveryCode(
  scope: AnonymousScope,
  code: string,
): Promise<AnonymousSavedCapability> {
  try {
    if (code.length > 16384) throw new Error();
    const parts = code.trim().split(".");
    if (parts.length !== 3 || parts[0] !== "CTAN1") throw new Error();
    const raw = decodeBytes(parts[1]!);
    const expected = new Uint8Array(
      await crypto.subtle.digest("SHA-384", raw),
    ).slice(0, 16);
    if (encodeBytes(expected) !== parts[2]) throw new Error();
    const parsed = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(raw),
    ) as AnonymousSavedCapability;
    const keys = [
      "format",
      "scope_id",
      "key_id",
      "capability_epoch",
      "configuration_digest",
      "prepared_message",
      "issuance_attempt",
      "blinded_request",
      "inverse",
      "signature",
      "claim_started",
    ];
    if (
      !parsed ||
      typeof parsed !== "object" ||
      Object.keys(parsed).some((item) => !keys.includes(item)) ||
      typeof parsed.claim_started !== "boolean"
    )
      throw new Error();
    const record: AnonymousSavedCapability = { ...parsed, imported: true };
    await validateCapability(scope, record);
    return record;
  } catch {
    throw new AnonymousProtocolError("recovery_invalid");
  }
}
