import type { ProjectionRecoveryStream } from "@classroom-tool/realtime";

/**
 * HTTP/1.1 browsers share a small connection pool across same-origin tabs.
 * Reserve at most two hint transports, leaving room for REST and navigation.
 * Web Locks carry no credentials or projection data. Without coordination the
 * caller continues authoritative REST recovery instead of opening another SSE.
 */
export function createBudgetedProjectionStream(
  factory: () => ProjectionRecoveryStream,
): ProjectionRecoveryStream {
  const ready = new Set<() => void>();
  const closed = new Set<() => void>();
  const invalidation = new Set<(notice: unknown) => void>();
  let disposed = false;
  let opened = false;
  let inner: ProjectionRecoveryStream | undefined;
  let remove: (() => void)[] = [];
  let release: (() => void) | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let closing: Promise<void> | undefined;
  const subscribe = <T>(set: Set<T>, listener: T) => {
    set.add(listener);
    return () => {
      set.delete(listener);
    };
  };
  const close = (): Promise<void> => {
    if (closing) return closing;
    disposed = true;
    if (retry !== undefined) clearTimeout(retry);
    for (const unsubscribe of remove) unsubscribe();
    remove = [];
    // Release the slot only after the underlying connection has closed.
    closing = Promise.resolve().then(async () => {
      try {
        await inner?.close();
      } finally {
        release?.();
        release = undefined;
        closed.forEach((listener) => listener());
      }
    });
    return closing;
  };
  const connect = async () => {
    if (
      disposed ||
      inner ||
      typeof navigator === "undefined" ||
      !navigator.locks
    )
      return;
    for (let slot = 0; slot < 2 && !disposed; slot += 1) {
      let acquired = false;
      // The callback remains pending for the entire connection lifetime. Only
      // wait for its admission decision here, never for the held lease itself.
      await new Promise<void>((admitted) => {
        void navigator.locks
          .request(
            `classroom-projection-stream-v1-${slot}`,
            { ifAvailable: true },
            async (lock) => {
              if (!lock || disposed) {
                admitted();
                return;
              }
              acquired = true;
              const held = new Promise<void>((resolve) => {
                release = resolve;
              });
              try {
                inner = factory();
                remove = [
                  inner.onReady(() => {
                    opened = true;
                    ready.forEach((listener) => listener());
                  }),
                  inner.onInvalidation((notice) =>
                    invalidation.forEach((listener) => listener(notice)),
                  ),
                  inner.onClose(() => {
                    void close();
                  }),
                ];
              } catch {
                void close();
              }
              admitted();
              await held;
            },
          )
          .catch(() => admitted());
      });
      if (acquired) return;
    }
    if (!disposed)
      retry = setTimeout(() => {
        void connect();
      }, 5_000);
  };
  // Subscribe before a synchronous test transport or a fast lock can signal.
  queueMicrotask(() => {
    void connect();
  });
  return {
    close,
    onClose: (listener) => subscribe(closed, listener),
    onInvalidation: (listener) => subscribe(invalidation, listener),
    onReady: (listener) => {
      const unsubscribe = subscribe(ready, listener);
      if (opened)
        queueMicrotask(() => {
          if (!disposed && ready.has(listener)) listener();
        });
      return unsubscribe;
    },
  };
}
