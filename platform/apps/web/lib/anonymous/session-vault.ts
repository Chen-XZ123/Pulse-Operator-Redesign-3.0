/** Browser-local ownership only. Account slots, capabilities, and epochs never
 * leave IndexedDB, except the narrow credential bodies constructed by protocol.ts. */
const lockName = "anonymous-session-boundary";
const invalidationEvent = "classroom-tool:anonymous-invalidated";
const boundaryCompleteEvent = "classroom-tool:anonymous-session-verified";
const controllers = new Set<AbortController>();
let channel: BroadcastChannel | undefined;
let generation = 0;

export interface AnonymousLocalDraft {
  configuration_digest: string;
  answers: Record<string, unknown>;
  version: number;
}
export type AnonymousDraftWriter = (
  answers: Record<string, unknown>,
) => Promise<void>;
interface DraftRecord {
  scope_id: string;
  configuration_digest: string;
  prepared_message: string;
  signature: string;
  pending?: unknown;
  local_draft?: AnonymousLocalDraft;
  local_answer_version?: number;
}

interface Boundary {
  epoch: number;
  account: string | null;
  slot: string | null;
  transitioning: boolean;
}
export type SessionProbe = (signal: AbortSignal) => Promise<string | null>;
/** Reuse the cookie boundary lock; closing the mutating tab releases it. */
export async function afterSessionBoundary<T>(
  action: (signal: AbortSignal) => Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  return typeof navigator !== "undefined" && navigator.locks
    ? navigator.locks.request(lockName, { mode: "shared", signal }, () =>
        action(signal),
      )
    : action(signal);
}
export class AnonymousLocalError extends Error {
  constructor(
    public readonly code:
      | "storage_unavailable"
      | "session_changed"
      | "pending_request" = "storage_unavailable",
  ) {
    super(code);
  }
}
export function anonymousStorageSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    !!globalThis.indexedDB &&
    !!navigator.locks &&
    typeof BroadcastChannel !== "undefined" &&
    !!crypto.subtle
  );
}
function invalidate(): void {
  generation++;
  controllers.forEach((controller) => controller.abort());
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event(invalidationEvent));
}
function messaging(): BroadcastChannel {
  if (!channel) {
    channel = new BroadcastChannel("ct-anonymous-boundary-v1");
    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (event.data !== "invalidate" && event.data !== "verified") return;
      invalidate();
      if (event.data === "verified")
        window.dispatchEvent(new Event(boundaryCompleteEvent));
    };
  }
  return channel;
}
function announce(kind: "invalidate" | "verified"): void {
  invalidate();
  if (typeof BroadcastChannel !== "undefined") messaging().postMessage(kind);
}
export function subscribeAnonymousInvalidation(
  listener: () => void,
): () => void {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined")
    return () => undefined;
  messaging();
  window.addEventListener(invalidationEvent, listener);
  return () => window.removeEventListener(invalidationEvent, listener);
}
export function subscribeVerifiedAnonymousSession(
  listener: () => void,
): () => void {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined")
    return () => undefined;
  messaging();
  window.addEventListener(boundaryCompleteEvent, listener);
  return () => window.removeEventListener(boundaryCompleteEvent, listener);
}
async function database(): Promise<IDBDatabase> {
  if (!anonymousStorageSupported()) throw new AnonymousLocalError();
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("ct-anonymous-private-v1", 1);
    request.onupgradeneeded = () => {
      for (const store of ["meta", "slots", "capabilities"])
        request.result.createObjectStore(store);
    };
    request.onerror = () => reject(new AnonymousLocalError());
    request.onblocked = () => reject(new AnonymousLocalError());
    request.onsuccess = () => resolve(request.result);
  });
}
async function stored<T>(
  store: string,
  key: string,
  value?: T,
): Promise<T | undefined> {
  const db = await database();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(
        store,
        value === undefined ? "readonly" : "readwrite",
        { durability: "strict" },
      );
      const request =
        value === undefined
          ? tx.objectStore(store).get(key)
          : tx.objectStore(store).put(value, key);
      let result: T | undefined;
      request.onsuccess = () => {
        result =
          value === undefined ? (request.result as T | undefined) : value;
      };
      tx.oncomplete = () => resolve(result);
      tx.onerror = tx.onabort = () => reject(new AnonymousLocalError());
    });
  } finally {
    db.close();
  }
}
async function boundary(): Promise<Boundary> {
  return (
    (await stored<Boundary>("meta", "boundary")) ?? {
      epoch: 0,
      account: null,
      slot: null,
      transitioning: false,
    }
  );
}
async function settle(
  previous: Boundary,
  account: string | null,
): Promise<Boundary> {
  let slot: string | null = null;
  if (account) {
    slot = (await stored<string>("slots", account)) ?? crypto.randomUUID();
    await stored("slots", account, slot);
  }
  const next = {
    epoch: previous.epoch + 1,
    account,
    slot,
    transitioning: false,
  };
  await stored("meta", "boundary", next);
  return next;
}
/** Wrap every browser operation that can replace/revoke the shared session cookie.
 * The transition survives tab termination. A later verified probe settles it. */
export async function withAnonymousSessionBoundary<T>(
  action: () => Promise<T>,
  probe: SessionProbe,
): Promise<T> {
  announce("invalidate");
  if (!anonymousStorageSupported()) {
    try {
      return await action();
    } finally {
      announce("verified");
    }
  }
  return navigator.locks.request(lockName, { mode: "exclusive" }, async () => {
    const before = await boundary();
    const pending = { ...before, epoch: before.epoch + 1, transitioning: true };
    await stored("meta", "boundary", pending);
    announce("invalidate");
    try {
      return await action();
    } finally {
      try {
        const account = await probe(AbortSignal.timeout(10000));
        await settle(pending, account);
      } finally {
        // If probing fails, the durable transitioning flag keeps all capabilities locked.
        announce("verified");
      }
    }
  });
}
export interface AnonymousVaultAccess<T> {
  readonly signal: AbortSignal;
  readonly authenticated: boolean;
  load(): Promise<T | undefined>;
  save(value: T): Promise<void>;
  /** Apply screen changes under the same lock and checked epoch as the response. */
  apply(update: () => void): Promise<void>;
  /** Issued only after apply verifies this screen. Cannot read or send credentials. */
  localDraftWriter(
    digest: string,
    version: number,
    ownerSignal: AbortSignal,
  ): Promise<AnonymousDraftWriter>;
}
export async function withAnonymousVault<T, R>(
  scopeId: string,
  expectedAccount: string | null,
  probe: SessionProbe,
  task: (vault: AnonymousVaultAccess<T>) => Promise<R>,
  options: { guestSlot?: string; signal?: AbortSignal } = {},
): Promise<R> {
  if (!anonymousStorageSupported()) throw new AnonymousLocalError();
  messaging();
  const controller = new AbortController();
  controllers.add(controller);
  const signal = AbortSignal.any([
    controller.signal,
    AbortSignal.timeout(20000),
    ...(options.signal ? [options.signal] : []),
  ]);
  try {
    return await navigator.locks.request(
      lockName,
      { mode: "exclusive", signal },
      async () => {
        const account = await probe(signal);
        let current = await boundary();
        if (
          current.transitioning ||
          account !== current.account ||
          (account && !current.slot)
        ) {
          const initial = current.epoch === 0;
          current = await settle(current, account);
          if (!initial) {
            // Invalidate screens in all tabs without aborting this verified operation.
            generation++;
            if (typeof window !== "undefined")
              window.dispatchEvent(new Event(invalidationEvent));
            messaging().postMessage("verified");
            window.dispatchEvent(new Event(boundaryCompleteEvent));
          }
        }
        if (account !== expectedAccount)
          throw new AnonymousLocalError("session_changed");
        const slot = account ? current.slot : options.guestSlot;
        if (!slot) throw new AnonymousLocalError("session_changed");
        const startGeneration = generation;
        const key = `${slot}:${scopeId}`;
        let applied = false;
        const check = async () => {
          signal.throwIfAborted();
          const latest = await boundary();
          if (
            latest.epoch !== current.epoch ||
            latest.transitioning ||
            generation !== startGeneration
          )
            throw new AnonymousLocalError("session_changed");
        };
        return await task({
          signal,
          authenticated: account !== null,
          async load() {
            await check();
            return stored<T>("capabilities", key);
          },
          async save(value) {
            await check();
            await stored("capabilities", key, value);
            await check();
          },
          async apply(update) {
            const verified = await probe(signal);
            if (verified !== account) {
              await settle(current, verified);
              announce("invalidate");
              throw new AnonymousLocalError("session_changed");
            }
            await check();
            update();
            applied = true;
          },
          async localDraftWriter(digest, version, ownerSignal) {
            await check();
            ownerSignal.throwIfAborted();
            if (!applied || !Number.isSafeInteger(version) || version < 0)
              throw new AnonymousLocalError("session_changed");
            const record = await stored<DraftRecord>("capabilities", key);
            if (
              !record ||
              record.scope_id !== scopeId ||
              record.configuration_digest !== digest ||
              !record.signature ||
              record.pending ||
              (record.local_answer_version ?? 0) > version ||
              (record.local_draft?.version ?? 0) > version
            )
              throw new AnonymousLocalError("session_changed");
            // This local marker prevents an older tab from restoring a draft
            // after another tab confirms a newer response and clears its draft.
            await stored("capabilities", key, {
              ...record,
              local_answer_version: version,
            });
            await check();
            const epoch = current.epoch;
            return async (answers) => {
              const value = structuredClone(answers);
              const local = new AbortController();
              controllers.add(local);
              // Do not reuse the network operation's 20s timeout. The owning
              // screen's explicit signal still revokes queued offline writes.
              const localSignal = AbortSignal.any([local.signal, ownerSignal]);
              const checkLocal = async () => {
                localSignal.throwIfAborted();
                const latest = await boundary();
                if (
                  latest.epoch !== epoch ||
                  latest.transitioning ||
                  generation !== startGeneration ||
                  latest.slot !== current.slot
                )
                  throw new AnonymousLocalError("session_changed");
              };
              try {
                await navigator.locks.request(
                  lockName,
                  { mode: "exclusive", signal: localSignal },
                  async () => {
                    await checkLocal();
                    const latest = await stored<DraftRecord>(
                      "capabilities",
                      key,
                    );
                    if (
                      !latest ||
                      latest.scope_id !== scopeId ||
                      latest.configuration_digest !== digest ||
                      latest.prepared_message !== record.prepared_message ||
                      latest.signature !== record.signature ||
                      latest.pending ||
                      (latest.local_answer_version ?? 0) > version ||
                      (latest.local_draft?.version ?? 0) > version
                    )
                      throw new AnonymousLocalError("session_changed");
                    await checkLocal();
                    await stored("capabilities", key, {
                      ...latest,
                      local_draft: {
                        configuration_digest: digest,
                        version,
                        answers: value,
                      },
                    });
                    await checkLocal();
                  },
                );
              } finally {
                controllers.delete(local);
              }
            };
          },
        });
      },
    );
  } finally {
    controllers.delete(controller);
  }
}
