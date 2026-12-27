import { ApiClientError } from "@classroom-tool/api-client";

interface Attempt {
  readonly sequence: number;
  readonly controller: AbortController;
  readonly requireSuccess: boolean;
  readonly resolve: () => void;
  readonly reject: (error: unknown) => void;
  settled: boolean;
  cancellation?: "superseded" | "denied" | "stopped";
  denied: boolean;
}

/** One account/class/auth epoch; successful post-barrier reads share freshness. */
export function createTeachingConsoleReadCoordinator<T>(options: {
  readonly current: () => boolean;
  readonly read: (
    signal: AbortSignal,
    onResponse: (status: number) => void,
  ) => Promise<T>;
  /** Applies only values that also satisfy the teaching stamp watermark. */
  readonly accept: (value: T) => boolean;
  readonly unavailable: (error: unknown) => void;
}) {
  let active = true;
  let issued = 0;
  let accepted = 0;
  let deniedThrough = 0;
  const pending = new Map<number, Attempt>();

  function settle(attempt: Attempt, error?: unknown) {
    if (attempt.settled) return;
    attempt.settled = true;
    pending.delete(attempt.sequence);
    if (error !== undefined && attempt.requireSuccess) attempt.reject(error);
    else attempt.resolve();
  }
  function cancel(
    attempt: Attempt,
    reason: NonNullable<Attempt["cancellation"]>,
    error?: unknown,
  ) {
    attempt.cancellation = reason;
    settle(attempt, error);
    attempt.controller.abort();
  }
  function stop() {
    if (!active) return;
    active = false;
    const error = new DOMException("Teaching source changed", "AbortError");
    for (const attempt of [...pending.values()])
      cancel(attempt, "stopped", error);
  }
  function current() {
    if (active && !options.current()) stop();
    return active;
  }
  function deny(attempt: Attempt, status: 401 | 403) {
    if (!current() || attempt.denied) return;
    attempt.denied = true;
    // Even an older genuine denial fences every read already in flight.
    deniedThrough = issued;
    const error = new ApiClientError(
      "readTeachingConsole",
      status,
      status === 401 ? "unauthenticated" : "forbidden",
    );
    options.unavailable(error);
    for (const waiting of [...pending.values()])
      if (waiting.sequence <= deniedThrough) cancel(waiting, "denied", error);
  }

  function read(requireSuccess = false): Promise<void> {
    if (!current()) {
      const error = new DOMException("Teaching source changed", "AbortError");
      return requireSuccess ? Promise.reject(error) : Promise.resolve();
    }
    let resolve!: () => void;
    let reject!: (error: unknown) => void;
    const result = new Promise<void>((yes, no) => {
      resolve = yes;
      reject = no;
    });
    const attempt: Attempt = {
      sequence: ++issued,
      controller: new AbortController(),
      requireSuccess,
      resolve,
      reject,
      settled: false,
      denied: false,
    };
    pending.set(attempt.sequence, attempt);
    const failed = (error: unknown) => {
      if (!current()) return;
      if (
        error instanceof ApiClientError &&
        (error.status === 401 || error.status === 403)
      ) {
        deny(attempt, error.status);
        return;
      }
      // Ignore only attempts explicitly retired by this coordinator.
      if (attempt.cancellation || attempt.settled) return;
      options.unavailable(error);
      settle(attempt, error);
    };
    try {
      void options
        .read(attempt.controller.signal, (status) => {
          if (status === 401 || status === 403) deny(attempt, status);
        })
        .then((value) => {
          if (!current() || attempt.cancellation || attempt.settled) return;
          if (
            attempt.sequence <= deniedThrough ||
            attempt.sequence < accepted ||
            !options.accept(value)
          ) {
            settle(attempt, new Error("teaching_console_stale_read"));
            return;
          }
          accepted = attempt.sequence;
          for (const waiting of [...pending.values()]) {
            if (waiting.sequence > accepted) continue;
            if (waiting.sequence < accepted) cancel(waiting, "superseded");
            else settle(waiting);
          }
        }, failed)
        .catch(failed);
    } catch (error) {
      failed(error);
    }
    return result;
  }
  return { read, stop };
}
