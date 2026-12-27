"use client";
import { HistoryView } from "../_components/history/history-view";
import { useStudentAssistantPolicy } from "../../lib/assistant-policy/use-student-policy";
import type { DiscussionHrefBuilder } from "../_components/discussion-materials/routes";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import { ApiClientError, listStudentCourses } from "@classroom-tool/api-client";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../_components/i18n";
import { Button, Notice } from "../_components/ui";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { subscribeAnonymousInvalidation } from "../../lib/anonymous/session-vault";
import {
  learningClient,
  type LearningHistory as History,
  type LearningClient,
} from "./learning-client";
import { StudentQuizPanel } from "./quiz-panel";
const ignoreQuizAvailability = () => undefined;
import { LearningReader } from "./learning-reader";
import styles from "./learning.module.css";
import listStyles from "./history-list.module.css";

type Course = { course_id: string; display_name: string };
export function LearningHistory({
  accountId,
  buildDiscussionHref,
  client = learningClient,
  initialCourseId = "",
  initialQuery = "",
  classSessionId = "",
  onBackToHall,
}: {
  accountId: string;
  buildDiscussionHref?: DiscussionHrefBuilder;
  client?: LearningClient;
  initialCourseId?: string;
  initialQuery?: string;
  classSessionId?: string;
  onBackToHall?: () => void;
}) {
  const writeLease = useSessionWriteLease();
  const { locale, formatDateTime } = useI18n();
  const zh = locale === "zh-CN";
  const [courses, setCourses] = useState<readonly Course[]>([]);
  const [coursesLoaded, setCoursesLoaded] = useState(false);
  const [courseId, setCourseId] = useState(initialCourseId);
  useStudentAssistantPolicy({
    accountId,
    courseId,
    context: `history:${classSessionId}`,
  });
  const [history, setHistory] = useState<History>();
  const [query, setQuery] = useState(initialQuery);
  const [selected, setSelected] = useState(classSessionId);
  useEffect(() => {
    if (initialCourseId) setCourseId(initialCourseId);
    setQuery(initialQuery);
  }, [initialCourseId, initialQuery]);
  const [reviewTab, setReviewTab] = useState<"slides" | "answers">("slides");
  const [bookmarkBusy, setBookmarkBusy] = useState(false);
  const [bookmarkError, setBookmarkError] = useState<
    "unconfirmed" | "version"
  >();
  const [bookmarkRetryClass, setBookmarkRetryClass] = useState("");
  const bookmarkAbort = useRef(new AbortController());
  const pendingBookmark = useRef<
    | {
        classId: string;
        deckId: string;
        versionId: string;
        bookmarked: boolean;
        key: string;
      }
    | undefined
  >(undefined);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setCoursesLoaded(false);
    const invalidate = () => {
      controller.abort();
      setCourses([]);
      setHistory(undefined);
      setSelected("");
    };
    const remove = subscribeSessionBoundary(invalidate);
    const removeCrossTab = subscribeAnonymousInvalidation(invalidate);
    const baseUrl = process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim();
    void listStudentCourses({
      ...(baseUrl ? { baseUrl } : {}),
      signal: controller.signal,
    })
      .then((value) => {
        if (controller.signal.aborted) return;
        setCourses(value.courses);
        setCoursesLoaded(true);
        setCourseId((current) =>
          classSessionId
            ? initialCourseId
            : value.courses.some((course) => course.course_id === current)
              ? current
              : (value.courses[0]?.course_id ?? ""),
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setCoursesLoaded(true);
          setFailed(true);
        }
      });
    return () => {
      remove();
      removeCrossTab();
      controller.abort();
    };
  }, [accountId, reload, classSessionId, initialCourseId]);
  useEffect(() => {
    setHistory(undefined);
    setSelected(classSessionId);
    setFailed(false);
    if (!courseId) return;
    const controller = new AbortController();
    const remove = subscribeSessionBoundary(() => {
      controller.abort();
      setHistory(undefined);
      setSelected("");
    });
    void client
      .history(accountId, courseId, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setHistory(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => {
      remove();
      controller.abort();
    };
  }, [accountId, client, courseId, reload, classSessionId]);
  useEffect(() => {
    bookmarkAbort.current = new AbortController();
    pendingBookmark.current = undefined;
    setBookmarkBusy(false);
    setBookmarkError(undefined);
    const clear = () => {
      bookmarkAbort.current.abort();
      pendingBookmark.current = undefined;
    };
    const unsubscribe = subscribeSessionBoundary(clear);
    const crossTab = subscribeAnonymousInvalidation(clear);
    return () => {
      clear();
      unsubscribe();
      crossTab();
    };
  }, [accountId, courseId]);
  async function toggleBookmark(classId: string) {
    if (bookmarkBusy) return;
    const signal = bookmarkAbort.current.signal;
    setBookmarkBusy(true);
    setBookmarkRetryClass(classId);
    setBookmarkError(undefined);
    try {
      const scope = { accountId, courseId, classSessionId: classId };
      let command = pendingBookmark.current;
      if (!command) {
        const value = await client.read(scope, signal);
        if (!value.deck) return;
        command = {
          classId,
          deckId: value.deck.deck_id,
          versionId: value.deck.version_id,
          bookmarked: !value.learning?.bookmarked,
          key: crypto.randomUUID(),
        };
        pendingBookmark.current = command;
      }
      await client.save(
        writeLease,
        { ...scope, classSessionId: command.classId },
        {
          deck_id: command.deckId,
          version_id: command.versionId,
          bookmarked: command.bookmarked,
        },
        command.key,
        signal,
      );
      if (signal.aborted) return;
      const next = await client.history(accountId, courseId, signal);
      if (!signal.aborted) {
        pendingBookmark.current = undefined;
        setHistory(next);
      }
    } catch (error) {
      if (!signal.aborted) {
        if (error instanceof ApiClientError && error.status === 409) {
          pendingBookmark.current = undefined;
          setBookmarkError("version");
        } else setBookmarkError("unconfirmed");
      }
    } finally {
      if (!signal.aborted) setBookmarkBusy(false);
    }
  }
  function historyHref() {
    return `/student?${new URLSearchParams({ section: "history", history_course: courseId, history_query: query })}`;
  }
  function openClass(id: string) {
    window.history.replaceState(window.history.state, "", historyHref());
    window.location.assign(
      `/student/classrooms/${encodeURIComponent(courseId)}/${encodeURIComponent(id)}?${new URLSearchParams({ history_query: query })}`,
    );
  }
  const selectedClass = history?.classes.find(
    (item) => item.class_session_id === selected,
  );
  const search = query.trim().toLocaleLowerCase();
  const includes = (text: string) => text.toLocaleLowerCase().includes(search);
  const visibleClasses = history?.classes.filter(
    (item) =>
      includes(item.title) ||
      history.answers.some(
        (answer) =>
          answer.class_session_id === item.class_session_id &&
          includes(
            answer.questions.map((question) => question.prompt).join(" "),
          ),
      ),
  );
  const loading = !failed && !history && (!coursesLoaded || !!courseId);
  const noCourses = coursesLoaded && !courses.length && !courseId;
  return (
    <section
      className={classSessionId ? styles.history : listStyles.history}
      data-student-surface={classSessionId ? "history-detail" : "history"}
      aria-label={zh ? "我的课堂记录" : "My classroom history"}
    >
      {!classSessionId ? (
        <>
          <a
            className={listStyles.backLink}
            href="/student"
            onClick={(event) => {
              if (!onBackToHall) return;
              event.preventDefault();
              onBackToHall();
            }}
          >
            <span aria-hidden="true">‹</span>
            {zh ? "返回课堂大厅" : "Back to classroom hall"}
          </a>
          <h2
            className={listStyles.heading}
            id="learning-history-heading"
            tabIndex={-1}
          >
            {zh ? "我的课堂" : "My classrooms"}
          </h2>
          <p className={listStyles.mobileIntro}>
            {zh
              ? "查看已发布的历史课堂、课件和活动。"
              : "Review published classrooms, slides and activities."}
          </p>
          <div className={listStyles.filters}>
            <div className={listStyles.field}>
              <label htmlFor="learning-history-course">
                {zh ? "课程" : "Course"}
              </label>
              <select
                id="learning-history-course"
                value={courseId}
                disabled={!courses.length}
                onChange={(event) => setCourseId(event.target.value)}
              >
                {!courses.length ? (
                  <option value="">
                    {coursesLoaded
                      ? zh
                        ? "暂无可选课程"
                        : "No courses available"
                      : zh
                        ? "正在读取课程…"
                        : "Loading courses…"}
                  </option>
                ) : null}
                {courses.map((course) => (
                  <option key={course.course_id} value={course.course_id}>
                    {course.display_name}
                  </option>
                ))}
              </select>
            </div>
            <div className={listStyles.field}>
              <label htmlFor="learning-history-search">
                {zh ? "搜索课堂与原题" : "Search classrooms and questions"}
              </label>
              <input
                id="learning-history-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={
                  zh ? "输入课堂标题或题目" : "Classroom title or question"
                }
              />
            </div>
          </div>
        </>
      ) : null}
      {classSessionId && !selectedClass ? (
        <>
          <a className={listStyles.backLink} href={historyHref()}>
            {zh ? "返回我的课堂" : "Back to my classrooms"}
          </a>
          <Notice>
            {failed || history
              ? zh
                ? "无法查看此课堂，请返回列表重新选择。"
                : "This classroom is unavailable. Return to the list."
              : zh
                ? "正在读取课堂…"
                : "Loading classroom…"}
          </Notice>
        </>
      ) : null}
      {selected && selectedClass ? (
        selectedClass.managed ? (
          <>
            <a className={listStyles.backLink} href={historyHref()}>
              {zh ? "返回我的课堂" : "Back to my classrooms"}
            </a>
            <HistoryView
              accountId={accountId}
              courseId={courseId}
              historyId={selected}
            />
          </>
        ) : (
          <>
            <a className={listStyles.backLink} href={historyHref()}>
              {zh ? "返回我的课堂" : "Back to my classrooms"}
            </a>
            <h2 id="learning-review-heading" tabIndex={-1}>
              {selectedClass?.title}
            </h2>
            {selectedClass?.discussion_activity_id && buildDiscussionHref ? (
              <a
                href={buildDiscussionHref({
                  audience: "student",
                  activity_id: selectedClass.discussion_activity_id,
                })}
              >
                {zh ? "进入讨论" : "Open discussion"}
              </a>
            ) : null}
            <nav
              className={styles.toolbar}
              aria-label={zh ? "课堂回顾" : "Class review"}
            >
              <Button
                variant="secondary"
                aria-pressed={reviewTab === "slides"}
                onClick={() => setReviewTab("slides")}
              >
                {zh ? "课件" : "Slides"}
              </Button>
              <Button
                variant="secondary"
                aria-pressed={reviewTab === "answers"}
                onClick={() => setReviewTab("answers")}
              >
                {zh ? "我的回答" : "My answers"}
              </Button>
            </nav>
            {reviewTab === "slides" ? (
              <LearningReader
                key={`${accountId}:${courseId}:${selected}`}
                scope={{ accountId, courseId, classSessionId: selected }}
                client={client}
              />
            ) : (
              <section aria-label={zh ? "我的回答" : "My answers"}>
                <StudentQuizPanel
                  key={`quiz-history:${accountId}:${courseId}:${selected}`}
                  accountId={accountId}
                  courseId={courseId}
                  sessionId={selected}
                  historyOnly
                  onAvailability={ignoreQuizAvailability}
                />
                {history?.answers.filter(
                  (answer) => answer.class_session_id === selected,
                ).length ? (
                  history.answers
                    .filter((answer) => answer.class_session_id === selected)
                    .map((answer) => (
                      <article
                        className={styles.historyCard}
                        key={answer.receipt}
                      >
                        <h3>{zh ? "已提交回答" : "Submitted response"}</h3>
                        <p>
                          {formatDateTime(answer.submitted_at, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}{" "}
                          · {zh ? "回执：" : "Receipt: "}
                          {answer.receipt}
                        </p>
                        <dl>
                          {answer.questions.map((question) => (
                            <div key={question.question_id}>
                              <dt>{question.prompt}</dt>
                              <dd>
                                {formatHistoryAnswer(
                                  question,
                                  answer.answers[question.question_id],
                                ) || (zh ? "未填写" : "Not answered")}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </article>
                    ))
                ) : (
                  <p>
                    {zh
                      ? "本堂课暂无可查看的已提交问卷回答。"
                      : "No submitted responses are available for this class."}
                  </p>
                )}
              </section>
            )}
          </>
        )
      ) : !classSessionId ? (
        <>
          <div className={listStyles.resultsInfo}>
            <span className={listStyles.desktopInfo}>
              {zh
                ? "这里显示教师已发布的历史课堂，可查看教师开放的课件和活动。"
                : "View history classrooms published by your teacher, with the slides and activities they have made available."}
            </span>
            <span className={listStyles.mobileInfo}>
              {zh ? "教师已发布的历史课堂" : "Published classrooms"}
            </span>
            <span className={listStyles.resultCount} role="status">
              {failed
                ? zh
                  ? "读取失败"
                  : "Loading failed"
                : loading
                  ? zh
                    ? "正在加载…"
                    : "Loading…"
                  : zh
                    ? `${visibleClasses?.length ?? 0} 个课堂`
                    : `${visibleClasses?.length ?? 0} classrooms`}
            </span>
          </div>
          {failed ? (
            <Notice tone="error">
              {zh
                ? "暂时无法读取课堂记录，请重试。"
                : "History could not be loaded. Retry."}
              <Button
                variant="secondary"
                onClick={() => setReload((value) => value + 1)}
              >
                {zh ? "重试" : "Retry"}
              </Button>
            </Notice>
          ) : loading ? (
            <div className={listStyles.stateCard} role="status">
              <p>{zh ? "正在加载课堂记录…" : "Loading classroom history…"}</p>
            </div>
          ) : null}
          {!failed &&
          !loading &&
          (noCourses || (history && !visibleClasses?.length)) ? (
            <div className={listStyles.stateCard}>
              <h3>
                {noCourses
                  ? zh
                    ? "暂无可查看的课程"
                    : "No courses available"
                  : search
                    ? zh
                      ? "没有匹配的课堂或题目"
                      : "No matching classrooms or questions"
                    : zh
                      ? "暂无历史课堂"
                      : "No classroom history yet"}
              </h3>
              <p>
                {noCourses
                  ? zh
                    ? "加入课程后，可在这里查看教师发布的历史课堂。"
                    : "Once you join a course, its published classrooms will appear here."
                  : search
                    ? zh
                      ? "试试其他关键词，或切换课程。"
                      : "Try another search term or choose a different course."
                    : zh
                      ? "教师发布后将在这里显示课堂和课件。"
                      : "Classrooms and slides will appear here once your teacher publishes them."}
              </p>
            </div>
          ) : null}
          {bookmarkError ? (
            <Notice tone="warning">
              {bookmarkError === "version"
                ? zh
                  ? "课件已更新，请重试收藏。"
                  : "The deck changed. Retry saving."
                : zh
                  ? "收藏结果尚未确认，请重试原操作。"
                  : "Saving is unconfirmed. Retry the original action."}
              <Button
                disabled={bookmarkBusy}
                onClick={() =>
                  void toggleBookmark(
                    pendingBookmark.current?.classId ?? bookmarkRetryClass,
                  )
                }
              >
                {zh ? "重试收藏" : "Retry save"}
              </Button>
            </Notice>
          ) : null}
          {history?.classes.some((item) => item.bookmarked) ? (
            <nav
              className={listStyles.savedDecks}
              aria-label={zh ? "收藏课件" : "Saved decks"}
            >
              <strong>{zh ? "收藏" : "Saved"}</strong>
              {history.classes
                .filter((item) => item.bookmarked)
                .map((item) => (
                  <Button
                    key={item.class_session_id}
                    variant="secondary"
                    onClick={() => openClass(item.class_session_id)}
                  >
                    {item.title}
                  </Button>
                ))}
            </nav>
          ) : null}
          <ul className={listStyles.historyList}>
            {visibleClasses?.map((item) => (
              <li className={listStyles.historyRow} key={item.class_session_id}>
                <div className={listStyles.classInfo}>
                  <h3>{item.title}</h3>
                  {item.discussion_activity_id ? (
                    buildDiscussionHref ? (
                      <a
                        className={listStyles.discussionLink}
                        href={buildDiscussionHref({
                          audience: "student",
                          activity_id: item.discussion_activity_id,
                        })}
                      >
                        {zh ? "进入讨论" : "Open discussion"}
                      </a>
                    ) : (
                      <span>
                        {zh ? "课堂讨论已创建" : "Class discussion available"}
                      </span>
                    )
                  ) : (
                    <span>
                      {zh
                        ? "尚未创建课后讨论"
                        : "No after-class discussion yet"}
                    </span>
                  )}
                  <p>
                    {formatDateTime(item.completed_at, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                    {item.updated ? (
                      <strong className={listStyles.updateLabel}>
                        {" "}
                        · {zh ? "课件已更新" : "Deck updated"}
                      </strong>
                    ) : null}
                  </p>
                </div>
                <div className={listStyles.actions}>
                  {item.deck_id && !item.managed ? (
                    <Button
                      variant="secondary"
                      className={listStyles.bookmarkButton}
                      aria-label={`${item.bookmarked ? (zh ? "取消收藏" : "Unsave") : zh ? "收藏" : "Save"} ${item.title}`}
                      aria-pressed={item.bookmarked ?? false}
                      disabled={bookmarkBusy || !!pendingBookmark.current}
                      onClick={() => void toggleBookmark(item.class_session_id)}
                    >
                      {item.bookmarked ? "★" : "☆"}
                    </Button>
                  ) : null}
                  <Button
                    variant="secondary"
                    className={listStyles.viewButton}
                    onClick={() => openClass(item.class_session_id)}
                  >
                    {zh ? "查看课堂" : "View classroom"}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
export function formatHistoryAnswer(
  question: History["answers"][number]["questions"][number],
  value: unknown,
): string {
  const option = (answer: unknown) =>
    question.options?.find((item) => item.option_id === answer)?.label ??
    (typeof answer === "string" || typeof answer === "number"
      ? String(answer)
      : "");
  if (Array.isArray(value))
    return value.map(option).join(question.type === "ranking" ? " → " : "、");
  return option(value);
}
