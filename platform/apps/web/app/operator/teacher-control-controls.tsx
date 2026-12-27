"use client";

import type {
  TeacherControlState,
  TeacherControlSurveyRequest,
} from "@classroom-tool/api-client";
import { useId, useState } from "react";
import { useI18n } from "../_components/i18n";
import { Button } from "../_components/ui";
import styles from "./operator.module.css";

export function TeacherControlControls({
  control,
  state,
  busy,
  canReopen = true,
  canReveal = false,
  onAction,
  activityControls = true,
  compact = false,
}: {
  readonly control: TeacherControlState | undefined;
  readonly state: string;
  readonly busy: boolean;
  readonly canReopen?: boolean;
  readonly canReveal?: boolean;
  readonly activityControls?: boolean;
  readonly compact?: boolean;
  readonly onAction: (
    action: TeacherControlSurveyRequest["action"],
    seconds?: number,
  ) => void;
}) {
  const { t, locale } = useI18n();
  const id = useId();
  const [minutes, setMinutes] = useState("1");
  if (state === "lobby" || state === "draft") return null;
  return (
    <div data-teacher-controls className={styles.teacherControls}>
      {activityControls ? (
        <fieldset
          data-control-group="activity"
          disabled={busy}
          className={styles.controlGroup}
        >
          <legend>{t("teacherControl.activity")}</legend>
          {state === "open" ? (
            <Button
              variant="secondary"
              onClick={() =>
                onAction(control?.activity_paused ? "resume" : "pause")
              }
            >
              {t(
                control?.activity_paused
                  ? "teacherControl.resumeActivity"
                  : "teacherControl.pauseActivity",
              )}
            </Button>
          ) : null}
          {state === "locked" || state === "closed" ? (
            <Button
              disabled={!canReopen}
              variant="secondary"
              onClick={() => onAction("reopen")}
            >
              {t("teacherControl.reopen")}
            </Button>
          ) : null}
          {canReveal && !control?.results_revealed ? (
            <Button onClick={() => onAction("reveal")}>
              {t("teacherControl.reveal")}
            </Button>
          ) : null}
          {control?.activity_paused ? (
            <p role="status">{t("teacherControl.pausedNotice")}</p>
          ) : null}
        </fieldset>
      ) : null}
      {state !== "ended" && state !== "closed" ? (
        <fieldset
          data-control-group="timer"
          disabled={busy}
          className={styles.controlGroup}
        >
          <legend>{t("teacherControl.timer")}</legend>
          <p title={t("teacherControl.timerHint")}>
            {compact
              ? locale === "zh-CN"
                ? "到时仅提醒"
                : "Reminder only"
              : t("teacherControl.timerHint")}
          </p>
          <Button
            variant="secondary"
            onClick={() =>
              onAction(control?.timer_paused ? "timer-resume" : "timer-pause")
            }
          >
            {t(
              control?.timer_paused
                ? "teacherControl.resumeTimer"
                : "teacherControl.pauseTimer",
            )}
          </Button>
          <Button
            variant="secondary"
            onClick={() => onAction("timer-adjust", -30)}
          >
            {t("teacherControl.subtract")}
          </Button>
          <Button
            variant="secondary"
            onClick={() => onAction("timer-adjust", 30)}
          >
            {t("teacherControl.add")}
          </Button>
          <div data-timer-reset className={styles.timerReset}>
            <label htmlFor={id}>{t("teacherControl.resetMinutes")}</label>
            <input
              id={id}
              type="number"
              min="1"
              max="180"
              step="1"
              value={minutes}
              onChange={(event) => setMinutes(event.target.value)}
            />
            <Button
              variant="secondary"
              disabled={
                !Number.isInteger(Number(minutes)) ||
                Number(minutes) < 1 ||
                Number(minutes) > 180
              }
              onClick={() => onAction("timer-reset", Number(minutes) * 60)}
            >
              {t("teacherControl.resetTimer")}
            </Button>
          </div>
          <Button
            variant="secondary"
            onClick={() =>
              onAction(control?.timer_muted ? "timer-unmute" : "timer-mute")
            }
          >
            {t(
              control?.timer_muted
                ? "teacherControl.unmute"
                : "teacherControl.mute",
            )}
          </Button>
        </fieldset>
      ) : null}
    </div>
  );
}
