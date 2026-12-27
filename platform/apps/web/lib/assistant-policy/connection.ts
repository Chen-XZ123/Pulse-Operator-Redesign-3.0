import type { StudentAssistantPolicy } from "@classroom-tool/api-client";
import type {
  ProjectionRecoveryClient,
  ProjectionRecoveryStream,
  ProjectionSnapshot,
} from "@classroom-tool/realtime";
import {
  createBrowserProjectionRecovery,
  createEventSourceStream,
  type BrowserEventSource,
  startAuthoritativeRestReconciliation,
} from "../realtime/projection-recovery";
import { createBudgetedProjectionStream } from "../realtime/stream-budget";
import { subscribeAnonymousInvalidation } from "../anonymous/session-vault";
import { subscribeSessionBoundary } from "../../app/_components/auth/session-boundary";
import { AssistantPolicyStateOwner, validateAssistantPolicy } from "./state";

/** Adds immediate policy invalidation to the existing bounded recovery engine. */
export function guardAssistantPolicyStream<T extends StudentAssistantPolicy>(
  source: ProjectionRecoveryStream,
  owner: AssistantPolicyStateOwner<T>,
): ProjectionRecoveryStream {
  let ready = false;
  return {
    close: () => source.close(),
    onClose: (listener) =>
      source.onClose(() => {
        // Only a connection that was delivering hints can lose continuity.
        // An unready retry (for example HTTP 503) cannot invalidate a fresh,
        // independently authenticated REST read in fallback mode.
        if (ready) owner.invalidate();
        listener();
      }),
    onReady: (listener) =>
      source.onReady(() => {
        ready = true;
        owner.invalidate();
        listener();
      }),
    onInvalidation: (listener) =>
      source.onInvalidation((notice) => {
        owner.observe(notice);
        listener(notice);
      }),
  };
}

export function connectAssistantPolicy<T extends StudentAssistantPolicy>({
  owner,
  read,
  baseUrl = process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim() ??
    "/api",
  eventSource = (url) => new EventSource(url, { withCredentials: true }),
}: {
  readonly owner: AssistantPolicyStateOwner<T>;
  readonly read: (signal: AbortSignal) => Promise<T>;
  readonly baseUrl?: string;
  readonly eventSource?: (url: string) => BrowserEventSource;
}) {
  let disposed = false;
  let bootstrap: AbortController | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let recovery: ProjectionRecoveryClient<T> | undefined;
  let removeRecovery: (() => void) | undefined;
  let stopReconciliation: (() => void) | undefined;
  let lastAcceptedSnapshot: Readonly<ProjectionSnapshot<T>> | undefined;

  const refresh = () => {
    if (disposed) return;
    owner.invalidate();
    if (recovery) recovery.requestSnapshot();
    else void start();
  };
  const start = async () => {
    if (disposed || bootstrap || recovery) return;
    if (retry !== undefined) clearTimeout(retry);
    const controller = new AbortController();
    const startedGeneration = owner.current().generation;
    bootstrap = controller;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // The first authorized policy response supplies the opaque course scope.
      const initial = await Promise.race([
        read(controller.signal),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(new Error("assistant_policy_unavailable"));
          }, 5_000);
        }),
      ]);
      if (disposed || controller.signal.aborted) return;
      if (startedGeneration !== owner.current().generation)
        throw new Error("assistant_policy_context_changed");
      const scope = validateAssistantPolicy(initial);
      owner.accept(initial);
      const query = new URLSearchParams({
        course_reference: scope.course_reference,
        session_reference: "",
        projection: "assistant-policy.v1",
      });
      const streamUrl = `${baseUrl.replace(/\/$/u, "")}/v1/realtime/projection-invalidations?${query}`;
      recovery = createBrowserProjectionRecovery<T>({
        scope,
        streamUrl,
        stream: () =>
          guardAssistantPolicyStream(
            createBudgetedProjectionStream(() =>
              createEventSourceStream(streamUrl, eventSource),
            ),
            owner,
          ),
        readSnapshot: async ({ signal }) => {
          const startedGeneration = owner.current().generation;
          const value = await read(signal);
          signal.throwIfAborted();
          if (startedGeneration !== owner.current().generation)
            throw new Error("assistant_policy_context_changed");
          validateAssistantPolicy(value);
          return {
            scope: value.projection_scope,
            value,
            version: value.policy_version,
          };
        },
      });
      removeRecovery = recovery.subscribe((view) => {
        if (disposed) return;
        if (view.failure || ["closed", "unauthorized"].includes(view.state)) {
          owner.invalidate();
        } else if (
          (view.state === "live" || view.state === "polling") &&
          view.snapshot &&
          view.snapshot !== lastAcceptedSnapshot
        ) {
          lastAcceptedSnapshot = view.snapshot;
          owner.accept(view.snapshot.value);
        }
        // Connecting/stale without a read failure can describe an unready
        // hint transport while independent REST recovery is healthy. Active
        // stream close, offline, authority boundaries and failed reads each
        // invalidate directly; none can reuse the previously accepted object.
      });
      recovery.start();
      stopReconciliation = startAuthoritativeRestReconciliation(recovery);
    } catch {
      if (!disposed) {
        owner.invalidate();
        retry = setTimeout(() => void start(), 2_000);
      }
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      if (bootstrap === controller) bootstrap = undefined;
    }
  };
  const offline = () => owner.invalidate();
  const visible = () => {
    if (document.visibilityState === "visible") refresh();
  };
  const removeSession = subscribeSessionBoundary(refresh);
  const removeCrossTab = subscribeAnonymousInvalidation(refresh);
  window.addEventListener("offline", offline);
  window.addEventListener("online", refresh);
  window.addEventListener("focus", refresh);
  document.addEventListener("visibilitychange", visible);
  void start();
  return {
    refresh,
    close: async () => {
      disposed = true;
      bootstrap?.abort();
      if (retry !== undefined) clearTimeout(retry);
      removeSession();
      removeCrossTab();
      removeRecovery?.();
      stopReconciliation?.();
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", visible);
      owner.close();
      await recovery?.close();
    },
  };
}
