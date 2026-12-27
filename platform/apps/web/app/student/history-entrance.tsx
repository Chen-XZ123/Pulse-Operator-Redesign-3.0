"use client";

import { useEffect, useState } from "react";
import { listStudentCourses } from "@classroom-tool/api-client";
import { readOwnedQuiz } from "../../lib/quiz/client";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { useI18n } from "../_components/i18n";
import { Button } from "../_components/ui";
import { ClassroomCover, ClassroomCoverPlaceholder } from "./classroom-cover";
import { learningClient } from "./learning-client";
import styles from "./classroom-lobby.module.css";

type Preview = {
  courseId: string;
  courseName: string;
  classSessionId?: string;
};

export function HistoryEntrance({
  accountId,
  onOpen,
}: {
  accountId: string;
  onOpen: () => void;
}) {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  const [preview, setPreview] = useState<Preview>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setPreview(undefined);
    setLoading(true);
    setFailed(false);
    const remove = subscribeSessionBoundary(() => {
      controller.abort();
      setPreview(undefined);
      setLoading(false);
    });
    // Preview the same first course used by the history list; never aggregate
    // multiple courses or use the visual draft's example cover.
    void readOwnedQuiz(accountId, controller.signal, listStudentCourses)
      .then(async ({ courses }) => {
        const course = courses[0];
        if (!course) return;
        const history = await learningClient.history(
          accountId,
          course.course_id,
          controller.signal,
        );
        const latest = history.classes
          .filter((item) => item.deck_id)
          .sort((a, b) => b.completed_at.localeCompare(a.completed_at))[0];
        if (!controller.signal.aborted)
          setPreview({
            courseId: course.course_id,
            courseName: course.display_name,
            ...(latest ? { classSessionId: latest.class_session_id } : {}),
          });
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      remove();
      controller.abort();
    };
  }, [accountId]);

  return (
    <section
      className={styles.historyArea}
      aria-labelledby="hall-history-title"
    >
      <h2 id="hall-history-title" className={styles.sectionTitle}>
        {zh ? "历史课堂" : "Classroom history"}
      </h2>
      <article className={`${styles.card} ${styles.historyCard}`}>
        <div className={styles.content}>
          <div className={styles.copy}>
            <span className={`${styles.badge} ${styles.historyBadge}`}>
              {zh ? "历史课堂" : "Classroom history"}
            </span>
            <h3>{zh ? "我的历史课堂" : "My classroom history"}</h3>
            <p>
              {preview?.courseName ??
                (zh ? "已发布的课堂与课件" : "Published classes and slides")}
            </p>
          </div>
          {preview?.classSessionId ? (
            <ClassroomCover
              accountId={accountId}
              courseId={preview.courseId}
              classSessionId={preview.classSessionId}
            />
          ) : (
            <ClassroomCoverPlaceholder loading={loading} failed={failed} />
          )}
        </div>
        <div className={styles.footer}>
          <p>
            {zh
              ? "回顾已发布的课堂与课件"
              : "Review published classes and slides"}
          </p>
          <Button onClick={onOpen}>
            {zh ? "查看历史课堂" : "View classroom history"} →
          </Button>
        </div>
      </article>
    </section>
  );
}
