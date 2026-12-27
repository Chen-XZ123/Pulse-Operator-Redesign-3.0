"use client";
import { useCallback, useEffect, useState } from "react";
import {
  getStudentDeckCover,
  type TeachingConsolePublicState,
} from "@classroom-tool/api-client";
import { readOwnedQuiz } from "../../lib/quiz/client";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { useI18n } from "../_components/i18n";
import { learningClient } from "./learning-client";
import { LearningSlideStage } from "./learning-slide-stage";
import styles from "./classroom-lobby.module.css";

export function ClassroomCoverPlaceholder({
  loading = false,
  failed = false,
}: {
  loading?: boolean;
  failed?: boolean;
}) {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  return (
    <div className={styles.cover}>
      <span>
        {loading
          ? zh
            ? "加载课件封面…"
            : "Loading cover…"
          : failed
            ? zh
              ? "封面暂不可用"
              : "Cover unavailable"
            : zh
              ? "暂无课件封面"
              : "No slide cover"}
      </span>
    </div>
  );
}

export function ClassroomCover({
  accountId,
  courseId,
  classSessionId,
}: {
  accountId: string;
  courseId: string;
  classSessionId: string;
}) {
  const { locale } = useI18n();
  const [cover, setCover] =
    useState<Awaited<ReturnType<typeof getStudentDeckCover>>>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setCover(undefined);
    setLoading(true);
    setFailed(false);
    const remove = subscribeSessionBoundary(() => {
      controller.abort();
      setCover(undefined);
      setLoading(false);
    });
    void readOwnedQuiz(accountId, controller.signal, (options) =>
      getStudentDeckCover(courseId, classSessionId, options),
    )
      .then((value) => {
        if (!controller.signal.aborted) setCover(value);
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
  }, [accountId, courseId, classSessionId]);
  const assetLoader = useCallback(
    (
      _deck: string,
      id: string,
      signal: AbortSignal,
      onProgress: () => void,
    ) => {
      if (!cover?.deck) return Promise.reject(new Error("No cover"));
      return learningClient.asset(
        { accountId, courseId, classSessionId },
        cover.deck.deck_id,
        cover.deck.version_id,
        id,
        signal,
        onProgress,
      );
    },
    [accountId, courseId, classSessionId, cover],
  );
  const deck = cover?.deck,
    first = deck?.package.slides[0];
  const state: TeachingConsolePublicState | undefined =
    deck && first
      ? {
          class_session_id: classSessionId,
          revision: 0,
          mode: "slides",
          deck_id: deck.deck_id,
          deck: {
            deck_id: deck.deck_id,
            package: deck.package,
            slide_id: first.id,
            step: first.steps,
          },
          activity: null,
          activity_id: null,
          activity_kind: null,
        }
      : undefined;
  return state ? (
    <div
      className={styles.cover}
      role="img"
      aria-label={locale === "zh-CN" ? "课件首页封面" : "First slide cover"}
    >
      <div className={styles.canvas} inert aria-hidden="true">
        <LearningSlideStage state={state} assetLoader={assetLoader} />
      </div>
    </div>
  ) : (
    <ClassroomCoverPlaceholder loading={loading} failed={failed} />
  );
}
