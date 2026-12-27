"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import * as api from "@classroom-tool/api-client";
import { useI18n } from "../_components/i18n";
import { Button, ConfirmDialog, Notice } from "../_components/ui";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";
import { assertSessionWriteLease } from "../_components/auth/write-lease";
import {
  runStoredIdempotentCommand,
  readStoredIdempotentCommands,
  RecoveryStorageUnavailableError,
} from "../_components/auth/session-client";
import { readOwnedQuiz } from "../../lib/quiz/client";
import { clientOptions } from "./operator-client";
import styles from "../_components/quiz/quiz.module.css";
import libraryStyles from "./quiz-library.module.css";
import sharedStyles from "./library-workflow.module.css";
import {
  LibraryArchiveTabs,
  libraryLifecycleConfirmation,
} from "../_components/library/library-management";
import { LibraryClassTarget, LibraryResultNotice } from "./library-workflow";
import {
  quizLibraryReferenceState,
  quizLibraryRequest,
  type QuizLibraryRequest,
} from "./quiz-library-workflow";
import { QuizMarkdown } from "./quiz-markdown";

export function QuizLibrary({
  accountId,
  courseId,
  session,
  onDirty,
  onViewClass,
  onChangeClass,
  onTargetLockChange,
}: {
  accountId: string;
  courseId: string;
  session?: api.ClassSessionView | undefined;
  onDirty?: (dirty: boolean) => void;
  onViewClass?: ((id: string) => void) | undefined;
  onChangeClass?: (() => void) | undefined;
  onTargetLockChange?: ((locked: boolean) => void) | undefined;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN",
    lease = useSessionWriteLease();
  const [items, setItems] = useState<api.QuizLibraryItem[]>([]),
    [selected, setSelected] = useState<api.QuizLibraryItem>(),
    [markdown, setMarkdown] = useState(""),
    [preview, setPreview] = useState<api.QuizPreview>(),
    [timing, setTiming] = useState<api.QuizTiming>({
      totalSeconds: 600,
      questionSeconds: {},
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [fresh, setFresh] = useState(false);
  const [pendingRequests, setPendingRequests] = useState<QuizLibraryRequest[]>(
    [],
  );
  const [unrecognizedPending, setUnrecognizedPending] = useState(false);
  const recoveryLocked = pendingRequests.length > 0 || unrecognizedPending;
  const [archived, setArchived] = useState(false),
    [readOnly, setReadOnly] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false),
    [search, setSearch] = useState(""),
    [saved, setSaved] = useState(false);
  const [addedResult, setAddedResult] = useState<{
    message: string;
    classSessionId: string;
  }>();
  const [duplicate, setDuplicate] = useState<{
    item: api.QuizLibraryItem;
    target: api.ClassSessionView;
  }>();
  const initial = useRef({ markdown: "", timing: JSON.stringify(timing) });
  const editorHeading = useRef<HTMLHeadingElement>(null);
  const controller = useRef<AbortController | null>(null);
  const lock = useRef(false);
  const prefix = `quiz.library:${accountId}:${courseId}:`;
  const dirty =
    editorOpen &&
    (markdown !== initial.current.markdown ||
      JSON.stringify(timing) !== initial.current.timing);
  const blockedReason = !session
    ? zh
      ? "请先在顶部选择当前课堂；导入、编辑和预览仍可使用。"
      : "Choose the current classroom above. Import, edit and preview remain available."
    : !["draft", "check_in_open", "active"].includes(session.state)
      ? zh
        ? "当前课堂已结束，不能再添加试卷；库资源仍可管理。"
        : "This classroom has ended. Library resources can still be managed."
      : undefined;

  useEffect(() => {
    setAddedResult(undefined);
    setDuplicate(undefined);
  }, [session?.class_session_id]);
  useEffect(() => {
    onDirty?.(dirty || busy || recoveryLocked);
    return () => onDirty?.(false);
  }, [dirty, busy, recoveryLocked, onDirty]);
  useEffect(() => {
    onTargetLockChange?.(busy || recoveryLocked);
    return () => onTargetLockChange?.(false);
  }, [busy, recoveryLocked, onTargetLockChange]);
  useEffect(() => {
    if (!dirty && !busy && !recoveryLocked) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty, busy, recoveryLocked]);
  useEffect(() => {
    if (editorOpen) editorHeading.current?.focus();
  }, [editorOpen]);

  const syncRecovery = useCallback(() => {
    const records = readStoredIdempotentCommands(prefix).filter(
      (entry) => entry.ownerAccount === accountId || !entry.ownerAccount,
    );
    const requests: QuizLibraryRequest[] = [];
    let invalid = false;
    for (const entry of records) {
      const request =
        entry.ownerAccount === accountId
          ? quizLibraryRequest(
              entry.storageKey.slice(prefix.length),
              entry.payload,
            )
          : undefined;
      if (request) requests.push(request);
      else invalid = true;
    }
    setPendingRequests(requests);
    setUnrecognizedPending(invalid);
  }, [accountId, prefix]);
  const refresh = useCallback(async () => {
    if (!controller.current) return;
    const signal = controller.current.signal;
    try {
      const value = await readOwnedQuiz(accountId, signal, (opts) =>
        api.listQuizLibrary(courseId, opts),
      );
      if (!signal.aborted) {
        setItems(value.quizzes);
        setFresh(true);
      }
    } catch (e) {
      if (!signal.aborted) setFresh(false);
      throw e;
    }
  }, [accountId, courseId]);
  useEffect(() => {
    const owner = new AbortController();
    controller.current = owner;
    syncRecovery();
    void refresh().catch(() => {
      if (!owner.signal.aborted)
        setError(
          zh ? "Quiz 库读取失败，请重试。" : "Could not load the Quiz library.",
        );
    });
    return () => owner.abort();
  }, [refresh, syncRecovery, zh]);

  async function perform(
    slot: string,
    payload: unknown,
    action: (csrf: string, key: string) => Promise<unknown>,
    done: (value: unknown) => void,
    recovering = false,
  ) {
    if (lock.current || (recoveryLocked && !recovering)) return;
    lock.current = true;
    setBusy(true);
    onTargetLockChange?.(true);
    setError("");
    try {
      assertSessionWriteLease(lease, accountId);
      const value = await runStoredIdempotentCommand(
        lease,
        `${prefix}${slot}`,
        payload,
        action,
        refresh,
        { requireRecoveryStorage: true, requireExistingRecord: recovering },
      );
      if (controller.current?.signal.aborted || lease?.signal.aborted) return;
      syncRecovery();
      done(value);
      try {
        await refresh();
      } catch {
        if (!controller.current?.signal.aborted)
          setError(
            zh
              ? "操作已完成，但库列表刷新失败。请重新读取；暂不能继续添加试卷。"
              : "Action completed, but the library could not be refreshed. Reload before adding another exam.",
          );
      }
    } catch (e) {
      if (controller.current?.signal.aborted || lease?.signal.aborted) return;
      const definitive =
        e instanceof api.ApiClientError &&
        e.status >= 400 &&
        e.status < 500 &&
        ![401, 403].includes(e.status);
      syncRecovery();
      if (e instanceof RecoveryStorageUnavailableError && recovering)
        setPendingRequests(pendingRequests);
      if (
        !definitive &&
        !(e instanceof RecoveryStorageUnavailableError) &&
        !readStoredIdempotentCommands(prefix).some(
          (entry) => entry.ownerAccount === accountId,
        )
      )
        setUnrecognizedPending(true);
      setError(
        e instanceof RecoveryStorageUnavailableError
          ? zh
            ? "无法保存恢复记录，本次操作尚未发送。请允许浏览器会话存储后重试。"
            : "The recovery record could not be saved. Nothing was sent. Allow browser session storage and retry."
          : e instanceof api.ApiClientError && e.status === 400
            ? zh ? "请检查试卷格式、题目和选项后重新导入。" : "Check the exam format, questions and options."
          : e instanceof api.ApiClientError && e.status === 409
            ? zh
              ? "操作未完成：引用、状态或版本已变化。请重新读取后检查。"
              : "References, state or version changed. Reload the library and review."
            : e instanceof api.QuizImportClientError
              ? `${e.field} · ${e.line}: ${e.detail}`
              : zh
                ? "操作尚未确认，原请求已保留。请使用下方恢复入口。"
                : "The action is unconfirmed. Use the original-request recovery below.",
      );
    } finally {
      lock.current = false;
      if (!controller.current?.signal.aborted && !lease?.signal.aborted)
        setBusy(false);
    }
  }
  function applicationResult(
    itemTitle: string,
    targetId: string,
    targetTitle: string,
  ) {
    setAddedResult({
      classSessionId: targetId,
      message: zh
        ? `已将“${itemTitle}”添加到“${targetTitle}”。`
        : `Added “${itemTitle}” to “${targetTitle}”.`,
    });
  }
  function addToClass(item: api.QuizLibraryItem, allowDuplicate = false) {
    if (!session || blockedReason || busy || recoveryLocked) return;
    const reference = quizLibraryReferenceState(
      item,
      session.class_session_id,
      fresh,
    );
    if (reference === "unknown") return;
    if (reference === "present" && !allowDuplicate) {
      setDuplicate({ item, target: session });
      return;
    }
    const target = { id: session.class_session_id, title: session.title };
    const body = {
      library_id: item.library_id,
      expected_revision: item.version,
      timing_overrides: {},
    };
    setAddedResult(undefined);
    void perform(
      `apply:${target.id}`,
      { ...body, class_session_id: target.id },
      (csrf, key) =>
        api.applyQuizLibrary(
          courseId,
          target.id,
          body,
          csrf,
          key,
          clientOptions,
        ),
      () =>
        applicationResult(item.content.title[locale], target.id, target.title),
    );
  }
  function retryOriginal() {
    const request = pendingRequests[0];
    if (!request || unrecognizedPending) return;
    if (request.kind === "apply") {
      const { class_session_id, ...body } = request.payload;
      const item = items.find((value) => value.library_id === body.library_id);
      const targetTitle =
        session?.class_session_id === class_session_id
          ? session.title
          : (item?.used_in_sessions?.find(
              (reference) => reference.class_session_id === class_session_id,
            )?.title ?? class_session_id);
      void perform(
        request.slot,
        request.payload,
        (csrf, key) =>
          api.applyQuizLibrary(
            courseId,
            class_session_id,
            body,
            csrf,
            key,
            clientOptions,
          ),
        () =>
          applicationResult(
            item?.content.title[locale] ?? body.library_id,
            class_session_id,
            targetTitle,
          ),
        true,
      );
    } else if (request.kind === "publish") {
      const { library_id, ...body } = request.payload;
      void perform(
        request.slot,
        request.payload,
        (csrf, key) =>
          api.publishQuizLibrary(
            courseId,
            library_id,
            body,
            csrf,
            key,
            clientOptions,
          ),
        () => {
          setEditorOpen(false);
          setSaved(true);
        },
        true,
      );
    } else if (request.kind === "lifecycle") {
      void perform(
        request.slot,
        request.payload,
        (csrf, key) =>
          api.changeQuizLibrary(
            courseId,
            request.libraryId,
            request.payload,
            csrf,
            key,
            clientOptions,
          ),
        () => {},
        true,
      );
    } else {
      void perform(
        request.slot,
        request.payload,
        (csrf, key) =>
          api.previewQuizLibrary(
            courseId,
            request.payload,
            csrf,
            key,
            clientOptions,
          ),
        (value) => {
          const next = value as api.QuizPreview;
          setSelected(undefined);
          setReadOnly(false);
          setEditorOpen(true);
          setMarkdown(request.payload.markdown);
          setPreview(next);
          setTiming({
            totalSeconds: 600,
            questionSeconds: Object.fromEntries(
              next.definition.questions.map((q) => [
                q.id,
                q.type === "free_text" ? 120 : 60,
              ]),
            ),
          });
        },
        true,
      );
    }
  }
  function edit(item?: api.QuizLibraryItem, previewOnly = false) {
    if (busy || recoveryLocked) return;
    setReadOnly(previewOnly || !!item?.archived);
    initial.current = {
      markdown: item?.source_markdown ?? "",
      timing: JSON.stringify(
        item?.default_timing ?? { totalSeconds: 600, questionSeconds: {} },
      ),
    };
    setEditorOpen(true);
    setSaved(false);
    setSelected(item);
    setMarkdown(item?.source_markdown ?? "");
    setPreview(
      item
        ? { definition: item.content, digest: item.content_digest }
        : undefined,
    );
    setTiming(
      item?.default_timing ?? { totalSeconds: 600, questionSeconds: {} },
    );
    setError("");
  }
  async function file(file: File | undefined) {
    if (!file || recoveryLocked || lock.current) return;
    if (file.size > 256000) {
      setError(
        zh ? "文件不得超过 256 KB。" : "The file must be at most 256 KB.",
      );
      return;
    }
    lock.current = true;
    setBusy(true);
    onTargetLockChange?.(true);
    try {
      const value = await file.text();
      if (controller.current?.signal.aborted) return;
      setMarkdown(value);
      setPreview(undefined);
    } finally {
      lock.current = false;
      if (!controller.current?.signal.aborted) setBusy(false);
    }
  }
  const previewInput = () =>
    void perform(
      "preview",
      { markdown },
      (csrf, key) =>
        api.previewQuizLibrary(
          courseId,
          { markdown },
          csrf,
          key,
          clientOptions,
        ),
      (value) => {
        const next = value as api.QuizPreview;
        setPreview(next);
        setTiming((current) => ({
          totalSeconds: current.totalSeconds,
          questionSeconds: Object.fromEntries(
            next.definition.questions.map((q) => [
              q.id,
              current.questionSeconds[q.id] ??
                (q.type === "free_text" ? 120 : 60),
            ]),
          ),
        }));
      },
    );
  function backToLibrary() {
    if (busy || recoveryLocked) return;
    if (
      dirty &&
      !window.confirm(
        zh
          ? "仍有未保存的试卷内容，确认放弃并返回？"
          : "Discard unsaved exam changes and return?",
      )
    )
      return;
    setEditorOpen(false);
    setError("");
    requestAnimationFrame(() =>
      document.getElementById("quiz-library-heading")?.focus(),
    );
  }
  const visibleItems = items.filter(
    (item) =>
      item.archived === archived &&
      item.content.title[locale]
        .toLocaleLowerCase()
        .includes(search.trim().toLocaleLowerCase()),
  );

  return (
    <section
      className={`${libraryStyles.library} ${sharedStyles.library}`}
      aria-label={zh ? "Quiz 库" : "Quiz library"}
    >
      <header className={sharedStyles.heading}>
        <div>
          <h2 id="quiz-library-heading" tabIndex={-1}>
            {zh ? "Quiz 库" : "Quiz library"}
          </h2>
          <p className={sharedStyles.introduction}>
            {zh
              ? "管理课程试卷与默认计时，准备好后添加到当前课堂。"
              : "Manage course exams and default timing, then add an exam to the current classroom."}
          </p>
        </div>
        <div className={sharedStyles.headingActions}>
          {!editorOpen ? (
            <Button disabled={busy || recoveryLocked} onClick={() => edit()}>
              {zh ? "导入试卷" : "Import exam"}
            </Button>
          ) : (
            <Button
              variant="secondary"
              disabled={busy || recoveryLocked}
              onClick={backToLibrary}
            >
              {zh ? "返回 Quiz 库" : "Back to Quiz library"}
            </Button>
          )}
        </div>
      </header>
      {error ? (
        <Notice tone="error" announce>
          {error}
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() =>
              void refresh()
                .then(() => setError(""))
                .catch(() =>
                  setError(
                    zh
                      ? "Quiz 库读取失败，请重试。"
                      : "Could not load the Quiz library.",
                  ),
                )
            }
          >
            {zh ? "重新读取库" : "Reload library"}
          </Button>
        </Notice>
      ) : null}
      {recoveryLocked ? (
        <Notice tone="warning" announce>
          <p>
            {zh
              ? "有原操作尚未确认，已保留原内容、课堂与请求键。请先恢复，暂不能切换课堂或发起其他操作。"
              : "An original action is unconfirmed. Its content, classroom and request key are preserved. Recover it before changing classroom or starting another action."}
          </p>
          {pendingRequests[0]?.kind === "apply" ? (
            <p>
              {zh ? "原目标课堂：" : "Original classroom: "}
              {pendingRequests[0].payload.class_session_id}
            </p>
          ) : null}
          {unrecognizedPending ? (
            <p>
              {zh
                ? "无法识别保存的原请求。请保留此浏览器记录并联系课程支持，不要重新添加。"
                : "The saved request cannot be identified. Preserve this browser record and contact course support; do not add another exam."}
            </p>
          ) : (
            <Button disabled={busy} onClick={retryOriginal}>
              {zh ? "重试原操作" : "Retry original action"}
            </Button>
          )}
        </Notice>
      ) : null}
      {addedResult ? (
        <LibraryResultNotice
          message={addedResult.message}
          onView={
            onViewClass
              ? () => onViewClass(addedResult.classSessionId)
              : undefined
          }
        />
      ) : null}
      {saved ? (
        <Notice tone="success" announce>
          {zh
            ? "试卷已保存到 Quiz 库，未自动添加到课堂。"
            : "Exam saved to the Quiz library. It was not automatically added to a classroom."}
        </Notice>
      ) : null}
      {!editorOpen ? (
        <section
          aria-label={zh ? "试卷列表" : "Exam list"}
          className={libraryStyles.browse}
        >
          <LibraryClassTarget
            session={session}
            blockedReason={blockedReason}
            onChangeClass={onChangeClass}
          />
          <div className={sharedStyles.toolbar}>
            <div className={sharedStyles.search}>
              <label htmlFor="quiz-library-search">
                {zh ? "搜索试卷" : "Search exams"}
              </label>
              <input
                id="quiz-library-search"
                type="search"
                value={search}
                placeholder={zh ? "输入试卷名称" : "Exam name"}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <LibraryArchiveTabs
              archived={archived}
              onChange={setArchived}
              disabled={busy || recoveryLocked}
              counts={[
                items.filter((x) => !x.archived).length,
                items.filter((x) => x.archived).length,
              ]}
            />
            <span className={sharedStyles.spacer} />
            <span className={sharedStyles.count}>
              {zh
                ? `共 ${visibleItems.length} 份试卷`
                : `${visibleItems.length} exams`}
            </span>
          </div>
          {!fresh && items.length ? (
            <p role="status" className={libraryStyles.hint}>
              {zh
                ? "引用状态待确认，请重新读取库后添加。"
                : "References are unconfirmed. Reload before adding an exam."}
            </p>
          ) : null}
          <ul className={sharedStyles.list}>
            {visibleItems.map((item) => {
              const references = session
                ? quizLibraryReferenceState(
                    item,
                    session.class_session_id,
                    fresh,
                  )
                : "unknown";
              return (
                <li key={item.library_id} className={sharedStyles.row}>
                  <span
                    className={sharedStyles.resourceIcon}
                    aria-hidden="true"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                    >
                      <path d="M14 3H5v18h14V8ZM14 3v5h5M8 12l2 2 4-4M8 17h7" />
                    </svg>
                  </span>
                  <div className={sharedStyles.info}>
                    <h3 className={sharedStyles.resourceTitle}>
                      {item.content.title[locale]}
                    </h3>
                    <p className={sharedStyles.meta}>
                      {item.content.questions.length} {zh ? "题" : "questions"}{" "}
                      · {zh ? "版本" : "Version"} {item.version} ·{" "}
                      {zh ? "默认总时长" : "Default duration"}{" "}
                      {item.default_timing.totalSeconds / 60}{" "}
                      {zh ? "分钟" : "min"}
                    </p>
                    <p className={sharedStyles.references}>
                      {item.used_in_sessions === undefined || !fresh
                        ? zh
                          ? "引用状态待确认"
                          : "References unconfirmed"
                        : item.used_in_sessions.length
                          ? `${zh ? "引用课堂：" : "Referenced by: "}${item.used_in_sessions.map((r) => r.title).join("、")}`
                          : zh
                            ? "尚未被课堂引用"
                            : "Not yet used in a classroom"}
                    </p>
                  </div>
                  <div className={sharedStyles.actions}>
                    <Button
                      variant="quiet"
                      disabled={busy || recoveryLocked}
                      onClick={() => edit(item, true)}
                    >
                      {zh ? "预览" : "Preview"}
                    </Button>
                    {!item.archived ? (
                      <>
                        <Button
                          variant="quiet"
                          disabled={busy || recoveryLocked}
                          onClick={() => edit(item)}
                        >
                          {zh ? "编辑" : "Edit"}
                        </Button>
                        <Button
                          disabled={
                            busy ||
                            recoveryLocked ||
                            !!blockedReason ||
                            references === "unknown"
                          }
                          title={
                            references === "unknown" && session
                              ? zh
                                ? "引用状态待确认，请重新读取库"
                                : "Reload to confirm references"
                              : undefined
                          }
                          onClick={() => addToClass(item)}
                        >
                          {references === "present"
                            ? zh
                              ? "再添加一份"
                              : "Add another copy"
                            : zh
                              ? "添加到课堂"
                              : "Add to classroom"}
                        </Button>
                      </>
                    ) : null}
                    {(item.archived
                      ? (["restore", "delete"] as const)
                      : (["archive"] as const)
                    ).map((action) => (
                      <Button
                        key={action}
                        variant={action === "delete" ? "destructive" : "quiet"}
                        disabled={
                          busy ||
                          recoveryLocked ||
                          (action === "delete" &&
                            (!fresh ||
                              item.used_in_sessions === undefined ||
                              item.used_in_sessions.length > 0))
                        }
                        title={
                          action === "delete" && item.used_in_sessions?.length
                            ? zh
                              ? "请先移除上述课堂引用"
                              : "Remove the listed references first"
                            : undefined
                        }
                        onClick={() => {
                          if (
                            libraryLifecycleConfirmation(
                              action,
                              item.content.title[locale],
                              zh,
                            )
                          )
                            void perform(
                              `lifecycle:${item.library_id}`,
                              { action, expected_revision: item.version },
                              (csrf, key) =>
                                api.changeQuizLibrary(
                                  courseId,
                                  item.library_id,
                                  {
                                    action,
                                    expected_revision: item.version,
                                  },
                                  csrf,
                                  key,
                                  clientOptions,
                                ),
                              () => {},
                            );
                        }}
                      >
                        {action === "archive"
                          ? zh
                            ? "归档"
                            : "Archive"
                          : action === "restore"
                            ? zh
                              ? "恢复未归档"
                              : "Restore to unarchived"
                            : zh
                              ? "删除"
                              : "Delete"}
                      </Button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
          {!visibleItems.length ? (
            <div className={sharedStyles.empty}>
              {items.length
                ? zh
                  ? "没有符合搜索条件的试卷。"
                  : "No exams match your search."
                : fresh
                  ? zh
                    ? "暂无试卷。请先导入 Markdown 或 JSON。"
                    : "No exams yet. Import a Markdown file."
                  : zh
                    ? "正在确认 Quiz 库内容…"
                    : "Checking the Quiz library…"}
            </div>
          ) : null}
        </section>
      ) : (
        <section
          className={libraryStyles.editor}
          aria-label={zh ? "试卷编辑器" : "Exam editor"}
        >
          <div
            className={`${libraryStyles.editorHeading} ${sharedStyles.editorHeading}`}
          >
            <h3 ref={editorHeading} tabIndex={-1}>
              {selected
                ? selected.content.title[locale]
                : zh
                  ? "导入试卷"
                  : "Import exam"}
            </h3>
            {selected ? (
              <span>
                {readOnly
                  ? zh
                    ? "只读预览"
                    : "Read-only preview"
                  : zh
                    ? `编辑版本 ${selected.version}，保存后更新`
                    : `Editing version ${selected.version}`}
              </span>
            ) : null}
          </div>
          {!selected ? (
            <div className={libraryStyles.importPanel}>
              <label className={libraryStyles.importFile}>
                {zh ? "导入 Markdown 文件" : "Import Markdown or JSON"}
                <input
                  type="file"
                  accept=".md,.json,text/markdown,text/plain,application/json"
                  disabled={busy || recoveryLocked}
                  onChange={(event) =>
                    void file(event.target.files?.[0]).catch(() =>
                      setError(
                        zh
                          ? "文件读取失败，请重新选择。"
                          : "Could not read the file. Select it again.",
                      ),
                    )
                  }
                />
                <span>
                  {zh
                    ? "选择试卷文件后，检查题目并设置默认计时。文件上限 256 KB。"
                    : "Select an exam file, then preview the questions and set default timing. File limit: 256 KB."}
                </span>
              </label>
              <div className={libraryStyles.footer}>
                <span>
                  {zh
                    ? "检查通过后，预览题目并设置默认计时。"
                    : "Validate to preview questions and set default timing."}
                </span>
                <Button
                  disabled={busy || recoveryLocked || !markdown.trim()}
                  onClick={previewInput}
                >
                  {zh ? "检查并预览" : "Validate & preview"}
                </Button>
              </div>
            </div>
          ) : null}
          {preview ? (
            <div className={libraryStyles.review}>
              <fieldset
                className={libraryStyles.timing}
                disabled={busy || readOnly || recoveryLocked}
              >
                <legend>{zh ? "默认计时设置" : "Default timing"}</legend>
                <div className={libraryStyles.timingHeader}>
                  <div>
                    <h4>{preview.definition.title[locale]}</h4>
                    <p>
                      {zh
                        ? "总时长与每题作答时长在这里统一编辑，单位为秒。"
                        : "Edit the total duration and every question timer here, in seconds."}
                    </p>
                  </div>
                  <label>
                    {zh ? "默认总时长（秒）" : "Default duration (seconds)"}
                    <input
                      type="number"
                      min={30}
                      max={10800}
                      value={timing.totalSeconds}
                      onChange={(event) =>
                        setTiming({
                          ...timing,
                          totalSeconds: Number(event.target.value),
                        })
                      }
                    />
                  </label>
                </div>
                <div className={libraryStyles.questionTimers}>
                  {preview.definition.questions.map((q, index) => (
                    <label key={q.id}>
                      {zh
                        ? `第 ${index + 1} 题（秒）`
                        : `Question ${index + 1} (seconds)`}
                      <input
                        type="number"
                        min={5}
                        max={3600}
                        value={timing.questionSeconds[q.id] ?? 60}
                        onChange={(event) =>
                          setTiming({
                            ...timing,
                            questionSeconds: {
                              ...timing.questionSeconds,
                              [q.id]: Number(event.target.value),
                            },
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
              </fieldset>
              <section
                className={libraryStyles.questions}
                aria-label={zh ? "题目预览" : "Question preview"}
              >
                <h4>
                  {zh
                    ? `题目预览 · ${preview.definition.questions.length} 题`
                    : `Preview · ${preview.definition.questions.length} questions`}
                </h4>
                {preview.definition.questions.map((q, index) => (
                  <article
                    key={q.id}
                    className={libraryStyles.questionCard}
                    aria-labelledby={`quiz-preview-${q.id}`}
                  >
                    <header className={libraryStyles.questionHeading}>
                      <h5 id={`quiz-preview-${q.id}`}>
                        {zh ? `第 ${index + 1} 题` : `Question ${index + 1}`}
                      </h5>
                      <span>
                        {q.type === "single_choice"
                          ? zh
                            ? "单选题"
                            : "Single choice"
                          : q.type === "multiple_choice"
                            ? zh
                              ? "多选题"
                              : "Multiple choice"
                            : zh
                              ? "简答题"
                              : "Short answer"}{" "}
                        · {q.points} {zh ? "分" : "points"}
                      </span>
                    </header>
                    <QuizMarkdown text={q.body[locale]} />
                    {q.tableHeaders ? (
                      <div className={libraryStyles.tableScroll}>
                        <table>
                          <thead>
                            <tr>
                              <th scope="col">{zh ? "选项" : "Option"}</th>
                              {q.tableHeaders[locale].map((header, column) => (
                                <th scope="col" key={column}>
                                  <QuizMarkdown text={header} />
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {q.options.map((option) => (
                              <tr key={option.id}>
                                <th scope="row">{option.id}</th>
                                {option.cells?.[locale].map((cell, column) => (
                                  <td key={column}>
                                    <QuizMarkdown text={cell} />
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : q.options.length ? (
                      <ul className={libraryStyles.previewOptions}>
                        {q.options.map((option) => (
                          <li key={option.id}>
                            <b>{option.id}.</b>
                            <QuizMarkdown text={option.text[locale]} />
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <details className={libraryStyles.answerPreview}>
                      <summary>
                        {zh
                          ? "答案与评分标准 · 仅教师可见"
                          : "Answers & assessment · Teacher only"}
                      </summary>
                      {q.correctOptions.length ? (
                        <p>
                          <strong>
                            {zh ? "正确答案：" : "Correct answer: "}
                          </strong>
                          {q.correctOptions.join(", ")}
                        </p>
                      ) : null}
                      <QuizMarkdown text={q.explanation} />
                      <h6>{zh ? "评分标准" : "Assessment"}</h6>
                      <QuizMarkdown text={q.assessment} />
                    </details>
                  </article>
                ))}
              </section>
              <p className={libraryStyles.hint}>
                {zh
                  ? "未开始的课堂试卷会同步更新；已开始的考试保持原版本。题目变化后需要复核课堂计时。"
                  : "Ready exams follow library updates; started exams keep their version. Review classroom timing after question changes."}
              </p>
              <div className={libraryStyles.footer}>
                {!readOnly ? (
                  <Button
                    disabled={busy || readOnly || recoveryLocked}
                    onClick={() => {
                      if (readOnly || recoveryLocked) return;
                      const body = {
                        markdown,
                        digest: preview.digest,
                        timing,
                        ...(selected
                          ? { expectedVersion: selected.version }
                          : {}),
                      };
                      void perform(
                        "publish",
                        { ...body, library_id: selected?.library_id ?? null },
                        (csrf, key) =>
                          api.publishQuizLibrary(
                            courseId,
                            selected?.library_id ?? null,
                            body,
                            csrf,
                            key,
                            clientOptions,
                          ),
                        () => {
                          setEditorOpen(false);
                          setSaved(true);
                          requestAnimationFrame(() =>
                            document
                              .getElementById("quiz-library-heading")
                              ?.focus(),
                          );
                        },
                      );
                    }}
                  >
                    {zh ? "保存到 Quiz 库" : "Save to Quiz library"}
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}
        </section>
      )}
      <ConfirmDialog
        open={!!duplicate}
        title={zh ? "再添加一份试卷？" : "Add another exam?"}
        description={
          duplicate
            ? zh
              ? `“${duplicate.target.title}”已引用“${duplicate.item.content.title[locale]}”。继续将新增一个课堂试卷实例，不会开始考试。`
              : `“${duplicate.target.title}” already references “${duplicate.item.content.title[locale]}”. Continue to create another classroom exam instance without starting it.`
            : ""
        }
        cancelLabel={zh ? "取消" : "Cancel"}
        confirmLabel={zh ? "再添加一份" : "Add another copy"}
        pending={busy}
        onCancel={() => setDuplicate(undefined)}
        onConfirm={() => {
          const pending = duplicate;
          setDuplicate(undefined);
          if (
            pending &&
            pending.target.class_session_id === session?.class_session_id
          )
            addToClass(pending.item, true);
        }}
      />
    </section>
  );
}

export function QuizTimingReview({
  snapshot,
  onSave,
  busy,
}: {
  snapshot: api.QuizTeacherSnapshot;
  onSave: (overrides: api.QuizTimingOverrides) => void;
  busy: boolean;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  const [overrides, setOverrides] = useState<api.QuizTimingOverrides>({
    ...snapshot.timing_overrides,
    questionSeconds: Object.fromEntries(
      Object.entries(snapshot.timing_overrides.questionSeconds ?? {}).filter(
        ([id]) => snapshot.definition.questions.some((q) => q.id === id),
      ),
    ),
  });
  return (
    <fieldset
      disabled={busy}
      className={`${styles.card} ${libraryStyles.classTiming}`}
    >
      <legend>{zh ? "本课堂计时" : "Timing for this classroom"}</legend>
      {snapshot.review_required ? (
        <Notice tone="warning">
          {zh
            ? "题目已更新，请复核计时后再开考。"
            : "Questions changed. Review timing before starting."}
        </Notice>
      ) : null}
      <p className={libraryStyles.timingHint}>
        {zh
          ? "单位：秒；留空使用试卷库默认值。"
          : "Seconds; leave blank to use library defaults."}
      </p>
      <div className={libraryStyles.timingBar}>
        <label>
          {zh ? "总时长" : "Total"}
          <input
            type="number"
            min={30}
            max={10800}
            placeholder={String(snapshot.timing.totalSeconds)}
            value={overrides.totalSeconds ?? ""}
            onChange={(e) => {
              const value = { ...overrides };
              if (e.target.value) value.totalSeconds = Number(e.target.value);
              else delete value.totalSeconds;
              setOverrides(value);
            }}
          />
        </label>
        {snapshot.definition.questions.map((q) => (
          <label key={q.id}>
            {q.id}
            <input
              type="number"
              min={5}
              max={3600}
              placeholder={String(snapshot.timing.questionSeconds[q.id])}
              value={overrides.questionSeconds?.[q.id] ?? ""}
              onChange={(e) => {
                const questions = { ...overrides.questionSeconds };
                if (e.target.value) questions[q.id] = Number(e.target.value);
                else delete questions[q.id];
                setOverrides({ ...overrides, questionSeconds: questions });
              }}
            />
          </label>
        ))}
        <Button onClick={() => onSave(overrides)}>
          {zh ? "确认课堂计时" : "Confirm classroom timing"}
        </Button>
      </div>
    </fieldset>
  );
}
