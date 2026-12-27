"use client";

import type { ClassSessionView } from "@classroom-tool/api-client";
import type { ReactNode } from "react";
import { useI18n } from "../_components/i18n";
import { Button, Notice, StatusBadge } from "../_components/ui";
import styles from "./library-workflow.module.css";

export function LibraryClassTarget({
  session,
  blockedReason,
  onChangeClass,
  children,
}: {
  session?: ClassSessionView | undefined;
  blockedReason?: string | undefined;
  onChangeClass?: (() => void) | undefined;
  children?: ReactNode;
}) {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  const states = {
    draft: zh ? "待开始" : "Draft",
    check_in_open: zh ? "签到中" : "Check-in open",
    active: zh ? "上课中" : "In progress",
    completed: zh ? "已结束" : "Completed",
  };
  const reason =
    blockedReason ??
    (!session
      ? zh
        ? "请先在顶部选择当前课堂；仍可新建、导入、编辑和预览资源。"
        : "Choose the current classroom above. You can still create, import, edit and preview resources."
      : undefined);
  return (
    <section
      className={styles.target}
      aria-label={zh ? "添加到当前课堂" : "Add to current classroom"}
    >
      <div className={styles.targetMain}>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          aria-hidden="true"
        >
          <path d="m5 3 16 9-16 9Z" />
        </svg>
        <div className={styles.targetCopy}>
          <span className={styles.targetLabel}>
            {zh ? "添加到当前课堂" : "Add to current classroom"}
          </span>
          <strong className={styles.targetTitle}>
            {session?.title ?? (zh ? "尚未选择课堂" : "No classroom selected")}
          </strong>
        </div>
        {session ? (
          <StatusBadge tone={session.state === "active" ? "success" : "info"}>
            {states[session.state]}
          </StatusBadge>
        ) : null}
      </div>
      <div className={styles.targetActions}>
        {children}
        {onChangeClass ? (
          <Button variant="quiet" onClick={onChangeClass}>
            {session
              ? zh
                ? "更换课堂 ↑"
                : "Change classroom ↑"
              : zh
                ? "选择课堂 ↑"
                : "Choose classroom ↑"}
          </Button>
        ) : null}
      </div>
      {reason ? <p className={styles.blocked}>{reason}</p> : null}
    </section>
  );
}

export function LibraryResultNotice({
  message,
  onView,
}: {
  message: string;
  onView?: (() => void) | undefined;
}) {
  const { locale } = useI18n();
  return (
    <Notice tone="success" announce>
      <span className={styles.result}>
        <span>{message}</span>
        {onView ? (
          <Button variant="quiet" onClick={onView}>
            {locale === "zh-CN" ? "查看课堂备课" : "View classroom preparation"}
          </Button>
        ) : null}
      </span>
    </Notice>
  );
}
