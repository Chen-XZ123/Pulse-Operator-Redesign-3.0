"use client";
import { downloadAnonymousSurveyExport } from "@classroom-tool/api-client";
import { useEffect, useRef, useState } from "react";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { useI18n } from "../_components/i18n";
import { Button, Notice } from "../_components/ui";
const baseUrl = process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim();
export function AnonymousExportControls({
  courseId,
  scopeId,
}: {
  readonly courseId: string;
  readonly scopeId: string;
}) {
  const { locale } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const operation = useRef<AbortController | null>(null);
  useEffect(() => {
    const remove = subscribeSessionBoundary(() => operation.current?.abort());
    return () => {
      remove();
      operation.current?.abort();
    };
  }, []);
  async function download(format: "csv" | "xlsx") {
    if (busy) return;
    operation.current?.abort();
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setError(false);
    try {
      const blob = await downloadAnonymousSurveyExport(
        courseId,
        scopeId,
        format,
        { ...(baseUrl ? { baseUrl } : {}), signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `anonymous-survey-results.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <div>
      <p>
        {locale === "zh-CN"
          ? "导出最终匿名回答，不包含身份、项目组或提交时间。"
          : "Export final anonymous responses without identities, project groups or submission times."}
      </p>
      {(["csv", "xlsx"] as const).map((format) => (
        <Button
          key={format}
          variant="secondary"
          disabled={busy}
          onClick={() => void download(format)}
        >
          {locale === "zh-CN"
            ? `导出 ${format.toUpperCase()}`
            : `Export ${format.toUpperCase()}`}
        </Button>
      ))}
      {error ? (
        <Notice tone="error" announce>
          {locale === "zh-CN"
            ? "下载未完成，请重试。"
            : "Download failed. Please retry."}
        </Notice>
      ) : null}
    </div>
  );
}
