"use client";

import { useEffect, useState } from "react";
import type { ReturnableClassSessionList } from "@classroom-tool/api-client";
import { useI18n } from "../_components/i18n";
import { Button, Notice } from "../_components/ui";
import { ClassroomCover, ClassroomCoverPlaceholder } from "./classroom-cover";
import styles from "./classroom-lobby.module.css";
import { loadReturnableClassSessions } from "./student-client";

export function ReturnableClassSessions({
  busy,
  accountId,
  onReturn,
}: {
  readonly busy: boolean;
  readonly accountId: string;
  readonly onReturn: (classSessionId: string) => void;
}) {
  const { t, locale } = useI18n();
  const [sessions, setSessions] =
    useState<ReturnableClassSessionList["class_sessions"]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setSessions(undefined);
    setFailed(false);
    void loadReturnableClassSessions(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setSessions(result.class_sessions);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [attempt, accountId]);
  if (!sessions?.length)
    return (
      <section
        className={styles.card}
        aria-label={locale === "zh-CN" ? "当前课堂" : "Current classroom"}
      >
        <div className={styles.content}>
          <div className={styles.copy}>
            <h2>{locale === "zh-CN" ? "当前课堂" : "Current classroom"}</h2>
            {failed ? (
              <Notice tone="error">
                <p>{t("student.reentry.failed")}</p>
              </Notice>
            ) : !sessions ? (
              <p role="status">{t("student.reentry.loading")}</p>
            ) : (
              <p>
                {locale === "zh-CN"
                  ? "暂无可返回的课堂。使用上方二维码或访问码进入课堂。"
                  : "No classroom to return to. Use the scan or code button above to join."}
              </p>
            )}
          </div>
          <ClassroomCoverPlaceholder
            loading={!sessions && !failed}
            failed={failed}
          />
        </div>
        {failed ? (
          <div className={styles.footer}>
            <p>
              {locale === "zh-CN"
                ? "重新加载当前课堂"
                : "Reload your current classroom"}
            </p>
            <Button
              disabled={busy}
              onClick={() => setAttempt((value) => value + 1)}
            >
              {t("student.reentry.retry")}
            </Button>
          </div>
        ) : null}
      </section>
    );
  const first = sessions[0]!;
  return (
    <section
      className={styles.card}
      aria-label={locale === "zh-CN" ? "当前课堂" : "Current classroom"}
    >
      <div className={styles.content}>
        <div className={styles.copy}>
          <small className={styles.badge}>
            {locale === "zh-CN"
              ? "进行中 · 已签到"
              : "In progress · Checked in"}
          </small>
          <h2>{first.title}</h2>
          <p>{first.course_name}</p>
        </div>
        <ClassroomCover
          accountId={accountId}
          courseId={first.course_id}
          classSessionId={first.class_session_id}
        />
      </div>
      <div className={styles.footer}>
        <p>
          {locale === "zh-CN"
            ? "继续当前课堂的学习"
            : "Continue learning in your classroom"}
        </p>
        <Button
          aria-label={t("student.reentry.action")}
          disabled={busy}
          onClick={() => onReturn(first.class_session_id)}
        >
          {t("student.reentry.action")} →
        </Button>
      </div>
      {sessions.length > 1 ? (
        <details className={styles.otherClasses}>
          <summary>
            {locale === "zh-CN"
              ? `其他可返回课堂（${sessions.length - 1}）`
              : `Other classrooms (${sessions.length - 1})`}
          </summary>
          <ul>
            {sessions.slice(1).map((session) => (
              <li key={session.class_session_id}>
                <p>
                  {session.course_name} · {session.title}
                </p>
                <Button
                  disabled={busy}
                  onClick={() => onReturn(session.class_session_id)}
                >
                  {t("student.reentry.action")}
                </Button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
