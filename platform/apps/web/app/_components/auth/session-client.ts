import {
  assertSessionWriteLease,
  refreshSessionWriteLease,
  type SessionWriteLease,
} from "./write-lease";
import { withAnonymousSessionBoundary } from "../../../lib/anonymous/session-vault";
import { afterSessionBoundary } from "../../../lib/anonymous/session-vault";
import {
  PasswordSignInError,
  retryAfterSeconds,
} from "./password-sign-in-error";
import {
  ApiClientError,
  createSyntheticSession,
  createPasswordSession,
  getAuthenticationMethod,
  iaaaAuthenticationStartUrl,
  type AuthenticationMethod,
  getPasswordAuthCsrf,
  getPasswordChangeStatus,
  getPasswordChangeWriteContext,
  completeInitialPasswordChange,
  changeAccountPassword,
  type PasswordSessionResult,
  deleteSession,
  getAuthCsrf,
  getSession,
  type SessionView,
} from "@classroom-tool/api-client";

const injectedBaseUrl =
  process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim();
const clientOptions = injectedBaseUrl ? { baseUrl: injectedBaseUrl } : {};

export type StoredIdempotentCommand = {
  readonly idempotencyKey: string;
  readonly payload: unknown;
  readonly storageKey: string;
  readonly ownerAccount?: string | undefined;
  readonly leaseId?: string | undefined;
};

export class StoredCommandConflictError extends Error {
  readonly code = "stored_command_pending";

  constructor(readonly storageKey: string) {
    super("An unresolved command already owns this scope");
    this.name = "StoredCommandConflictError";
  }
}

export class RecoveryStorageUnavailableError extends Error {
  readonly code = "recovery_storage_unavailable";

  constructor(readonly storageKey: string) {
    super(
      "Recovery storage could not retain the original request. This attempt was not sent.",
    );
    this.name = "RecoveryStorageUnavailableError";
  }
}

export type StoredCommandOptions = {
  readonly requireRecoveryStorage?: boolean;
  readonly requireExistingRecord?: boolean;
};

export async function loadCurrentSession(
  signal?: AbortSignal,
): Promise<SessionView> {
  return refreshSessionWriteLease(signal);
}

async function signInWithSyntheticIdentityRequest(
  loginId: string,
  pin: string,
): Promise<SessionView> {
  const request = { login_id: loginId, pin };
  const idempotencyKey = crypto.randomUUID();
  const bootstrap = await getAuthCsrf(clientOptions);
  try {
    return await createSyntheticSession(
      request,
      bootstrap.csrf_token,
      idempotencyKey,
      clientOptions,
    );
  } catch (firstError) {
    if (!(firstError instanceof TypeError)) throw firstError;
    const retryBootstrap = await getAuthCsrf(clientOptions);
    return createSyntheticSession(
      request,
      retryBootstrap.csrf_token,
      idempotencyKey,
      clientOptions,
    );
  }
}

async function signOutCurrentSessionRequest(csrfToken: string): Promise<void> {
  await deleteSession(csrfToken, clientOptions);
}

export function loadAuthenticationMethod(): Promise<AuthenticationMethod> {
  return getAuthenticationMethod(clientOptions);
}

export function schoolSignInReturnPath(location: {
  readonly pathname: string;
  readonly search: string;
}): string {
  const query = new URLSearchParams(location.search);
  for (const key of ["auth_error", "token", "state"]) query.delete(key);
  return `${location.pathname}${query.size ? `?${query}` : ""}`;
}

export async function signInWithSchoolIdentity(): Promise<void> {
  const target = iaaaAuthenticationStartUrl(
    schoolSignInReturnPath(window.location),
    clientOptions,
  );
  await withAnonymousSessionBoundary(() => {
    window.location.assign(target);
    // Hold the mutation boundary until navigation unloads this document.
    // Its durable transition is settled by the next verified vault probe.
    return new Promise<void>(() => undefined);
  }, probeAnonymousSession);
}

async function signInWithPasswordRequest(
  loginId: string,
  password: string,
): Promise<PasswordSessionResult> {
  const key = crypto.randomUUID();
  let retryAfter: number | undefined;
  let passwordResponseAccepted = false;
  const options = {
    ...clientOptions,
    onResponse: (response: Response) => {
      retryAfter = retryAfterSeconds(response.headers.get("retry-after"));
    },
  };
  const bootstrap = async () => {
    try {
      return await getPasswordAuthCsrf(options);
    } catch (error) {
      throw new PasswordSignInError("bootstrap", error, retryAfter);
    }
  };
  const initial = await bootstrap();
  const loginOptions = {
    ...options,
    onResponse: (response: Response) => {
      options.onResponse(response);
      passwordResponseAccepted = response.status === 201;
    },
  };
  try {
    return await createPasswordSession(
      { login_id: loginId, password },
      initial.csrf_token,
      key,
      loginOptions,
    );
  } catch (error) {
    // Even an unreadable 201 body may have created the session. Verify it with GET.
    if (passwordResponseAccepted)
      throw new PasswordSignInError("verification", error);
    if (!(error instanceof TypeError))
      throw new PasswordSignInError("login", error, retryAfter);
    // An uncertain POST may already have committed: retain its exact key/body.
    try {
      const retry = await bootstrap();
      return await createPasswordSession(
        { login_id: loginId, password },
        retry.csrf_token,
        key,
        loginOptions,
      );
    } catch (retryError) {
      // Even a failed retry bootstrap cannot establish the first POST's outcome.
      throw new PasswordSignInError(
        passwordResponseAccepted ? "verification" : "login",
        retryError,
        retryAfter,
        true,
      );
    }
  }
}

export function loadPasswordChangeStatus(): Promise<boolean> {
  return getPasswordChangeStatus(clientOptions);
}

function setInitialPersonalPasswordRequest(
  csrfToken: string,
  password: string,
): Promise<void> {
  return completeInitialPasswordChange(password, csrfToken, clientOptions);
}

function changePersonalPasswordRequest(
  csrfToken: string,
  currentPassword: string,
  password: string,
): Promise<void> {
  return changeAccountPassword(
    currentPassword,
    password,
    csrfToken,
    clientOptions,
  );
}

export function readSessionCsrfToken(
  writeLease: SessionWriteLease | undefined,
): string {
  return assertSessionWriteLease(writeLease).csrfToken;
}

export async function runStoredIdempotentCommand<T>(
  writeLease: SessionWriteLease | undefined,
  storageKey: string,
  payload: unknown,
  action: (csrfToken: string, idempotencyKey: string) => Promise<T>,
  reconcile?: () => Promise<unknown>,
  options?: StoredCommandOptions,
): Promise<T> {
  const lease = assertSessionWriteLease(writeLease);
  const serialized = JSON.stringify(payload);
  const requiresStorage = !!(
    options?.requireRecoveryStorage || options?.requireExistingRecord
  );
  const saved = requiresStorage
    ? readRequiredStoredRecord(storageKey)
    : readStoredRecord(storageKey);
  if (options?.requireExistingRecord && !saved)
    throw new RecoveryStorageUnavailableError(storageKey);
  const crossesSession = !!saved && saved.leaseId !== lease.id;
  if (
    saved &&
    (saved.serializedPayload !== serialized ||
      saved.ownerAccount !== lease.accountId)
  )
    throw new StoredCommandConflictError(storageKey);
  if (crossesSession) {
    if (!reconcile) throw new StoredCommandConflictError(storageKey);
    await reconcile();
    assertSessionWriteLease(writeLease, saved.ownerAccount);
    const current = requiresStorage
      ? readRequiredStoredRecord(storageKey)
      : readStoredRecord(storageKey);
    if (
      !current ||
      current.idempotencyKey !== saved.idempotencyKey ||
      current.serializedPayload !== saved.serializedPayload ||
      current.ownerAccount !== saved.ownerAccount ||
      (requiresStorage && current.leaseId !== saved.leaseId)
    )
      throw new StoredCommandConflictError(storageKey);
  }
  const idempotencyKey = saved?.idempotencyKey ?? crypto.randomUUID();
  if (requiresStorage) {
    const recordLeaseId = saved ? saved.leaseId : lease.id;
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({
          payload: serialized,
          key: idempotencyKey,
          ownerAccount: lease.accountId,
          leaseId: recordLeaseId,
        }),
      );
    } catch {
      throw new RecoveryStorageUnavailableError(storageKey);
    }
    const retained = readRequiredStoredRecord(storageKey);
    if (
      !retained ||
      retained.idempotencyKey !== idempotencyKey ||
      retained.serializedPayload !== serialized ||
      retained.ownerAccount !== lease.accountId ||
      retained.leaseId !== recordLeaseId
    )
      throw new RecoveryStorageUnavailableError(storageKey);
  } else if (!saved) {
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({
          payload: serialized,
          key: idempotencyKey,
          ownerAccount: lease.accountId,
          leaseId: lease.id,
        }),
      );
    } catch {
      if (readStoredRecord(storageKey))
        throw new StoredCommandConflictError(storageKey);
      // PostgreSQL idempotency remains authoritative if storage is unavailable.
    }
  }
  try {
    const result = await action(
      readSessionCsrfToken(writeLease),
      idempotencyKey,
    );
    try {
      sessionStorage.removeItem(storageKey);
    } catch {
      // Cleanup must not alter the durable command result.
    }
    return result;
  } catch (error) {
    if (
      crossesSession &&
      error instanceof ApiClientError &&
      error.status === 409
    ) {
      // Session identity belongs to the server fingerprint. A conflict cannot
      // prove whether the old session committed, and must never mint a new key.
      await reconcile?.().catch(() => undefined);
      throw new StoredCommandConflictError(storageKey);
    }
    if (
      error instanceof ApiClientError &&
      error.status >= 400 &&
      error.status < 500 &&
      ![401, 403].includes(error.status)
    )
      clearStoredIdempotentCommand(storageKey);
    throw error;
  }
}

export function readStoredIdempotentCommands(
  prefix: string,
): readonly StoredIdempotentCommand[] {
  try {
    const commands: StoredIdempotentCommand[] = [];
    for (let index = 0; index < sessionStorage.length; index += 1) {
      const storageKey = sessionStorage.key(index);
      if (!storageKey?.startsWith(prefix)) continue;
      const saved = readStoredRecord(storageKey);
      if (!saved) continue;
      commands.push({
        idempotencyKey: saved.idempotencyKey,
        payload: JSON.parse(saved.serializedPayload) as unknown,
        storageKey,
        ownerAccount: saved.ownerAccount,
        leaseId: saved.leaseId,
      });
    }
    return commands.sort((left, right) =>
      left.storageKey.localeCompare(right.storageKey),
    );
  } catch {
    return [];
  }
}

export function readStoredIdempotentCommandKeys(
  prefix: string,
): readonly string[] {
  try {
    const keys: string[] = [];
    for (let index = 0; index < sessionStorage.length; index += 1) {
      const storageKey = sessionStorage.key(index);
      if (storageKey?.startsWith(prefix)) keys.push(storageKey);
    }
    return keys.sort((left, right) => left.localeCompare(right));
  } catch {
    return [];
  }
}

export function readOrCreateSessionReference(storageKey: string): string {
  try {
    const saved = sessionStorage.getItem(storageKey);
    if (saved) return saved;
    const reference = crypto.randomUUID();
    sessionStorage.setItem(storageKey, reference);
    return reference;
  } catch {
    return crypto.randomUUID();
  }
}

export function clearSessionReference(storageKey: string): void {
  try {
    sessionStorage.removeItem(storageKey);
  } catch {
    // A completed server command must not fail because cleanup is unavailable.
  }
}

export function clearStoredIdempotentCommand(storageKey: string): void {
  try {
    sessionStorage.removeItem(storageKey);
  } catch {
    // Snapshot convergence remains authoritative without browser storage.
  }
}

export function clearStoredIdempotentCommandWhenPayload(
  storageKey: string,
  accepts: (payload: unknown) => boolean,
): boolean {
  try {
    const saved = JSON.parse(
      sessionStorage.getItem(storageKey) ?? "null",
    ) as unknown;
    if (
      saved === null ||
      typeof saved !== "object" ||
      !("payload" in saved) ||
      typeof saved.payload !== "string" ||
      !accepts(JSON.parse(saved.payload) as unknown)
    )
      return false;
    sessionStorage.removeItem(storageKey);
    return true;
  } catch {
    return false;
  }
}

export function hasStoredSessionValue(storageKey: string): boolean {
  try {
    return sessionStorage.getItem(storageKey) !== null;
  } catch {
    return false;
  }
}

type StoredCommandRecord =
  | {
      readonly idempotencyKey: string;
      readonly serializedPayload: string;
      readonly ownerAccount?: string | undefined;
      readonly leaseId?: string | undefined;
    }
  | undefined;

function parseStoredRecord(raw: string | null): StoredCommandRecord {
  try {
    const value = JSON.parse(raw ?? "null") as {
      readonly key?: unknown;
      readonly payload?: unknown;
      readonly ownerAccount?: string | undefined;
      readonly leaseId?: string | undefined;
    } | null;
    return value &&
      typeof value.key === "string" &&
      typeof value.payload === "string"
      ? {
          idempotencyKey: value.key,
          serializedPayload: value.payload,
          ownerAccount: value.ownerAccount,
          leaseId: value.leaseId,
        }
      : undefined;
  } catch {
    return undefined;
  }
}

function readStoredRecord(storageKey: string): StoredCommandRecord {
  try {
    return parseStoredRecord(sessionStorage.getItem(storageKey));
  } catch {
    return undefined;
  }
}

function readRequiredStoredRecord(storageKey: string): StoredCommandRecord {
  let raw: string | null;
  try {
    raw = sessionStorage.getItem(storageKey);
  } catch {
    throw new RecoveryStorageUnavailableError(storageKey);
  }
  const record = parseStoredRecord(raw);
  if (raw !== null && !record)
    throw new RecoveryStorageUnavailableError(storageKey);
  return record;
}

async function probeAnonymousSession(
  signal: AbortSignal,
): Promise<string | null> {
  try {
    return (await getSession({ ...clientOptions, signal })).account_id;
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401) return null;
    throw error;
  }
}
export async function signInWithSyntheticIdentity(
  loginId: string,
  pin: string,
): Promise<SessionView> {
  await withAnonymousSessionBoundary(
    () => signInWithSyntheticIdentityRequest(loginId, pin),
    probeAnonymousSession,
  );
  return refreshSessionWriteLease();
}
export async function signInWithPassword(
  loginId: string,
  password: string,
): Promise<PasswordSessionResult> {
  let accepted = false;
  let requestFailure: unknown;
  let result: PasswordSessionResult;
  try {
    result = await withAnonymousSessionBoundary(async () => {
      try {
        const response = await signInWithPasswordRequest(loginId, password);
        accepted = true;
        return response;
      } catch (error) {
        requestFailure = error;
        throw error;
      }
    }, probeAnonymousSession);
  } catch (error) {
    if (accepted) throw new PasswordSignInError("verification", error);
    throw requestFailure ?? new PasswordSignInError("bootstrap", error);
  }
  if (result.password_change_required) return result;
  try {
    return {
      password_change_required: false,
      session: await refreshSessionWriteLease(),
    };
  } catch (error) {
    throw new PasswordSignInError("verification", error);
  }
}

/** Recover current authority with GETs only; never create another login fact. */
export async function recoverPasswordSignIn(): Promise<
  | { password_change_required: true }
  | { password_change_required: false; session: SessionView }
> {
  try {
    return await afterSessionBoundary(async (signal) => {
      if (await getPasswordChangeStatus({ ...clientOptions, signal }))
        return { password_change_required: true };
      return {
        password_change_required: false,
        session: await refreshSessionWriteLease(signal),
      };
    }, AbortSignal.timeout(10000));
  } catch (error) {
    throw new PasswordSignInError("verification", error);
  }
}
export function signOutCurrentSession(
  writeLease: SessionWriteLease | undefined,
): Promise<void> {
  const token = readSessionCsrfToken(writeLease);
  return withAnonymousSessionBoundary(
    () => signOutCurrentSessionRequest(token),
    probeAnonymousSession,
  );
}
export function loadInitialPasswordWriteContext(
  signal: AbortSignal,
): Promise<{ csrf_token: string }> {
  return getPasswordChangeWriteContext({ ...clientOptions, signal });
}
export function setInitialPersonalPassword(
  csrfToken: string,
  password: string,
): Promise<void> {
  return withAnonymousSessionBoundary(
    () => setInitialPersonalPasswordRequest(csrfToken, password),
    probeAnonymousSession,
  );
}
export function changePersonalPassword(
  writeLease: SessionWriteLease | undefined,
  currentPassword: string,
  password: string,
): Promise<void> {
  const token = readSessionCsrfToken(writeLease);
  return withAnonymousSessionBoundary(
    () => changePersonalPasswordRequest(token, currentPassword, password),
    probeAnonymousSession,
  );
}
