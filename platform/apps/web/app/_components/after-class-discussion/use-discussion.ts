"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiClientError,
  discussionRequest,
  type DiscussionWritePayload,
} from "@classroom-tool/api-client";
import { useSessionWriteLease } from "../auth/use-write-lease";
import {
  assertSessionWriteLease,
  refreshSessionWriteLease,
} from "../auth/write-lease";
import {
  subscribeSessionBoundary,
  requestSessionRecheck,
} from "../auth/session-boundary";
import { operatorFetch } from "../../operator/operator-fetch";
export const storagePrefix = "pulse:after-class:";
export function clearDiscussionStorage() {
  for (let i = sessionStorage.length - 1; i >= 0; i--) {
    const k = sessionStorage.key(i);
    if (k?.startsWith(storagePrefix)) sessionStorage.removeItem(k);
  }
}
export function useDiscussionTransport() {
  const lease = useSessionWriteLease();
  const owner = useRef<AbortController | null>(null);
  if (!owner.current) owner.current = new AbortController();
  useEffect(() => {
    if (owner.current!.signal.aborted) owner.current = new AbortController();
    const c = owner.current!;
    const clear = () => {
      c.abort();
      clearDiscussionStorage();
    };
    const off = subscribeSessionBoundary(clear);
    lease?.signal.addEventListener("abort", clear);
    return () => {
      off();
      lease?.signal.removeEventListener("abort", clear);
      c.abort();
    };
  }, [lease]);
  const read = useCallback(
    async <T>(path: string, signal?: AbortSignal): Promise<T> => {
      const a = assertSessionWriteLease(lease);
      const combined = AbortSignal.any([
        a.signal,
        owner.current!.signal,
        ...(signal ? [signal] : []),
      ]);
      const result = await discussionRequest<T>(path, {
        baseUrl:
          process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim() || "/api",
        fetch: operatorFetch,
        signal: combined,
      });
      assertSessionWriteLease(lease);
      combined.throwIfAborted();
      return result;
    },
    [lease],
  );
  return { lease, read, getSignal: () => owner.current!.signal };
}
export function useDiscussionLoad<T>(
  load: (signal: AbortSignal) => Promise<T>,
  dependencies: readonly unknown[],
  sensitive = false,
) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const fn = useRef(load);
  fn.current = load;
  const refresh = useCallback(() => setTick((n) => n + 1), []);
  useEffect(() => {
    const c = new AbortController();
    let ticket = 0;
    let busy = false;
    const run = async () => {
      if (busy || document.visibilityState === "hidden") return;
      busy = true;
      const t = ++ticket;
      setLoading(true);
      try {
        if (sensitive) await refreshSessionWriteLease(c.signal);
        const next = await fn.current(c.signal);
        if (!c.signal.aborted && t === ticket) {
          setData(next);
          setError(undefined);
        }
      } catch (e) {
        if (!c.signal.aborted && t === ticket) {
          setData(undefined);
          setError(e);
          if (e instanceof ApiClientError && [401, 403].includes(e.status))
            requestSessionRecheck();
        }
      } finally {
        busy = false;
        if (!c.signal.aborted && t === ticket) setLoading(false);
      }
    };
    const hide = () => {
      if (document.visibilityState === "hidden" && sensitive) {
        ticket++;
        setData(undefined);
      } else void run();
    };
    const clear = () => {
      ticket++;
      c.abort();
      setData(undefined);
      setError(new Error("session_changed"));
    };
    const off = subscribeSessionBoundary(clear);
    const poll = setInterval(() => void run(), 15000);
    window.addEventListener("focus", hide);
    document.addEventListener("visibilitychange", hide);
    void run();
    return () => {
      c.abort();
      off();
      clearInterval(poll);
      window.removeEventListener("focus", hide);
      document.removeEventListener("visibilitychange", hide);
    };
    // Callers key the view by account, audience and route; these are explicit read inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...dependencies, tick, sensitive]);
  return { data, error, loading, refresh };
}
interface Pending {
  path: string;
  payload: DiscussionWritePayload;
  key: string;
  account: string;
  session: string;
  scope: string;
}
const definitive = new Set([
  "request_invalid",
  "unauthenticated",
  "csrf_invalid",
  "resource_not_found",
  "stale_version",
  "invalid_state",
  "idempotency_key_reused",
  "references_unsupported",
  "nickname_required",
  "identity_ambiguous",
]);
export function useDiscussionCommand(scope: string, onSettled: () => void) {
  const { lease, getSignal } = useDiscussionTransport();
  const storageKey =
    storagePrefix +
    lease?.accountId +
    ":" +
    lease?.id +
    ":" +
    scope +
    ":pending";
  const [receipt, setReceipt] = useState<Record<string, unknown>>();
  const [pending, setPending] = useState<Pending | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>(),
    [ready, setReady] = useState(false);
  const generation = useRef(0);
  const active = useRef(true);
  const currentPending = useRef<Pending | null>(null);
  const running = useRef(false);
  const settled = useRef(onSettled);
  settled.current = onSettled;
  useEffect(() => {
    generation.current++;
    active.current = true;
    currentPending.current = null;
    setPending(null);
    setReceipt(undefined);
    setError(undefined);
    try {
      const raw = sessionStorage.getItem(storageKey);
      const p = raw ? (JSON.parse(raw) as Pending) : null;
      if (
        p &&
        p.account === lease?.accountId &&
        p.session === lease?.id &&
        p.scope === scope
      ) {
        currentPending.current = p;
        setPending(p);
      } else sessionStorage.removeItem(storageKey);
    } catch (e) {
      setError(e);
    }
    setReady(true);
    return () => {
      generation.current++;
      active.current = false;
    };
  }, [storageKey, lease, scope]);
  const execute = async (p: Pending) => {
    if (running.current) return;
    const signal = getSignal(),
      ticket = generation.current;
    running.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const a = assertSessionWriteLease(lease, p.account);
      if (a.id !== p.session || p.scope !== scope)
        throw new Error("session_changed");
      const result = await discussionRequest<Record<string, unknown>>(
        p.path,
        {
          baseUrl:
            process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim() ||
            "/api",
          fetch: operatorFetch,
          signal: AbortSignal.any([signal, a.signal]),
        },
        { payload: p.payload, key: p.key, csrfToken: a.csrfToken },
      );
      assertSessionWriteLease(lease);
      signal.throwIfAborted();
      sessionStorage.removeItem(storageKey);
      currentPending.current = null;
      if (active.current && ticket === generation.current) {
        setPending(null);
        setReceipt(result);
        settled.current();
      }
      return result;
    } catch (e) {
      if (active.current && ticket === generation.current && !signal.aborted) {
        setError(e);
        if (e instanceof ApiClientError && e.code && definitive.has(e.code)) {
          sessionStorage.removeItem(storageKey);
          currentPending.current = null;
          setPending(null);
          settled.current();
          if ([401, 403].includes(e.status)) requestSessionRecheck();
        }
      }
      return undefined;
    } finally {
      running.current = false;
      if (active.current && ticket === generation.current) setBusy(false);
    }
  };
  const send = async (path: string, payload: DiscussionWritePayload) => {
    if (!ready || running.current || currentPending.current) return;
    try {
      const a = assertSessionWriteLease(lease);
      const p: Pending = {
        path,
        payload: structuredClone(payload),
        key: crypto.randomUUID(),
        account: a.accountId,
        session: a.id,
        scope,
      };
      sessionStorage.setItem(storageKey, JSON.stringify(p));
      currentPending.current = p;
      setPending(p);
      return await execute(p);
    } catch (e) {
      setError(e);
      return undefined;
    }
  };
  return {
    receipt,
    send,
    retry: () => (pending ? execute(pending) : Promise.resolve(undefined)),
    pending,
    busy,
    error,
    ready,
    blocked: !ready || busy || pending !== null,
  };
}
export function discussionError(error: unknown, zh: boolean) {
  const code =
    error instanceof ApiClientError
      ? error.code
      : error instanceof Error
        ? error.message
        : undefined;
  const messages: Record<string, [string, string]> = {
    access_changed: [
      "权限已变化，请返回列表重新选择活动。",
      "Access changed. Return to the activity list.",
    ],
    session_changed: [
      "会话已变化，请重新登录。",
      "Your session changed. Sign in again.",
    ],
    resource_not_found: [
      "权限已变化或内容不可访问，请返回列表。",
      "Access changed or content is unavailable. Return to the list.",
    ],
    stale_version: [
      "内容已变化。已刷新当前事实；草稿保留，请核对后重新编辑。",
      "Content changed. Current facts refreshed; your draft is preserved. Review before editing again.",
    ],
    invalid_state: [
      "当前状态不允许此操作。已刷新，未提交的文字仍保留。",
      "This action is unavailable in the current state. Refreshed; unsent text is preserved.",
    ],
    nickname_required: [
      "请先到个人中心设置昵称，草稿会保留。",
      "Set a nickname in your profile first. Your draft is preserved.",
    ],
    identity_ambiguous: [
      "名单姓名或学号有冲突，请联系教师核对，或明确选择昵称／匿名。",
      "Roster identity conflicts. Contact your teacher or explicitly choose nickname/anonymous.",
    ],
    unauthenticated: [
      "会话已变化，请重新登录。",
      "Your session changed. Sign in again.",
    ],
    csrf_invalid: [
      "会话验证失败，请刷新并重新登录。",
      "Session verification failed. Refresh and sign in again.",
    ],
    request_invalid: ["请检查输入内容。", "Check the input."],
    idempotency_key_reused: [
      "原请求与恢复内容不一致，请保留现场联系教师。",
      "Recovery no longer matches the original request. Keep this page and contact your teacher.",
    ],
  };
  return code && messages[code]
    ? messages[code]![zh ? 0 : 1]
    : zh
      ? "暂时无法确认结果。请检查网络；未决操作只能恢复原请求。"
      : "The result could not be confirmed. Check the connection; recover the original pending request.";
}
