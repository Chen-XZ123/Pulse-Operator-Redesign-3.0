"use client";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import {
  ApiClientError,
  type TeachingConsolePublicState,
  type DeckLanguage,
} from "@classroom-tool/api-client";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../_components/i18n";
import { Button, Notice } from "../_components/ui";
import {
  subscribeSessionBoundary,
  requestSessionRecheck,
} from "../_components/auth/session-boundary";
import { subscribeAnonymousInvalidation } from "../../lib/anonymous/session-vault";
import {
  deckLanguages,
  deckLanguageContent,
  deckLanguageLabel,
} from "../../lib/teaching-console/deck-language";
import { LearningSlideStage } from "./learning-slide-stage";
import {
  learningClient,
  type LearningClient,
  type LearningScope,
  type LearningSnapshot,
  type LearningWrite,
} from "./learning-client";
import styles from "./learning.module.css";
import { PageHelper } from "./page-helper";
import { usePageHelper, type PageHelperPolicy } from "./use-page-helper";

import {
  LearningWriteCoordinator,
  continueLearningQueue,
} from "./learning-write-coordinator";

type PendingWrite = { body: LearningWrite; key: string };
export function LearningReader({
  scope,
  client = learningClient,
  visible = true,
  discussionSlot,
  actions,
  allowBookmark = true,
  coordinator: providedCoordinator,
  assistantPolicy,
}: {
  scope: LearningScope;
  client?: LearningClient;
  visible?: boolean;
  /** D owns the real discussion component. No placeholder messages in phase one. */
  discussionSlot?: ReactNode;
  actions?: ReactNode;
  allowBookmark?: boolean;
  coordinator?: LearningWriteCoordinator;
  /** Only the current-classroom host supplies its existing policy owner. */
  assistantPolicy?: PageHelperPolicy;
}) {
  const [ownedCoordinator] = useState(() => new LearningWriteCoordinator());
  const coordinator = providedCoordinator ?? ownedCoordinator;
  const [, coordinatorChanged] = useState(0);
  useEffect(
    () => coordinator.subscribe(() => coordinatorChanged((v) => v + 1)),
    [coordinator],
  );
  const writeLease = useSessionWriteLease();
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  const [snapshot, setSnapshot] = useState<LearningSnapshot>();
  const latest = useRef<LearningSnapshot | undefined>(undefined);
  const [following, setFollowing] = useState(true);
  const [freeSlide, setFreeSlide] = useState("");
  const [summaryPreference, setSummaryPreference] = useState<boolean>();
  const [focused, setFocused] = useState(false);
  const [failure, setFailure] = useState<
    "read" | "access" | "save" | "version" | null
  >(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const [updated, setUpdated] = useState(false);
  const abort = useRef(new AbortController());
  const pending = useRef<PendingWrite | undefined>(undefined);
  const queued = useRef<
    Partial<
      Pick<
        LearningWrite,
        | "slide_id"
        | "bookmarked"
        | "expected_bookmark_revision"
        | "expected_position_revision"
      >
    >
  >({});
  const writing = useRef(false);
  const reading = useRef(false);
  const needsFresh = useRef(false);
  const summaryToggle = useRef<HTMLButtonElement>(null);
  const focusToggle = useRef<HTMLButtonElement>(null);
  const focusDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!focused || !visible) return;
    const dialog = focusDialog.current;
    dialog?.showModal();
    focusToggle.current?.focus();
    return () => {
      dialog?.close();
      requestAnimationFrame(() => focusToggle.current?.focus());
    };
  }, [focused, visible]);

  const refresh = useCallback(async () => {
    const signal = abort.current.signal;
    if (signal.aborted || reading.current) return;
    reading.current = true;
    const startedAfterConflict = needsFresh.current;
    try {
      const next = await client.read(scope, signal);
      if (signal.aborted) return;
      const previous = latest.current;
      const changed = previous?.deck?.version_id !== next.deck?.version_id;
      if (changed || !previous || previous.state !== next.state) {
        setFreeSlide(
          next.learning?.slide_id ?? next.deck?.package.slides[0]?.id ?? "",
        );
        setUpdated(next.learning?.updated ?? false);
        if (previous?.state === "active" && next.state === "completed")
          setFollowing(false);
        if (changed && previous) {
          queued.current = {};
          // A pending command always retains its original version and key until settled.
        }
      }
      // A read started before a write cannot roll a confirmed bookmark backwards.
      if (
        previous?.deck?.version_id === next.deck?.version_id &&
        previous?.learning &&
        next.learning &&
        next.learning.revision < previous.learning.revision
      )
        next.learning = previous.learning;
      latest.current = next;
      if (startedAfterConflict) needsFresh.current = false;
      coordinator.queue(
        needsFresh.current ||
          writing.current ||
          Boolean(pending.current) ||
          Object.keys(queued.current).length > 0,
      );
      coordinator.observe(
        next.deck
          ? `${scope.accountId}:${scope.courseId}:${scope.classSessionId}:${next.deck.deck_id}:${next.deck.version_id}`
          : "",
        next.learning?.revision ?? 0,
      );
      setSnapshot(next);
      setRevision((value) => value + 1);
      setFailure((current) => (current === "read" ? null : current));
    } catch (error) {
      if (signal.aborted) return;
      if (
        error instanceof ApiClientError &&
        [401, 403, 404].includes(error.status)
      ) {
        latest.current = undefined;
        setSnapshot(undefined);
        queued.current = {};
        pending.current = undefined;
        if (error instanceof ApiClientError && error.status === 401)
          requestSessionRecheck();
        setFailure("access");
      } else setFailure("read");
    } finally {
      if (abort.current.signal === signal) {
        reading.current = false;
        if (needsFresh.current && !startedAfterConflict && !signal.aborted)
          void refresh();
      }
    }
  }, [
    client,
    scope.accountId,
    scope.courseId,
    scope.classSessionId,
    coordinator,
  ]);

  useEffect(() => coordinator.connect(refresh), [coordinator, refresh]);

  useEffect(() => {
    abort.current = new AbortController();
    reading.current = false;
    writing.current = false;
    needsFresh.current = false;
    pending.current = undefined;
    queued.current = {};
    latest.current = undefined;
    coordinator.queue(false);
    const invalidate = () => {
      abort.current.abort();
      coordinator.invalidate();
      latest.current = undefined;
      queued.current = {};
      pending.current = undefined;
      setSnapshot(undefined);
      setFailure("access");
      setFocused(false);
    };
    const remove = subscribeSessionBoundary(invalidate);
    const removeCrossTab = subscribeAnonymousInvalidation(invalidate);
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 3000);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      abort.current.abort();
      remove();
      removeCrossTab();
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [refresh]);

  async function drain() {
    const signal = abort.current.signal;
    if (writing.current || signal.aborted || coordinator.blocked) return;
    const deck = latest.current?.deck;
    if (!deck) return;
    if (!pending.current && Object.keys(queued.current).length) {
      pending.current = {
        body: {
          deck_id: deck.deck_id,
          version_id: deck.version_id,
          ...queued.current,
        },
        key: crypto.randomUUID(),
      };
      queued.current = {};
    }
    const command = pending.current;
    if (!command) return;
    writing.current = true;
    setSaving(true);
    setSaved(false);
    try {
      const result = await client.save(
        writeLease,
        scope,
        command.body,
        command.key,
        signal,
      );
      if (signal.aborted) return;
      pending.current = undefined;
      queued.current = continueLearningQueue(
        queued.current,
        command.body,
        result,
      );
      const current = latest.current;
      if (
        current?.deck?.version_id === command.body.version_id &&
        result.revision >= (current.learning?.revision ?? 0)
      ) {
        const learning = {
          bookmarked: current.learning?.bookmarked ?? false,
          slide_id:
            current.learning?.slide_id ?? current.deck.package.slides[0]!.id,
          ...current.learning,
          saved_version_id: command.body.version_id,
          updated: false,
          ...(command.body.bookmarked === undefined
            ? {}
            : { bookmarked: command.body.bookmarked }),
          ...(command.body.slide_id === undefined
            ? {}
            : { slide_id: command.body.slide_id }),
          revision: result.revision,
          ...(result.bookmark_revision === undefined
            ? {}
            : { bookmark_revision: result.bookmark_revision }),
          ...(result.position_revision === undefined
            ? {}
            : { position_revision: result.position_revision }),
        };
        latest.current = { ...current, learning };
        setSnapshot(latest.current);
      }
      setFailure(null);
      setSaved(true);
    } catch (error) {
      if (signal.aborted) return;
      if (
        error instanceof ApiClientError &&
        [401, 403, 404].includes(error.status)
      ) {
        pending.current = undefined;
        queued.current = {};
        latest.current = undefined;
        setSnapshot(undefined);
        if (error instanceof ApiClientError && error.status === 401)
          requestSessionRecheck();
        setFailure("access");
      } else if (error instanceof ApiClientError && error.status === 409) {
        pending.current = undefined;
        queued.current = {};
        needsFresh.current = true;
        setFailure("version");
        void refresh();
      } else setFailure("save");
    } finally {
      if (abort.current.signal !== signal) return;
      writing.current = false;
      coordinator.queue(
        needsFresh.current ||
          Boolean(pending.current) ||
          Object.keys(queued.current).length > 0,
      );
      if (!signal.aborted) {
        setSaving(false);
        if (!pending.current && Object.keys(queued.current).length)
          void drain();
      }
    }
  }
  function save(
    fields: Partial<Pick<LearningWrite, "slide_id" | "bookmarked">>,
  ) {
    if (coordinator.blocked || needsFresh.current) return;
    const state = latest.current?.learning;
    coordinator.gesture([
      ...(fields.bookmarked === undefined ? [] : ["bookmarked" as const]),
      ...(fields.slide_id === undefined ? [] : ["position" as const]),
    ]);
    queued.current = {
      ...queued.current,
      ...fields,
      ...(fields.bookmarked === undefined ||
      state?.bookmark_revision === undefined
        ? {}
        : { expected_bookmark_revision: state.bookmark_revision }),
      ...(fields.slide_id === undefined ||
      state?.position_revision === undefined
        ? {}
        : { expected_position_revision: state.position_revision }),
    };
    coordinator.queue(true);
    setSaved(false);
    if (!pending.current) void drain();
  }
  const canonicalDeck = snapshot?.deck;
  const languageKey = `classroom-tool.deck-language.v1:${scope.accountId}:${scope.courseId}:${canonicalDeck?.deck_id ?? ""}`;
  const [preference, setPreference] = useState<{
    key: string;
    language: DeckLanguage;
  }>();
  useEffect(() => {
    try {
      const saved = localStorage.getItem(languageKey);
      setPreference(
        saved === "zh-CN" || saved === "en"
          ? { key: languageKey, language: saved }
          : undefined,
      );
    } catch {
      setPreference(undefined);
    }
  }, [languageKey]);
  const requestedLanguage =
    preference?.key === languageKey
      ? preference.language
      : (canonicalDeck?.primary_language ?? "zh-CN");
  const language =
    canonicalDeck && deckLanguages(canonicalDeck).includes(requestedLanguage)
      ? requestedLanguage
      : (canonicalDeck?.primary_language ?? "zh-CN");
  const deck = useMemo(
    () =>
      canonicalDeck
        ? deckLanguageContent(canonicalDeck, language)
        : canonicalDeck,
    [canonicalDeck, language],
  );
  function selectLanguage(next: DeckLanguage) {
    setPreference({ key: languageKey, language: next });
    try {
      localStorage.setItem(languageKey, next);
    } catch {}
    setRevision((value) => value + 1);
  }
  const isFollowing = snapshot?.state === "active" && following;
  const slideId =
    (isFollowing ? snapshot?.teacher_position?.slide_id : freeSlide) ||
    deck?.package.slides[0]?.id;
  const slideIndex = Math.max(
    0,
    deck?.package.slides.findIndex((slide) => slide.id === slideId) ?? 0,
  );
  const slide = deck?.package.slides[slideIndex];
  const summary = deck?.pages.find(
    (page) => page.slide_id === slide?.id,
  )?.summary;
  const summaryOpen = summaryPreference ?? Boolean(summary?.trim());
  const pageKey = deck?.pages.find(
    (page) => page.slide_id === slide?.id,
  )?.page_key;
  const helperContext =
    assistantPolicy &&
    snapshot?.state === "active" &&
    failure !== "access" &&
    failure !== "read" &&
    deck &&
    slide &&
    pageKey
      ? {
          accountId: scope.accountId,
          courseId: scope.courseId,
          classSessionId: scope.classSessionId,
          deckId: deck.deck_id,
          versionId: deck.version_id,
          slideId: slide.id,
          pageKey,
          language,
          title: deck.package.title,
          pageNumber: slideIndex + 1,
          authorityRevision: String(deck.revision),
        }
      : undefined;
  const helper = usePageHelper({
    context: helperContext,
    policy: assistantPolicy,
    visible,
    lease: writeLease,
  });
  const frame = useMemo<TeachingConsolePublicState | undefined>(
    () =>
      deck && slide
        ? {
            class_session_id: scope.classSessionId,
            revision,
            mode: "slides",
            deck_id: deck.deck_id,
            deck: {
              deck_id: deck.deck_id,
              package: deck.package,
              language,
              slide_id: slide.id,
              step: isFollowing
                ? (snapshot?.teacher_position?.step ?? 0)
                : slide.steps,
            },
            activity: null,
            activity_id: null,
            activity_kind: null,
          }
        : undefined,
    [
      deck,
      slide,
      scope.classSessionId,
      revision,
      isFollowing,
      snapshot?.teacher_position?.step,
      language,
    ],
  );
  const assetLoader = useCallback(
    (
      _deckId: string,
      assetId: string,
      signal: AbortSignal,
      onProgress: () => void,
    ) => {
      if (!deck) return Promise.reject(new Error("No authorized deck"));
      return client.asset(
        scope,
        deck.deck_id,
        deck.version_id,
        assetId,
        signal,
        onProgress,
      );
    },
    [
      client,
      scope.accountId,
      scope.courseId,
      scope.classSessionId,
      deck?.deck_id,
      deck?.version_id,
    ],
  );
  function navigate(id: string) {
    if (coordinator.blocked || needsFresh.current) return;
    setFollowing(false);
    setFreeSlide(id);
    setRevision((value) => value + 1);
    save({ slide_id: id });
  }
  function closeSummary() {
    setSummaryPreference(false);
    summaryToggle.current?.focus();
  }
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (!visible || event.key !== "Escape") return;
      if (focused) return;
      if (summaryOpen) closeSummary();
      else setFocused(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [summaryOpen, focused, visible]);

  async function recoverOperation(cancel = false) {
    try {
      const status = await coordinator.recoverPending(cancel);
      setRecoveryMessage(
        status === "awaiting_confirmation"
          ? zh
            ? "原操作尚未完成，可继续查询或取消。"
            : "The operation is unresolved; check again or cancel."
          : zh
            ? "已查回原操作结果。"
            : "Original operation recovered.",
      );
    } catch {
      setRecoveryMessage(
        zh ? "暂时无法查询，请重试。" : "Recovery unavailable; try again.",
      );
    }
  }
  const content = (
    <section
      className={`${styles.reader} ${focused && visible ? styles.focused : ""}`}
      aria-label={zh ? "课件阅读" : "Course slides"}
      hidden={!visible}
    >
      {coordinator.hasRecovery && (
        <Notice announce>
          {zh
            ? "有一项学习记录操作等待确认结果。"
            : "A learning operation is awaiting its result."}
          <Button variant="secondary" onClick={() => void recoverOperation()}>
            {zh ? "查询未决操作" : "Check unresolved operation"}
          </Button>
          <Button
            variant="secondary"
            onClick={() => void recoverOperation(true)}
          >
            {zh ? "取消未执行操作" : "Cancel unexecuted operation"}
          </Button>
        </Notice>
      )}
      {recoveryMessage && <p role="status">{recoveryMessage}</p>}
      {failure !== "access" ? (
        <header className={styles.readerHeader}>
          <div>
            <h2>
              {deck?.package.title ?? (zh ? "当前课堂" : "Current class")}
            </h2>
            {deck ? (
              <p role="status">
                {snapshot?.state === "completed"
                  ? zh
                    ? "课后阅读 · 最新版"
                    : "Review · latest version"
                  : isFollowing
                    ? zh
                      ? "正在跟随老师"
                      : "Following the teacher"
                    : zh
                      ? `自由阅读 · 第${slideIndex + 1}页 · 老师第${
                          Math.max(
                            0,
                            deck.package.slides.findIndex(
                              (page) =>
                                page.id ===
                                snapshot?.teacher_position?.slide_id,
                            ),
                          ) + 1
                        }页`
                      : `Reading page ${slideIndex + 1} · Teacher page ${
                          Math.max(
                            0,
                            deck.package.slides.findIndex(
                              (page) =>
                                page.id ===
                                snapshot?.teacher_position?.slide_id,
                            ),
                          ) + 1
                        }`}
              </p>
            ) : null}
          </div>
          <div className={styles.headerActions}>
            {deck && deckLanguages(deck).length > 1 ? (
              <label className={styles.languageControl}>
                {zh ? "课件语言" : "Slide language"}
                <select
                  aria-label={zh ? "课件语言" : "Slide language"}
                  value={language}
                  onChange={(event) =>
                    selectLanguage(event.target.value as DeckLanguage)
                  }
                >
                  {deckLanguages(deck).map((value) => (
                    <option key={value} value={value}>
                      {deckLanguageLabel(value)}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {deck && allowBookmark ? (
              <Button
                variant="secondary"
                disabled={
                  needsFresh.current ||
                  coordinator.blocked ||
                  saving ||
                  failure === "save"
                }
                aria-pressed={snapshot?.learning?.bookmarked ?? false}
                onClick={() =>
                  save({ bookmarked: !snapshot?.learning?.bookmarked })
                }
              >
                {snapshot?.learning?.bookmarked
                  ? zh
                    ? "已收藏课件"
                    : "Deck saved"
                  : zh
                    ? "收藏课件"
                    : "Save deck"}
              </Button>
            ) : null}
            {actions}
          </div>
        </header>
      ) : null}
      {failure ? (
        <Notice tone="warning" announce>
          {failure === "access"
            ? zh
              ? "当前账号无法读取这份课堂资料。请返回大厅核对登录与课程。"
              : "This classroom is unavailable for the current account. Return to the lobby."
            : failure === "save"
              ? zh
                ? "保存结果尚未确认。请重试；已显示的阅读位置仍保留。"
                : "Saving is unconfirmed. Retry; your reading position is retained."
              : failure === "version"
                ? zh
                  ? "课件版本已变化，已重新核对可读版本。请再选择要保存的位置。"
                  : "The deck changed. Review the current version before saving again."
                : zh
                  ? "暂时无法同步课堂。请重试，当前内容保留。"
                  : "Could not sync the classroom. Retry; current content is retained."}
          {coordinator.hasRecovery && (
            <Notice announce>
              {zh
                ? "有一项学习记录操作等待确认结果。"
                : "A learning operation is awaiting its result."}
              <Button
                variant="secondary"
                onClick={() => void recoverOperation()}
              >
                {zh ? "查询未决操作" : "Check unresolved operation"}
              </Button>
              <Button
                variant="secondary"
                onClick={() => void recoverOperation(true)}
              >
                {zh ? "取消未执行操作" : "Cancel unexecuted operation"}
              </Button>
            </Notice>
          )}
          {recoveryMessage && <p role="status">{recoveryMessage}</p>}
          {failure !== "access" ? (
            <Button
              variant="secondary"
              onClick={() =>
                failure === "save" ? void drain() : void refresh()
              }
            >
              {zh ? "重试" : "Retry"}
            </Button>
          ) : null}
        </Notice>
      ) : null}
      {!snapshot && !failure ? (
        <p role="status">
          {zh ? "正在加载课堂课件…" : "Loading classroom slides…"}
        </p>
      ) : null}
      {snapshot && !deck ? (
        <p>
          {zh
            ? "本堂暂未提供课件。活动发布后可点击活动按钮进入答题。"
            : "No slides are available for this class yet. Use the activity button when an activity opens."}
        </p>
      ) : null}
      {deck && slide && frame ? (
        <>
          {updated ? (
            <p className={styles.updateNotice} role="status">
              {zh
                ? "课件已更新，原页面无法对应，已回到第一页。"
                : "The deck has changed. The previous page could not be matched; reading starts at page one."}
            </p>
          ) : null}
          <div className={styles.stageWrap}>
            <div className={styles.stage}>
              <LearningSlideStage
                key={`${deck.version_id}:${language}`}
                state={frame}
                assetLoader={assetLoader}
                teacherSlideId={snapshot?.teacher_position?.slide_id}
                active={visible}
              />
            </div>
            {summaryOpen ? (
              <aside
                id={`summary-${scope.classSessionId}`}
                className={styles.summaryOverlay}
                aria-label={zh ? "本页中文摘要" : "Page summary"}
              >
                <div className={styles.toolbar}>
                  <h3>{zh ? "中文摘要" : "Chinese summary"}</h3>
                  <Button variant="secondary" onClick={closeSummary}>
                    {zh ? "关闭摘要" : "Close summary"}
                  </Button>
                </div>
                <p>
                  {summary ||
                    (zh
                      ? "老师尚未提供本页摘要。"
                      : "No summary is available for this page.")}
                </p>
              </aside>
            ) : null}
          </div>
          <nav
            className={styles.toolbar}
            aria-label={zh ? "课件阅读控制" : "Slide controls"}
          >
            <Button
              variant="secondary"
              aria-label={zh ? "上一页" : "Previous"}
              disabled={
                needsFresh.current || coordinator.blocked || slideIndex === 0
              }
              onClick={() => navigate(deck.package.slides[slideIndex - 1]!.id)}
            >
              <span className={styles.fullLabel}>
                {zh ? "上一页" : "Previous"}
              </span>
              <span className={styles.shortLabel} aria-hidden="true">
                ←
              </span>
            </Button>
            <label className={styles.pageSelect}>
              <span>{zh ? "页码" : "Page"}</span>
              <select
                aria-label={zh ? "选择课件页" : "Select slide"}
                value={slide.id}
                onChange={(event) => navigate(event.target.value)}
              >
                {deck.package.slides.map((page, index) => (
                  <option key={page.id} value={page.id}>
                    {index + 1}. {page.title}
                  </option>
                ))}
              </select>
            </label>
            <Button
              variant="secondary"
              aria-label={zh ? "下一页" : "Next"}
              disabled={
                needsFresh.current ||
                coordinator.blocked ||
                slideIndex === deck.package.slides.length - 1
              }
              onClick={() => navigate(deck.package.slides[slideIndex + 1]!.id)}
            >
              <span className={styles.fullLabel}>{zh ? "下一页" : "Next"}</span>
              <span className={styles.shortLabel} aria-hidden="true">
                →
              </span>
            </Button>
            {snapshot?.state === "active" ? (
              <Button
                variant="secondary"
                disabled={isFollowing || failure === "read"}
                onClick={() => {
                  setFollowing(true);
                  setRevision((value) => value + 1);
                  void refresh();
                }}
              >
                {zh ? "跟随老师" : "Follow teacher"}
              </Button>
            ) : null}
            <Button
              aria-label={
                zh ? (language === "en" ? "英文摘要" : "中文摘要") : "Summary"
              }
              ref={summaryToggle}
              variant="secondary"
              aria-expanded={summaryOpen}
              aria-controls={`summary-${scope.classSessionId}`}
              onClick={() => setSummaryPreference(!summaryOpen)}
            >
              <span className={styles.fullLabel}>
                {zh ? (language === "en" ? "英文摘要" : "中文摘要") : "Summary"}
              </span>
              <span className={styles.shortLabel} aria-hidden="true">
                {zh ? "摘要" : "Summary"}
              </span>
            </Button>
            <Button
              variant="secondary"
              aria-label={
                focused
                  ? zh
                    ? "退出专注"
                    : "Exit focus"
                  : zh
                    ? "专注阅读"
                    : "Focus reading"
              }
              ref={focusToggle}
              aria-pressed={focused}
              onClick={() => setFocused((value) => !value)}
            >
              <span className={styles.fullLabel}>
                {focused
                  ? zh
                    ? "退出专注"
                    : "Exit focus"
                  : zh
                    ? "专注阅读"
                    : "Focus reading"}
              </span>
              <span className={styles.shortLabel} aria-hidden="true">
                {focused ? (zh ? "退出" : "Exit") : zh ? "专注" : "Focus"}
              </span>
            </Button>
            {isFollowing &&
            snapshot?.learning?.saved_version_id &&
            snapshot.learning.slide_id !== slide.id ? (
              <Button
                variant="secondary"
                onClick={() => navigate(snapshot.learning!.slide_id)}
              >
                {zh ? "继续上次阅读" : "Resume previous reading"}
              </Button>
            ) : null}
          </nav>
          <small role="status">
            {saving
              ? zh
                ? "正在保存…"
                : "Saving…"
              : saved
                ? zh
                  ? "已保存到账号"
                  : "Saved to your account"
                : zh
                  ? allowBookmark
                    ? "阅读位置与整份课件收藏随账号同步"
                    : "阅读位置随账号同步"
                  : allowBookmark
                    ? "Reading position and saved decks sync with your account"
                    : "Reading position syncs with your account"}
          </small>
        </>
      ) : null}
      {visible && helperContext && assistantPolicy ? (
        <PageHelper
          helper={helper}
          context={helperContext}
          policy={assistantPolicy}
        />
      ) : null}
      {snapshot?.state === "active" && !focused ? discussionSlot : null}
    </section>
  );
  return focused && visible
    ? createPortal(
        <dialog
          ref={focusDialog}
          className={styles.focusDialog}
          aria-label={zh ? "专注阅读课件" : "Focus reading"}
          onCancel={(event) => {
            event.preventDefault();
            if (summaryOpen) closeSummary();
            else setFocused(false);
          }}
        >
          {content}
        </dialog>,
        document.body,
      )
    : content;
}
