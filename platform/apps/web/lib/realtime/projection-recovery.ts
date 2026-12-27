import {
  ProjectionRecoveryClient,
  type ProjectionRecoveryClientOptions,
  type ProjectionRecoveryStream,
  type ProjectionSnapshot,
} from "@classroom-tool/realtime";
import { createBudgetedProjectionStream } from "./stream-budget";
import { subscribeSessionBoundary } from "../../app/_components/auth/session-boundary";

export interface BrowserEventSource {
  readonly addEventListener: (
    type: "error" | "message" | "open" | "projection-invalidation.v1",
    listener: EventListener,
  ) => void;
  readonly close: () => void;
  readonly removeEventListener: (
    type: "error" | "message" | "open" | "projection-invalidation.v1",
    listener: EventListener,
  ) => void;
}

export interface BrowserProjectionRecoveryOptions<T>
  extends Omit<ProjectionRecoveryClientOptions<T>, "stream"> {
  readonly eventSource?: (url: string) => BrowserEventSource;
  readonly stream?: () => ProjectionRecoveryStream;
  readonly streamUrl: string;
  /** Opt in only with the current Account ID; never a Course ID or grant. */
  readonly shareForAccount?: string | undefined;
}

export interface FetchProjectionStreamOptions {
  readonly authorization: string;
  readonly fetch?: typeof globalThis.fetch;
  readonly url: string;
}

export const AUTHORITATIVE_REST_RECONCILIATION_MS = 5_000;

/**
 * SSE is an invalidation hint, never proof that the browser has the latest
 * authorized projection. Every long-lived projection scope keeps one bounded
 * REST reconciliation clock and owns its teardown with that scope.
 */
export function startAuthoritativeRestReconciliation(
  recovery: Pick<ProjectionRecoveryClient<unknown>, "requestSnapshot">,
  options: {
    readonly intervalMs?: number;
    readonly shouldRequest?: () => boolean;
  } = {},
): () => void {
  const intervalMs = options.intervalMs ?? AUTHORITATIVE_REST_RECONCILIATION_MS;
  const timer = window.setInterval(() => {
    if (options.shouldRequest?.() === false) return;
    recovery.requestSnapshot();
  }, intervalMs);
  return () => window.clearInterval(timer);
}

/** Header-capable SSE transport for DisplayGrant Bearer authorization. */
export function createFetchProjectionRecoveryStream(
  options: FetchProjectionStreamOptions,
): ProjectionRecoveryStream {
  return createBudgetedProjectionStream(() => createFetchStream(options));
}

function createFetchStream(
  options: FetchProjectionStreamOptions,
): ProjectionRecoveryStream {
  const ready = new Set<() => void>();
  const closed = new Set<() => void>();
  const invalidation = new Set<(notice: unknown) => void>();
  const controller = new AbortController();
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    closed.forEach((listener) => listener());
  };
  void (async () => {
    try {
      const response = await (options.fetch ?? globalThis.fetch)(options.url, {
        cache: "no-store",
        credentials: "omit",
        headers: {
          Accept: "text/event-stream",
          Authorization: options.authorization,
        },
        signal: controller.signal,
      });
      if (!response.ok || response.body === null) return end();
      ready.forEach((listener) => listener());
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffered = "";
      while (!ended) {
        const part = await reader.read();
        buffered += decoder.decode(part.value, { stream: !part.done });
        let boundary = buffered.indexOf("\n\n");
        while (boundary >= 0) {
          const block = buffered.slice(0, boundary);
          buffered = buffered.slice(boundary + 2);
          const event = parseSseBlock(block);
          if (event?.type === "projection-invalidation.v1")
            invalidation.forEach((listener) => listener(event.data));
          boundary = buffered.indexOf("\n\n");
        }
        if (part.done) break;
      }
      end();
    } catch {
      end();
    }
  })();
  return {
    close: () => {
      controller.abort();
      end();
    },
    onClose: (listener) => subscribe(closed, listener),
    onInvalidation: (listener) => subscribe(invalidation, listener),
    onReady: (listener) => subscribe(ready, listener),
  };
}

/**
 * Browser-only transport adapter. Snapshot authority stays with the caller's
 * injected reader; EventSource data is passed through only as invalidation.
 */
export function createBrowserProjectionRecovery<T>(
  options: BrowserProjectionRecoveryOptions<T>,
): ProjectionRecoveryClient<T> {
  const eventSource = options.eventSource ?? nativeEventSource;
  return new ProjectionRecoveryClient<T>({
    ...options,
    initialPolling: options.initialPolling ?? true,
    online: options.online ?? browserOnline(),
    stream:
      options.stream ??
      (() => {
        if (
          options.shareForAccount &&
          !options.eventSource &&
          typeof window !== "undefined"
        )
          return leaseNativeStream(options.shareForAccount, options.streamUrl);
        return options.eventSource
          ? createEventSourceStream(options.streamUrl, eventSource)
          : createBudgetedProjectionStream(() =>
              createEventSourceStream(options.streamUrl, eventSource),
            );
      }),
    visibility: options.visibility ?? browserVisibility(),
  });
}

export function createEventSourceStream(
  url: string,
  eventSource: (url: string) => BrowserEventSource,
): ProjectionRecoveryStream {
  const source = eventSource(url);
  const ready = new Set<() => void>();
  const closed = new Set<() => void>();
  const invalidation = new Set<(notice: unknown) => void>();
  let disposed = false;
  let opened = false;
  const onOpen: EventListener = () => {
    opened = true;
    ready.forEach((listener) => listener());
  };
  const onError: EventListener = () => close();
  const onInvalidation: EventListener = (event) => {
    const data = event instanceof MessageEvent ? event.data : undefined;
    invalidation.forEach((listener) => listener(data));
  };
  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    source.removeEventListener("open", onOpen);
    source.removeEventListener("error", onError);
    source.removeEventListener("projection-invalidation.v1", onInvalidation);
  };
  const close = (): void => {
    if (disposed) return;
    dispose();
    source.close();
    closed.forEach((listener) => listener());
  };
  source.addEventListener("open", onOpen);
  source.addEventListener("error", onError);
  source.addEventListener("projection-invalidation.v1", onInvalidation);
  return {
    close,
    onClose: (listener) => subscribe(closed, listener),
    onInvalidation: (listener) => subscribe(invalidation, listener),
    onReady: (listener) => {
      const remove = subscribe(ready, listener);
      if (opened)
        queueMicrotask(() => {
          if (!disposed && ready.has(listener)) listener();
        });
      return remove;
    },
  };
}

type SharedStream = {
  readonly stream: ProjectionRecoveryStream;
  leases: number;
};
const sharedStreams = new Map<string, SharedStream>();
let removePoolBoundary: (() => void) | undefined;

function detachEmptyPool() {
  if (sharedStreams.size !== 0) return;
  removePoolBoundary?.();
  removePoolBoundary = undefined;
}

/** Share only the hint transport. Each consumer still owns its REST authority. */
function leaseNativeStream(
  accountId: string,
  url: string,
): ProjectionRecoveryStream {
  const key = JSON.stringify([accountId, url]);
  let entry = sharedStreams.get(key);
  if (!entry) {
    entry = {
      stream: createBudgetedProjectionStream(() =>
        createEventSourceStream(url, nativeEventSource),
      ),
      leases: 0,
    };
    sharedStreams.set(key, entry);
    const created = entry;
    // Evict before consumer close notifications can start a new connection.
    entry.stream.onClose(() => {
      if (sharedStreams.get(key) === created) sharedStreams.delete(key);
      detachEmptyPool();
    });
    removePoolBoundary ??= subscribeSessionBoundary(() => {
      const entries = [...sharedStreams.values()];
      sharedStreams.clear();
      detachEmptyPool();
      for (const current of entries) void current.stream.close();
    });
  }
  const shared = entry;
  shared.leases += 1;
  let released = false;
  const subscriptions = new Set<() => void>();
  const own = (remove: () => void) => {
    subscriptions.add(remove);
    return () => {
      subscriptions.delete(remove);
      remove();
    };
  };
  return {
    onReady: (listener) =>
      released ? () => undefined : own(shared.stream.onReady(listener)),
    onClose: (listener) =>
      released ? () => undefined : own(shared.stream.onClose(listener)),
    onInvalidation: (listener) =>
      released ? () => undefined : own(shared.stream.onInvalidation(listener)),
    close: () => {
      if (released) return;
      released = true;
      for (const remove of subscriptions) remove();
      subscriptions.clear();
      if (--shared.leases !== 0) return;
      if (sharedStreams.get(key) === shared) sharedStreams.delete(key);
      detachEmptyPool();
      return shared.stream.close();
    },
  };
}

function browserOnline() {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return { online: () => true, subscribe: () => () => undefined };
  }
  return {
    online: () => navigator.onLine,
    subscribe: (listener: () => void) => {
      window.addEventListener("online", listener);
      window.addEventListener("offline", listener);
      return () => {
        window.removeEventListener("online", listener);
        window.removeEventListener("offline", listener);
      };
    },
  };
}

function browserVisibility() {
  if (typeof document === "undefined") {
    return { hidden: () => false, subscribe: () => () => undefined };
  }
  return {
    hidden: () => document.visibilityState === "hidden",
    subscribe: (listener: () => void) => {
      document.addEventListener("visibilitychange", listener);
      return () => document.removeEventListener("visibilitychange", listener);
    },
  };
}

function nativeEventSource(url: string): BrowserEventSource {
  if (typeof EventSource === "undefined") {
    throw new Error("EventSource is unavailable");
  }
  return new EventSource(url) as unknown as BrowserEventSource;
}

function subscribe<T>(listeners: Set<T>, listener: T): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function parseSseBlock(
  value: string,
): { readonly type: string; readonly data: string } | undefined {
  let type = "message";
  const data: string[] = [];
  for (const line of value.replaceAll("\r", "").split("\n")) {
    if (line.startsWith("event:")) type = line.slice(6).trimStart();
    if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
  }
  return data.length === 0 ? undefined : { type, data: data.join("\n") };
}

export type { ProjectionSnapshot };
