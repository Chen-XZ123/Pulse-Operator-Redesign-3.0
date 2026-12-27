"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import * as api from "@classroom-tool/api-client";
import { readOwnedQuiz } from "../../lib/quiz/client";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { subscribeAnonymousInvalidation } from "../../lib/anonymous/session-vault";
import { useI18n } from "../_components/i18n";
import { Button, Notice } from "../_components/ui";
import { QuizAttempt } from "./quiz-panel";
import { SurveyForm } from "./survey-form";
import { LivePollPanel } from "./live-poll-panel";
import styles from "./student.module.css";

type Collection = Awaited<ReturnType<typeof api.listStudentClassroomSurveys>>;
type Item = {
  id: string;
  kind: "quiz" | "exit_pulse" | "live_poll";
  title: string;
  closed: boolean;
  published: boolean;
  anonymous: boolean;
};
type Status = "submitted" | "closed" | "current" | "unknown";

export function ClassroomActivities({
  accountId,
  courseId,
  sessionId,
  courseReference,
  displayNameReady,
  onAttemptConfirmed,
  onQuizAvailability,
  onPseudonymousRequirementChange,
  children,
}: {
  accountId: string;
  courseId: string;
  sessionId: string;
  courseReference: string;
  displayNameReady: boolean;
  onAttemptConfirmed: () => void;
  onQuizAvailability: (available: boolean, running: boolean) => void;
  onPseudonymousRequirementChange: (required: boolean) => void;
  children?: ReactNode;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  const [collection, setCollection] = useState<Collection>();
  const [quizzes, setQuizzes] = useState<api.QuizHeader[]>([]);
  const [states, setStates] = useState<Record<string, Status>>({});
  const [view, setView] = useState<"current" | "completed">("current");
  const [selected, setSelected] = useState("");
  const [failed, setFailed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const listScroll = useRef(0);
  const returnFocus = useRef("");
  const currentView = useRef(true);
  currentView.current = view === "current" && !selected;
  const focusHeading = () =>
    requestAnimationFrame(() => heading.current?.focus());
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const invalidate = () => {
      controller.abort();
      clearTimeout(timer);
      setCollection(undefined);
      setQuizzes([]);
      setStates({});
      setSelected("");
      onQuizAvailability(false, false);
    };
    const off = subscribeSessionBoundary(invalidate),
      cross = subscribeAnonymousInvalidation(invalidate);
    const poll = async () => {
      try {
        const [surveys, list] = await readOwnedQuiz(
          accountId,
          controller.signal,
          (options) =>
            Promise.all([
              api.listStudentClassroomSurveys(courseId, sessionId, options),
              api.listStudentQuizzes(courseId, sessionId, options),
            ]),
        );
        if (controller.signal.aborted) return;
        setCollection(surveys);
        setQuizzes(list.quizzes);
        setFailed(false);
        onQuizAvailability(
          list.quizzes.length > 0,
          list.quizzes.some((q) => q.state === "running"),
        );
      } catch (error) {
        if (!controller.signal.aborted) {
          setFailed(true);
          if (
            error instanceof api.ApiClientError &&
            [401, 403, 404].includes(error.status)
          ) {
            setCollection(undefined);
            setQuizzes([]);
            setStates({});
            setSelected("");
          }
        }
      }
      if (!controller.signal.aborted)
        timer = setTimeout(() => void poll(), 3000);
    };
    void poll();
    return () => {
      invalidate();
      off();
      cross();
    };
  }, [accountId, courseId, sessionId, onQuizAvailability]);
  useEffect(() => {
    onPseudonymousRequirementChange(
      [
        ...(collection?.exit_pulses ?? []),
        ...(collection?.live_polls ?? []),
      ].some(
        (survey) =>
          survey.state === "open" &&
          survey.participation_mode === "pseudonymous" &&
          !survey.submission,
      ),
    );
    return () => onPseudonymousRequirementChange(false);
  }, [collection, onPseudonymousRequirementChange]);
  const items: Item[] = [
    ...quizzes
      .filter((q) => q.state !== "ready")
      .map((q) => ({
        id: q.instance_id,
        kind: "quiz" as const,
        title: q.title[locale],
        closed: q.state === "ended",
        published: !!q.published_at,
        anonymous: false,
      })),
    ...(collection?.exit_pulses ?? []).map((s) => ({
      id: s.exit_pulse_instance_id,
      kind: "exit_pulse" as const,
      title: s.survey?.title ?? "Survey",
      closed: s.state === "closed",
      published: !!s.published_at,
      anonymous: s.participation_mode === "anonymous",
    })),
    ...(collection?.live_polls ?? []).flatMap((s) =>
      s.activity_kind === "live_poll"
        ? [
            {
              id: s.live_poll_instance_id,
              kind: "live_poll" as const,
              title: s.survey?.title ?? "Survey",
              closed: s.state === "closed",
              published: false,
              anonymous: s.participation_mode === "anonymous",
            },
          ]
        : [],
    ),
  ];
  const record = useCallback((id: string, state: Status) => {
    const focused = document.activeElement;
    if (
      currentView.current &&
      (state === "submitted" || state === "closed") &&
      focused?.closest(`[data-classroom-activity="${id}"]`)
    ) {
      requestAnimationFrame(() => {
        if (!focused.isConnected || focused.closest("[hidden]"))
          heading.current?.focus();
      });
    }
    setStates((old) => (old[id] === state ? old : { ...old, [id]: state }));
  }, []);
  const completed = items.filter(
    (item) => states[item.id] === "submitted" || states[item.id] === "closed",
  );
  useEffect(() => {
    if (selected || view !== "completed" || !returnFocus.current) return;
    const target = document.getElementById(`completed-${returnFocus.current}`);
    if (!target) return;
    target.focus({ preventScroll: true });
    window.scrollTo(0, listScroll.current);
    returnFocus.current = "";
  }, [selected, view, states]);
  const selectedItem = items.find((item) => item.id === selected);
  useEffect(() => {
    if (selected && !selectedItem) {
      setSelected("");
      focusHeading();
    }
  }, [selected, selectedItem]);
  const navigate = (next: "current" | "completed") => {
    setSelected("");
    setView(next);
    focusHeading();
  };
  return (
    <section aria-label={zh ? "课堂活动收纳" : "Classroom activities"}>
      <nav
        className={styles.learningNav}
        aria-label={zh ? "活动视图" : "Activity views"}
      >
        <Button
          variant="secondary"
          aria-pressed={!selected && view === "current"}
          onClick={() => navigate("current")}
        >
          {zh ? "当前活动" : "Current activities"}
        </Button>
        <Button
          variant="secondary"
          aria-pressed={!selected && view === "completed"}
          onClick={() => navigate("completed")}
        >
          {zh ? "已完成活动" : "Completed activities"} · {completed.length}
        </Button>
      </nav>
      <h3 ref={heading} tabIndex={-1}>
        {selectedItem?.title ??
          (view === "completed"
            ? zh
              ? "已完成活动"
              : "Completed activities"
            : zh
              ? "当前活动"
              : "Current activities")}
      </h3>
      {failed ? (
        <Notice tone="warning">
          {zh
            ? "活动列表暂时无法读取，正在重试。"
            : "Activity list is unavailable. Retrying."}
        </Notice>
      ) : !collection ? (
        <p role="status">{zh ? "正在核对活动…" : "Checking activities…"}</p>
      ) : null}
      {selectedItem ? (
        <Button
          variant="secondary"
          onClick={() => {
            returnFocus.current = selected;
            setSelected("");
            setView("completed");
          }}
        >
          {zh ? "返回已完成列表" : "Back to completed list"}
        </Button>
      ) : null}
      {!selected && view === "completed" ? (
        <div className={styles.completedActivities}>
          {!completed.length ? (
            <p>
              {zh
                ? "还没有已完成活动。未确认的提交可在当前活动中恢复。"
                : "No completed activities yet. Recover unconfirmed submissions in current activities."}
            </p>
          ) : null}
          {completed.map((item) => (
            <article className={styles.personalCard} key={item.id}>
              <small>{item.kind === "quiz" ? "Quiz" : "Survey"}</small>
              <h4>{item.title}</h4>
              <p>
                {states[item.id] === "submitted"
                  ? zh
                    ? "本人已提交"
                    : "Your submission is confirmed"
                  : item.anonymous
                    ? zh
                      ? "教师已结束 · 本人提交需凭原恢复材料核对"
                      : "Teacher ended · recover with your original credential to check your response"
                    : zh
                      ? "教师已结束 · 未确认本人提交"
                      : "Teacher ended · no confirmed personal submission"}
              </p>
              <p>
                {item.kind === "quiz"
                  ? item.published
                    ? zh
                      ? "结果已公布"
                      : "Results published"
                    : zh
                      ? "结果未公布"
                      : "Results not published"
                  : item.closed
                    ? zh
                      ? "教师已结束"
                      : "Teacher ended"
                    : zh
                      ? "教师仍在收集"
                      : "Teacher is still collecting"}
              </p>
              <Button
                id={`completed-${item.id}`}
                onClick={() => {
                  listScroll.current = window.scrollY;
                  setSelected(item.id);
                  focusHeading();
                }}
              >
                {zh ? "查看详情" : "View details"}
              </Button>
            </article>
          ))}
        </div>
      ) : null}
      {!selected &&
      view === "current" &&
      collection &&
      items.every((item) => completed.some((done) => done.id === item.id)) ? (
        <p>
          {zh
            ? "当前没有待作答的 Quiz 或 Survey。"
            : "No Quiz or Survey is awaiting your response."}
        </p>
      ) : null}
      {items
        .filter(
          (item) =>
            selected === item.id ||
            !completed.some((done) => done.id === item.id),
        )
        .map((item) => (
          <Activity
            key={item.id}
            item={item}
            visible={
              selected === item.id ||
              (!selected &&
                view === "current" &&
                !completed.some((done) => done.id === item.id))
            }
            record={record}
            accountId={accountId}
            courseId={courseId}
            sessionId={sessionId}
            courseReference={courseReference}
            displayNameReady={displayNameReady}
            onAttemptConfirmed={onAttemptConfirmed}
          />
        ))}
      <div hidden={!!selected || view !== "current"}>{children}</div>
    </section>
  );
}

function Activity({
  item,
  visible,
  record,
  accountId,
  courseId,
  sessionId,
  courseReference,
  displayNameReady,
  onAttemptConfirmed,
}: {
  item: Item;
  visible: boolean;
  record: (id: string, state: Status) => void;
  accountId: string;
  courseId: string;
  sessionId: string;
  courseReference: string;
  displayNameReady: boolean;
  onAttemptConfirmed: () => void;
}) {
  const onState = useCallback(
    (state: string) =>
      record(
        item.id,
        state === "submitted" || state === "confirmed"
          ? "submitted"
          : state === "closed"
            ? "closed"
            : state === "pending" || state === "unknown"
              ? "unknown"
              : "current",
      ),
    [item.id, record],
  );
  return (
    <div hidden={!visible} data-classroom-activity={item.id}>
      {item.kind === "quiz" ? (
        <QuizAttempt
          scope={{ accountId, courseId, sessionId }}
          id={item.id}
          onStateChange={onState}
        />
      ) : item.kind === "exit_pulse" ? (
        <SurveyForm
          active
          initialId={item.id}
          displayNameReady={displayNameReady}
          onStateChange={onState}
          onAttemptConfirmed={onAttemptConfirmed}
        />
      ) : (
        <LivePollPanel
          activityId={item.id}
          courseId={courseId}
          accountId={accountId}
          classSessionId={sessionId}
          courseReference={courseReference}
          displayNameReady={displayNameReady}
          onStatusChange={onState}
          onAttemptConfirmed={onAttemptConfirmed}
        />
      )}
    </div>
  );
}
