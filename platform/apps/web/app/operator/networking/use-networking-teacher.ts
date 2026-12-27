"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiClientError,
  getSessionWriteContext,
} from "@classroom-tool/api-client";
import {
  networkingTeacherRequest,
  networkingTeacherPath,
  networkingTeacherRoot,
  type NetworkingActivity,
  type NetworkingStatistics,
  type NetworkingControl,
  type NetworkingReceipt,
} from "@classroom-tool/api-client/networking-teacher";
import { useSessionWriteLease } from "../../_components/auth/use-write-lease";
import { assertSessionWriteLease } from "../../_components/auth/write-lease";
import {
  subscribeSessionBoundary,
  requestSessionRecheck,
} from "../../_components/auth/session-boundary";
import {
  runStoredIdempotentCommand,
  readStoredIdempotentCommands,
  clearStoredIdempotentCommand,
} from "../../_components/auth/session-client";
import { operatorFetch } from "../operator-fetch";
const prefix = "pulse:networking-teacher:";
function clearPending() {
  for (const command of readStoredIdempotentCommands(prefix))
    clearStoredIdempotentCommand(command.storageKey);
}
export function useNetworkingTeacher() {
  const lease = useSessionWriteLease();
  const [overview, setOverview] = useState<{
    activity: NetworkingActivity;
    statistics: NetworkingStatistics;
  }>();
  const [error, setError] = useState<unknown>();
  const [denied, setDenied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<NetworkingControl>();
  const [commandMessage, setCommandMessage] = useState<
    "success" | "conflict" | "unknown" | "error"
  >();
  const owner = useRef(new AbortController());
  const running = useRef(false);
  const key = prefix + lease?.accountId + ":" + lease?.id;
  const revoke = useCallback(() => {
    owner.current.abort();
    setDenied(true);
    setOverview(undefined);
    setPending(undefined);
    clearPending();
    requestSessionRecheck();
  }, []);
  const read = useCallback(
    async <T>(path: string, signal?: AbortSignal): Promise<T> => {
      const owned = assertSessionWriteLease(lease);
      const combined = AbortSignal.any([
        owner.current.signal,
        owned.signal,
        ...(signal ? [signal] : []),
      ]);
      try {
        const result = await networkingTeacherRequest<T>(path, {
          baseUrl:
            process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim() ||
            "/api",
          fetch: operatorFetch,
          signal: combined,
        });
        assertSessionWriteLease(lease);
        combined.throwIfAborted();
        return result;
      } catch (e) {
        if (
          !combined.aborted &&
          e instanceof ApiClientError &&
          ([401, 403].includes(e.status) || e.code === "networking_not_found")
        )
          revoke();
        throw e;
      }
    },
    [lease, revoke],
  );
  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(undefined);
      try {
        const owned = assertSessionWriteLease(lease);
        const paired = await getSessionWriteContext({
          baseUrl:
            process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim() ||
            "/api",
          fetch: operatorFetch,
          signal: AbortSignal.any([
            owned.signal,
            owner.current.signal,
            ...(signal ? [signal] : []),
          ]),
        });
        if (
          paired.session.account_id !== owned.accountId ||
          paired.csrf_token !== owned.csrfToken
        ) {
          revoke();
          return;
        }
        assertSessionWriteLease(lease);
        const statistics = await read<NetworkingStatistics>(
          networkingTeacherPath("teacher/statistics"),
          signal,
        );
        const { activity } = await read<{ activity: NetworkingActivity }>(
          networkingTeacherPath("me"),
          signal,
        );
        if (!signal?.aborted && !owner.current.signal.aborted)
          setOverview({ activity, statistics });
      } catch (e) {
        if (!signal?.aborted && !owner.current.signal.aborted) {
          setOverview(undefined);
          setError(e);
        }
      } finally {
        if (!signal?.aborted && !owner.current.signal.aborted)
          setLoading(false);
      }
    },
    [lease, read, revoke],
  );
  useEffect(() => {
    owner.current = new AbortController();
    const c = owner.current;
    const off = subscribeSessionBoundary(revoke);
    lease?.signal.addEventListener("abort", revoke);
    for (const saved of readStoredIdempotentCommands(prefix)) {
      if (
        saved.storageKey === key &&
        saved.ownerAccount === lease?.accountId &&
        saved.leaseId === lease?.id
      ) {
        const p = saved.payload as NetworkingControl;
        if (
          p.op === "control" &&
          (p.state === "open" || p.state === "paused") &&
          Number.isInteger(p.expectedVersion)
        )
          setPending(p);
      } else clearStoredIdempotentCommand(saved.storageKey);
    }
    void refresh(c.signal);
    // Revalidate authority, not a simulated realtime event stream.
    const check = () => {
      if (
        document.visibilityState === "visible" &&
        !running.current &&
        !c.signal.aborted
      )
        void refresh(c.signal);
    };
    const timer = setInterval(check, 15000);
    window.addEventListener("focus", check);
    return () => {
      c.abort();
      off();
      clearInterval(timer);
      window.removeEventListener("focus", check);
      lease?.signal.removeEventListener("abort", revoke);
    };
  }, [lease, key, refresh, revoke]);
  const control = async (payload: NetworkingControl) => {
    if (running.current || denied) return;
    running.current = true;
    setBusy(true);
    setCommandMessage(undefined);
    setPending(payload);
    try {
      await runStoredIdempotentCommand(
        lease,
        key,
        payload,
        (csrfToken, idempotencyKey) => {
          const owned = assertSessionWriteLease(lease);
          return networkingTeacherRequest<NetworkingReceipt>(
            networkingTeacherRoot + "/commands",
            {
              baseUrl:
                process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim() ||
                "/api",
              fetch: operatorFetch,
              signal: AbortSignal.any([owned.signal, owner.current.signal]),
            },
            { payload, key: idempotencyKey, csrfToken },
          );
        },
      );
      assertSessionWriteLease(lease);
      owner.current.signal.throwIfAborted();
      setPending(undefined);
      setCommandMessage("success");
      await refresh(owner.current.signal);
    } catch (e) {
      if (
        !owner.current.signal.aborted &&
        e instanceof ApiClientError &&
        ([401, 403].includes(e.status) || e.code === "networking_not_found")
      )
        revoke();
      if (!owner.current.signal.aborted) {
        if (e instanceof ApiClientError && e.status >= 400 && e.status < 500) {
          setPending(undefined);
          setCommandMessage(
            e.code === "networking_stale_version" ? "conflict" : "error",
          );
          await refresh(owner.current.signal);
        } else setCommandMessage("unknown");
      }
    } finally {
      running.current = false;
      if (!owner.current.signal.aborted) setBusy(false);
    }
  };
  return {
    overview,
    error,
    denied,
    loading,
    busy,
    pending,
    commandMessage,
    read,
    refresh,
    control,
  };
}
