"use client";

import type {
  SurveyWall,
  TeacherControlState,
} from "@classroom-tool/api-client";
import { useI18n } from "../_components/i18n";
import { useServerRemainingSeconds } from "../_components/server-deadline";
import {
  SurveyWallGrid,
  type WallResultQuestion,
} from "../_components/survey-wall-grid";
import styles from "../_components/survey-wall.module.css";

export function SurveyWallDisplay({
  historical,
  resultsVisible = false,
  teacherControl,
  title,
  phaseLabel,
  responseCount,
  questions,
  wall,
  open,
  closesAt,
  serverTime,
  activityKind,
}: {
  readonly historical?: boolean | undefined;
  readonly resultsVisible?: boolean;
  readonly teacherControl?: TeacherControlState | undefined;
  readonly title: string;
  readonly phaseLabel: string;
  readonly responseCount: number;
  readonly questions: readonly WallResultQuestion[];
  readonly wall?: SurveyWall | undefined;
  readonly open: boolean;
  readonly closesAt: string | null;
  readonly serverTime: string;
  readonly activityKind: "exit_pulse" | "live_poll";
}) {
  const { locale, t } = useI18n();
  const remainingSeconds = useServerRemainingSeconds({
    closesAt: teacherControl?.timer_deadline ?? closesAt,
    pausedRemainingMs: teacherControl?.timer_paused
      ? teacherControl.timer_remaining_ms
      : null,
    open,
    serverTime,
  });
  const remainingTime = `${Math.floor(remainingSeconds / 60)}:${String(remainingSeconds % 60).padStart(2, "0")}`;
  const zh = locale === "zh-CN";
  return (
    <section
      className={styles.display}
      data-display-live="true"
      data-display-survey-wall={activityKind}
    >
      <header className={styles.displayHeader}>
        <div className={styles.displayIdentity}>
          <h1>{title}</h1>
          <h2 className={styles.displayPhase}>
            {resultsVisible
              ? wall?.focused_question_id
                ? phaseLabel
                : zh
                  ? "回答概况"
                  : "Response overview"
              : open
                ? phaseLabel
                : zh
                  ? "作答已结束 · 等待老师公布"
                  : "Responses closed · Waiting for publication"}
          </h2>
        </div>
        {open && closesAt ? (
          <strong
            className={styles.displayTimer}
            aria-label={t("display.projection.remaining", {
              time: remainingTime,
            })}
          >
            {remainingTime}
          </strong>
        ) : null}
      </header>
      {historical ? (
        <p role="status">{t("teacherControl.historical")}</p>
      ) : null}
      <SurveyWallGrid
        questions={questions}
        wall={wall}
        resultsVisible={resultsVisible}
      />
      <footer className={styles.displayFooter}>
        <span>
          {resultsVisible
            ? `${responseCount} ${zh ? "份回答" : "responses"}`
            : zh
              ? "请在自己的设备上作答"
              : "Answer on your device"}
        </span>
        {resultsVisible &&
        wall &&
        questions.some((question) => question.type === "free_text") ? (
          <span>
            {wall.paused
              ? zh
                ? "卡片轮播已暂停"
                : "Card rotation paused"
              : zh
                ? "每 10 秒自动翻页"
                : "Cards advance every 10 seconds"}
          </span>
        ) : null}
      </footer>
    </section>
  );
}
