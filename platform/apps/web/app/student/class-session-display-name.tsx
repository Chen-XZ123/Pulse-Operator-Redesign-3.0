"use client";
import { useEffect } from "react";
import type { ClassSessionDisplayName } from "@classroom-tool/api-client";
import { loadDisplayName } from "./student-client";
import { Notice } from "../_components/ui";
import { useState } from "react";

/** Classroom compatibility reader. Global names are edited in Profile only. */
export function ClassSessionDisplayNamePanel({
  classSessionId,
  onFactChange,
  reloadGeneration,
}: {
  accountId: string;
  classSessionId: string;
  courseId: string;
  onFactChange: (fact: ClassSessionDisplayName | undefined) => void;
  participationRequired: boolean;
  reloadGeneration: number;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    void loadDisplayName(classSessionId, controller.signal)
      .then((fact) => {
        if (!controller.signal.aborted) onFactChange(fact);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFailed(true);
          onFactChange(undefined);
        }
      });
    return () => controller.abort();
  }, [classSessionId, onFactChange, reloadGeneration]);
  return failed ? (
    <Notice tone="error">暂时无法读取昵称，请重新进入课堂后重试。</Notice>
  ) : null;
}
