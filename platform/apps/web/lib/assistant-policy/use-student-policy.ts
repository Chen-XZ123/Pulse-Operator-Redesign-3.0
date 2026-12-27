"use client";

import {
  getStudentAssistantPolicy,
  type StudentAssistantPolicy,
} from "@classroom-tool/api-client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AssistantPolicyStateOwner,
  type AssistantPolicyRequest,
  type AssistantPolicyState,
} from "./state";
import { connectAssistantPolicy } from "./connection";
import { readOwnedAssistantPolicy } from "./client";

/** Observer only: existing reading, attendance and answering never depend on it. */
export function useStudentAssistantPolicy({
  accountId,
  courseId,
  context = "student-learning",
}: {
  readonly accountId: string;
  readonly courseId: string;
  /** A local page/purpose boundary, not a server purpose claim. */
  readonly context?: string;
}) {
  const key = JSON.stringify([accountId, courseId, context]);
  const activeKey = useRef(key);
  activeKey.current = key;
  const active = useRef<{
    key: string;
    owner: AssistantPolicyStateOwner<StudentAssistantPolicy>;
    refresh: () => void;
  } | null>(null);
  const [scoped, setScoped] = useState<{
    key: string;
    state: AssistantPolicyState<StudentAssistantPolicy>;
  }>({ key, state: { kind: "unknown", generation: 0 } });

  useEffect(() => {
    const owner = new AssistantPolicyStateOwner<StudentAssistantPolicy>();
    setScoped({ key, state: owner.current() });
    if (!accountId || !courseId) return;
    const remove = owner.subscribe(() => {
      if (activeKey.current === key) setScoped({ key, state: owner.current() });
    });
    const connection = connectAssistantPolicy({
      owner,
      read: (signal) =>
        readOwnedAssistantPolicy(accountId, signal, (options) =>
          getStudentAssistantPolicy(courseId, options),
        ),
    });
    const mounted = { key, owner, refresh: connection.refresh };
    active.current = mounted;
    return () => {
      remove();
      if (active.current === mounted) active.current = null;
      void connection.close().catch(() => undefined);
    };
  }, [accountId, courseId, key]);

  const beginRequest = useCallback(() => {
    const mounted = active.current;
    return mounted?.key === activeKey.current
      ? mounted.owner.beginRequest()
      : undefined;
  }, []);
  const isCurrent = useCallback((request: AssistantPolicyRequest) => {
    const mounted = active.current;
    return (
      mounted?.key === activeKey.current && mounted.owner.isCurrent(request)
    );
  }, []);
  const finishRequest = useCallback((request: AssistantPolicyRequest) => {
    active.current?.owner.finishRequest(request);
  }, []);
  const refresh = useCallback(() => active.current?.refresh(), []);
  return {
    state:
      scoped.key === key
        ? scoped.state
        : ({ kind: "unknown", generation: 0 } as const),
    beginRequest,
    isCurrent,
    finishRequest,
    refresh,
  };
}
