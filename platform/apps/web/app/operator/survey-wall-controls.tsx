"use client";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import {
  ApiClientError,
  controlSurveyWall,
  getExitPulseResults,
  getLivePollResults,
  type SurveyWall,
  type SurveyWallControlRequest,
} from "@classroom-tool/api-client";
import { useEffect, useRef, useState } from "react";
import { readSessionCsrfToken } from "../_components/auth/session-client";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { useI18n } from "../_components/i18n";
import {
  SurveyWallGrid,
  type WallResultQuestion,
} from "../_components/survey-wall-grid";
import { Button, Notice } from "../_components/ui";
import styles from "../_components/survey-wall.module.css";
import { clientOptions } from "./operator-client";

type Snapshot = {
  readonly wall?: SurveyWall | undefined;
  readonly questions: readonly WallResultQuestion[];
  readonly wall_hidden_cards?:
    | readonly {
        readonly card_id: string;
        readonly question_id: string;
        readonly text: string;
      }[]
    | undefined;
};
type Pending = {
  readonly body: SurveyWallControlRequest;
  readonly key: string;
};

export function SurveyWallControls({
  courseId,
  activityId,
  activityKind,
  initial,
  preparedQuestionId,
  onPresentQuestion,
  presentationDisabled = false,
  managementDisabled = false,
  displayingResults = false,
  displayMode,
  onBusyChange,
  additionalActions,
}: {
  readonly courseId: string;
  readonly activityId: string;
  readonly activityKind: "live_poll" | "exit_pulse";
  readonly initial: Snapshot;
  readonly preparedQuestionId?: string | null;
  readonly onPresentQuestion?: (control: SurveyWallControlRequest) => void;
  readonly presentationDisabled?: boolean;
  readonly managementDisabled?: boolean;
  readonly displayingResults?: boolean;
  readonly displayMode?: string;
  readonly onBusyChange?: (busy: boolean) => void;
  readonly additionalActions?: import("react").ReactNode;
}) {
  const writeLease = useSessionWriteLease();

  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  const [snapshot, setSnapshot] = useState<Snapshot | undefined>(initial);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending>();
  const [failure, setFailure] = useState(false);
  const alive = useRef(false);
  const busyRef = useRef(false);
  const refreshRef = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    alive.current = true;
    const controller = new AbortController();
    let reading = false;
    const refresh = async () => {
      if (reading || controller.signal.aborted) return;
      reading = true;
      try {
        const next = await (activityKind === "live_poll"
          ? getLivePollResults(courseId, activityId, {
              ...clientOptions,
              signal: controller.signal,
            })
          : getExitPulseResults(courseId, activityId, {
              ...clientOptions,
              signal: controller.signal,
            }));
        if (!controller.signal.aborted) {
          setSnapshot({
            wall: next.wall,
            questions: next.questions,
            wall_hidden_cards: next.wall_hidden_cards,
          });
          setFailure(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setSnapshot(undefined);
          setFailure(true);
        }
      } finally {
        reading = false;
      }
    };
    refreshRef.current = refresh;
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2_000);
    const removeBoundary = subscribeSessionBoundary(() => {
      controller.abort();
      setSnapshot(undefined);
      setPending(undefined);
    });
    return () => {
      alive.current = false;
      controller.abort();
      window.clearInterval(timer);
      removeBoundary();
    };
  }, [activityId, activityKind, courseId]);
  async function execute(command: Pending) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setPending(command);
    setFailure(false);
    try {
      await controlSurveyWall(
        courseId,
        activityId,
        command.body,
        readSessionCsrfToken(writeLease),
        command.key,
        clientOptions,
      );
      if (!alive.current) return;
      setPending(undefined);
      await refreshRef.current();
    } catch (error) {
      if (!alive.current) return;
      setFailure(true);
      if (error instanceof ApiClientError && error.status < 500)
        setPending(undefined);
      await refreshRef.current();
    } finally {
      if (alive.current) setBusy(false);
      busyRef.current = false;
    }
  }
  function issue(
    action: SurveyWallControlRequest["action"],
    target?: { question_id?: string; card_id?: string },
  ) {
    if (!snapshot?.wall || busyRef.current || pending) return;
    void execute({
      key: crypto.randomUUID(),
      body: {
        activity_kind: activityKind,
        expected_revision: snapshot.wall.revision,
        action,
        ...target,
      },
    });
  }
  useEffect(() => {
    onBusyChange?.(busy || !!pending);
    return () => onBusyChange?.(false);
  }, [busy, pending, onBusyChange]);
  const wall = snapshot?.wall;
  const preparedIndex =
    snapshot?.questions.findIndex(
      (question) => question.question_id === preparedQuestionId,
    ) ?? -1;
  const pageIndex = wall?.focused_question_id
    ? (snapshot?.questions.findIndex(
        (q) => q.question_id === wall.focused_question_id,
      ) ?? -1) + 1
    : 0;
  function selectPage(index: number) {
    const question = snapshot?.questions[index - 1];
    if (question) issue("focus", { question_id: question.question_id });
    else issue("show_all");
  }
  return (
    <section
      className={styles.controls}
      aria-label={zh ? "大屏展示控制" : "Display presentation controls"}
    >
      <h3>{zh ? "投影到大屏" : "Present on display"}</h3>
      {onPresentQuestion ? (
        <div data-prepared-projection>
          <p>
            {zh ? "当前大屏：" : "Current display: "}
            {displayingResults
              ? pageIndex
                ? `${zh ? "第" : "Question "}${pageIndex}${zh ? "题结果" : " results"}`
                : zh
                  ? "回答概况"
                  : "Overview"
              : displayMode === "slides"
                ? zh
                  ? "课件"
                  : "Slides"
                : displayMode === "activity"
                  ? zh
                    ? "活动题目"
                    : "Activity questions"
                  : zh
                    ? "其他课堂内容"
                    : "Other classroom content"}
          </p>
          <strong>
            {zh ? "准备展示：" : "Ready to show: "}
            {preparedIndex < 0
              ? zh
                ? "回答概况"
                : "Overview"
              : `${zh ? "第" : "Question "}${preparedIndex + 1}${zh ? "题结果" : " results"}`}
          </strong>
          <Button
            prominent
            disabled={
              presentationDisabled ||
              failure ||
              !wall ||
              busy ||
              !!pending ||
              (preparedQuestionId !== null && preparedIndex < 0)
            }
            onClick={() => {
              if (!wall) return;
              onPresentQuestion({
                activity_kind: activityKind,
                expected_revision: wall.revision,
                action: preparedQuestionId ? "focus" : "show_all",
                ...(preparedQuestionId
                  ? { question_id: preparedQuestionId }
                  : {}),
              });
            }}
          >
            {preparedIndex < 0
              ? zh
                ? "展示回答概况"
                : "Show overview"
              : `${zh ? "展示第" : "Show question "}${preparedIndex + 1}${zh ? "题结果" : " results"}`}
          </Button>
          {additionalActions}
        </div>
      ) : null}
      {failure ? (
        <Notice tone="warning">
          {zh
            ? "正在核对服务器状态，请稍候再操作。"
            : "Checking the server state. Please wait before acting again."}
        </Notice>
      ) : null}
      {pending && !busy ? (
        <Button onClick={() => void execute(pending)}>
          {zh ? "重试刚才的操作" : "Retry the last action"}
        </Button>
      ) : null}
      <details
        data-wall-management
        onKeyDown={(event) => {
          if (event.key === "Escape" && event.currentTarget.open) {
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }
        }}
      >
        <summary>
          {zh
            ? "轮播与文字管理（立即生效）"
            : "Cards and rotation (changes display)"}
        </summary>
        <div data-wall-management-body>
          <p>
            {zh
              ? "下方直接控制结果展示页，操作会立即生效。"
              : "The controls below immediately change the result presentation."}
          </p>
          {wall ? (
            <>
              <div className={styles.toolbar}>
                {wall.questions.length > 0 ? (
                  <Button
                    disabled={managementDisabled || busy || Boolean(pending)}
                    onClick={() => issue(wall.paused ? "resume" : "pause")}
                  >
                    {wall.paused
                      ? zh
                        ? "继续轮播"
                        : "Resume cards"
                      : zh
                        ? "暂停轮播"
                        : "Pause cards"}
                  </Button>
                ) : null}
                <Button
                  variant="secondary"
                  disabled={managementDisabled || busy || Boolean(pending)}
                  onClick={() => selectPage(Math.max(0, pageIndex - 1))}
                >
                  {zh ? "上一页" : "Previous page"}
                </Button>
                <Button
                  variant="secondary"
                  disabled={managementDisabled || busy || Boolean(pending)}
                  onClick={() =>
                    selectPage(
                      Math.min(snapshot.questions.length, pageIndex + 1),
                    )
                  }
                >
                  {zh ? "下一页" : "Next page"}
                </Button>
                <label>
                  {zh ? "展示范围" : "Show"}
                  <select
                    aria-label={zh ? "展示范围" : "Show"}
                    disabled={managementDisabled || busy || Boolean(pending)}
                    value={wall.focused_question_id ?? ""}
                    onChange={(event) =>
                      event.target.value
                        ? issue("focus", { question_id: event.target.value })
                        : issue("show_all")
                    }
                  >
                    <option value="">
                      {zh
                        ? "回答概况（首页）"
                        : "Response overview (first page)"}
                    </option>
                    {snapshot.questions.map((question, index) => (
                      <option
                        key={question.question_id}
                        value={question.question_id}
                      >
                        {index + 1}. {question.prompt}
                      </option>
                    ))}
                  </select>
                </label>
                {wall.questions.length > 0 ? (
                  <>
                    <Button
                      variant="secondary"
                      disabled={managementDisabled || busy || Boolean(pending)}
                      onClick={() => issue("previous")}
                    >
                      {zh ? "上一组文字" : "Previous text group"}
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={managementDisabled || busy || Boolean(pending)}
                      onClick={() => issue("next")}
                    >
                      {zh ? "下一组文字" : "Next text group"}
                    </Button>
                  </>
                ) : null}
              </div>
              <details>
                <summary>
                  {zh
                    ? "查看大屏卡片并隐藏回答"
                    : "Preview cards and hide responses"}
                </summary>
                <SurveyWallGrid
                  compact
                  questions={snapshot.questions}
                  wall={wall}
                  onHide={
                    managementDisabled || busy || pending
                      ? undefined
                      : (cardId) => issue("hide", { card_id: cardId })
                  }
                />
              </details>
              {snapshot.wall_hidden_cards?.length ? (
                <details>
                  <summary>
                    {zh ? "已隐藏的回答" : "Hidden responses"} (
                    {snapshot.wall_hidden_cards.length})
                  </summary>
                  <p>
                    {zh
                      ? "仅影响大屏展示，原回答与导出保持完整。"
                      : "Only the display changes. Original answers and exports stay complete."}
                  </p>
                  {snapshot.wall_hidden_cards.map((card) => (
                    <div key={card.card_id}>
                      <p>{card.text}</p>
                      <Button
                        variant="secondary"
                        disabled={
                          managementDisabled || busy || Boolean(pending)
                        }
                        onClick={() => issue("show", { card_id: card.card_id })}
                      >
                        {zh ? "恢复展示" : "Show again"}
                      </Button>
                    </div>
                  ))}
                </details>
              ) : null}
            </>
          ) : null}
        </div>
      </details>
    </section>
  );
}
