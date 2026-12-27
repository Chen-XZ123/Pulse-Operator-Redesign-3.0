"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { networkingIntent } from "./pending-intent";
import { ApiClientError } from "@classroom-tool/api-client";
import {
  networkingRequest,
  networkingPages,
  type NetworkingMe,
  type NetworkingSettings,
  type NetworkingGraph,
  type NetworkingConnection,
  type NetworkingInvitation,
  type NetworkingNotice,
  type NetworkingBlocked,
  type NetworkingCommand,
  type NetworkingRecommendations,
  type NetworkingRecommenders,
} from "@classroom-tool/api-client/networking-student";
import { useSessionWriteLease } from "../../_components/auth/use-write-lease";
import {
  assertSessionWriteLease,
  sessionWriteFetch,
} from "../../_components/auth/write-lease";
export function networkingError(error: unknown) {
  if (!(error instanceof ApiClientError)) return "连接中断，请重试。";
  const messages: Record<string, string> = {
    networking_stale_version:
      "资料已在其他页面变更。已重新读取，请检查后重新编辑。",
    networking_source_invalid:
      "资料来源已过期或许可已改变，请回原渠道刷新后重试。",
    networking_source_unavailable: "资料来源不可用，请回原渠道刷新。",
    networking_pending_exists: "双方已有待处理邀请，请在认识邀请中查看。",
    networking_cooldown: "暂时不能再次发送，请刷新资料查看可再次申请时间。",
    networking_paused: "活动尚未开放或已暂停，此操作暂不可用。",
    networking_not_participating: "请先完成资料并主动加入活动。",
    networking_ineligible: "当前没有有效参与资格，请联系老师核对名单。",
    networking_identity_conflict: "名单身份存在冲突，请联系老师核对。",
    networking_invitation_not_pending: "邀请已处理或失效，请查看最新列表。",
    networking_not_found: "内容已不可用，请刷新。",
    networking_already_connected: "你们已经认识，请在已认识中查看。",
    networking_invalid_input: "请检查字段长度、兴趣数量和微信格式。",
    unauthenticated: "会话已失效，请重新登录。",
  };
  return messages[error.code ?? ""] ?? "操作未完成，请刷新后检查状态。";
}
export interface Snapshot {
  me: NetworkingMe;
  settings: NetworkingSettings;
  connections: NetworkingConnection[];
  invitations: NetworkingInvitation[];
  notices: NetworkingNotice[];
  blocks: NetworkingBlocked[];
  recommenders: NetworkingRecommenders;
}
export function useNetworking() {
  const lease = useSessionWriteLease();
  const [data, setData] = useState<Snapshot>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const pending = useMemo(() => networkingIntent(lease?.signal), [lease]);
  const [unknown, setUnknown] = useState(Boolean(pending.current));
  const busyRef = useRef(false);
  const lifetime = useRef<AbortController>(new AbortController());
  const sequence = useRef(0);
  const [revision, setRevision] = useState(0);
  const options = useCallback(() => {
    const valid = assertSessionWriteLease(lease);
    return {
      baseUrl:
        process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim() ?? "/api",
      fetch: sessionWriteFetch,
      signal: AbortSignal.any([
        valid.signal,
        lifetime.current.signal,
        AbortSignal.timeout(15000),
      ]),
    };
  }, [lease]);
  const read = useCallback(
    <T>(path: string) => networkingRequest<T>(path, options()),
    [options],
  );
  const pages = useCallback(
    <T>(path: string) => networkingPages<T>(path, options()),
    [options],
  );
  const live = useCallback(
    () => !lifetime.current.signal.aborted && !lease?.signal.aborted,
    [lease],
  );
  const refresh = useCallback(async () => {
    const ticket = ++sequence.current;
    setLoading(true);
    setError("");
    // Discard private projections before reauthorization, including old contact details.
    setData(undefined);
    try {
      const [
        me,
        settings,
        connections,
        invitations,
        notices,
        blocks,
        recommenders,
      ] = await Promise.all([
        read<NetworkingMe>("/me"),
        read<NetworkingSettings>("/settings"),
        pages<NetworkingConnection>("/connections"),
        pages<NetworkingInvitation>("/invitations"),
        pages<NetworkingNotice>("/notices"),
        pages<NetworkingBlocked>("/blocked"),
        read<NetworkingRecommenders>("/recommenders"),
      ]);
      if (ticket === sequence.current && live()) {
        setData({
          me,
          settings,
          connections,
          invitations,
          notices,
          blocks,
          recommenders,
        });
        setRevision((v) => v + 1);
      }
    } catch (e) {
      if (ticket === sequence.current && live()) setError(networkingError(e));
    } finally {
      if (ticket === sequence.current && live()) setLoading(false);
    }
  }, [read, pages, live]);
  useEffect(() => {
    lifetime.current = new AbortController();
    const clear = () => {
      sequence.current++;
      setData(undefined);
      pending.current = undefined;
      setUnknown(false);
      setError("会话已改变，请重新进入活动。");
    };
    lease?.signal.addEventListener("abort", clear);
    void refresh();
    return () => {
      lifetime.current.abort();
      lease?.signal.removeEventListener("abort", clear);
      // Keep unresolved intent for a remount under the same session lease.
    };
  }, [refresh, lease, pending]);
  const command = async (payload?: NetworkingCommand) => {
    if (busyRef.current || (pending.current && payload)) return false;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const valid = assertSessionWriteLease(lease);
      if (!pending.current && payload)
        pending.current = {
          payload: structuredClone(payload),
          key: crypto.randomUUID(),
        };
      if (!pending.current) return false;
      await networkingRequest("/commands", options(), {
        ...pending.current,
        csrfToken: valid.csrfToken,
      });
      if (!live()) return false;
      pending.current = undefined;
      setUnknown(false);
      await refresh();
      return true;
    } catch (e) {
      if (!live()) return false;
      const uncertain = !(e instanceof ApiClientError) || e.status >= 500;
      if (uncertain) {
        setUnknown(true);
        setError(
          "结果尚未确认。请使用“确认原操作结果”重试同一操作；不要重复创建请求。",
        );
      } else {
        pending.current = undefined;
        setUnknown(false);
        await refresh();
        setError(networkingError(e));
      }
      return false;
    } finally {
      busyRef.current = false;
      if (live()) setBusy(false);
    }
  };
  return {
    data,
    loading,
    error,
    busy,
    unknown,
    revision,
    command,
    refresh,
    read,
    pages,
    live,
  };
}
export type NetworkingState = ReturnType<typeof useNetworking>;
export type { NetworkingGraph, NetworkingRecommendations };
