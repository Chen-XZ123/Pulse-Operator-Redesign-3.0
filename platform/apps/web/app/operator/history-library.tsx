"use client";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import * as api from "@classroom-tool/api-client";
import { Button, Notice } from "../_components/ui";
import { useI18n } from "../_components/i18n";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";
import { assertSessionWriteLease } from "../_components/auth/write-lease";
import {
  readStoredIdempotentCommands,
  runStoredIdempotentCommand,
} from "../_components/auth/session-client";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { readOwnedQuiz } from "../../lib/quiz/client";
import { clientOptions } from "./operator-client";
import { LibraryArchiveTabs } from "../_components/library/library-management";
import { ClassroomMaterials } from "../_components/classroom-materials";
import { HistoryView } from "../_components/history/history-view";
import styles from "../_components/history/history.module.css";
import managementStyles from "./teacher-history-management.module.css";
type Command = { id?: string; body: api.HistoryCommand };
type Choice = { id: string; title: string; meta: string };
export function HistoryLibrary({
  accountId,
  courseId,
  onDirtyChange,
  onChanged,
  visible = true,
}: {
  accountId: string;
  courseId: string;
  onDirtyChange?: (dirty: boolean) => void;
  visible?: boolean;
  onChanged?: (removedClassId?: string) => Promise<unknown>;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN",
    lease = useSessionWriteLease();
  const [rows, setRows] = useState<api.HistoryClass[]>([]),
    [detail, setDetail] = useState<api.HistoryManagement>(),
    [archived, setArchived] = useState(false),
    [filter, setFilter] = useState("all"),
    [query, setQuery] = useState(""),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false),
    [pending, setPending] = useState<Command>(),
    [modal, setModal] = useState<"create" | "preview" | "pick" | null>(null),
    [name, setName] = useState(""),
    [kind, setKind] = useState<"deck" | "survey" | "quiz">("deck"),
    [choices, setChoices] = useState<Choice[]>([]),
    [chosen, setChosen] = useState<string[]>([]);
  const dialog = useRef<HTMLDialogElement>(null),
    helperHeading = useRef<HTMLHeadingElement>(null),
    owner = useRef<AbortController | null>(null),
    locked = useRef(false);
  const [helperFocusId, setHelperFocusId] = useState<string>();
  const prefix = `history.library:${accountId}:${courseId}`;
  const modalHeadingId = useId();
  const helperHeadingId = useId();
  const helperDescriptionId = useId();
  const previousVisible = useRef(visible);
  const refresh = useCallback(async () => {
    const signal = owner.current?.signal;
    if (!signal) return;
    const result = await readOwnedQuiz(accountId, signal, (opts) =>
      api.listHistoryClasses(courseId, true, opts),
    );
    if (!signal.aborted) setRows(result.classes);
  }, [accountId, courseId]);
  useEffect(() => {
    const c = new AbortController();
    owner.current = c;
    const remove = subscribeSessionBoundary(() => {
      c.abort();
      setRows([]);
      setDetail(undefined);
      setHelperFocusId(undefined);
      setModal(null);
    });
    const saved = readStoredIdempotentCommands(prefix).find(
      (x) => x.ownerAccount === accountId,
    );
    if (saved) {
      setPending(saved.payload as Command);
      setError(
        zh
          ? "有一项操作尚未确认，请重试原请求。"
          : "An operation is unconfirmed. Retry the original request.",
      );
    }
    void refresh().catch(() => {
      if (!c.signal.aborted)
        setError(
          zh
            ? "历史课堂读取失败，请重试。"
            : "Could not read history classrooms.",
        );
    });
    return () => {
      c.abort();
      remove();
    };
  }, [refresh, prefix, accountId, zh]);
  useEffect(() => {
    const wasVisible = previousVisible.current;
    previousVisible.current = visible;
    if (!visible || wasVisible) return;
    void refresh().catch(() => {
      if (!owner.current?.signal.aborted)
        setError(
          zh
            ? "历史课堂读取失败，请重试。"
            : "Could not read history classrooms.",
        );
    });
  }, [visible, refresh, zh]);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (modal && visible) {
      if (!element.open) element.showModal();
    } else if (element.open) element.close();
  }, [modal, visible]);
  useEffect(() => {
    const element = dialog.current;
    if (!error || !element?.open) return;
    element
      .querySelector<HTMLElement>("[data-history-feedback]")
      ?.focus({ preventScroll: true });
    element.scrollTop = 0;
  }, [error, modal, visible]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    onDirtyChange?.(dirty || busy || !!pending);
    return () => onDirtyChange?.(false);
  }, [dirty, busy, pending, onDirtyChange]);
  useEffect(() => {
    if (
      !visible ||
      modal ||
      !helperFocusId ||
      detail?.history_id !== helperFocusId
    )
      return;
    const heading = helperHeading.current;
    if (!heading) return;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "center", behavior: "instant" });
    setHelperFocusId(undefined);
  }, [detail?.history_id, helperFocusId, modal, visible]);
  const readDetail = async (id: string, focusHelper = false) => {
    const signal = owner.current!.signal;
    const value = await readOwnedQuiz(accountId, signal, (opts) =>
      api.getHistoryManagement(courseId, id, opts),
    );
    if (!signal.aborted) {
      setDetail(value);
      setDirty(false);
      if (focusHelper) setHelperFocusId(id);
    }
  };
  async function perform(command: Command) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      assertSessionWriteLease(lease, accountId);
      const result = await runStoredIdempotentCommand(
        lease,
        prefix,
        command,
        (csrf, key) =>
          api.changeHistoryClass(
            courseId,
            command.id,
            command.body,
            csrf,
            key,
            clientOptions,
          ),
        refresh,
      );
      if (owner.current?.signal.aborted) return;
      setPending(undefined);
      setModal(null);
      const removedClassId = ["archive", "delete"].includes(command.body.action)
        ? (rows.find((row) => row.history_id === command.id)?.source_class_id ??
          (detail && detail.history_id === command.id
            ? detail.source_class_id
            : undefined) ??
          undefined)
        : undefined;
      await onChanged?.(removedClassId);
      await refresh();
      if (command.body.action === "delete") {
        setDetail(undefined);
        setDirty(false);
      } else if (command.body.action === "create" || detail)
        await readDetail(result.history_id);
      setMessage(zh ? "操作已保存。" : "Saved.");
    } catch (e) {
      if (!owner.current?.signal.aborted) {
        setPending(
          readStoredIdempotentCommands(prefix).some(
            (r) => r.ownerAccount === accountId,
          )
            ? command
            : undefined,
        );
        setError(
          e instanceof api.ApiClientError && e.status === 409
            ? zh
              ? "状态或版本已改变，请刷新核对后再操作。"
              : "State or version changed. Reload before editing."
            : zh
              ? "操作尚未确认，请重试原请求。"
              : "Action unconfirmed. Retry the same request.",
        );
      }
    } finally {
      locked.current = false;
      if (!owner.current?.signal.aborted) setBusy(false);
    }
  }
  const save = () => {
    if (!detail) return;
    void perform({
      id: detail.history_id,
      body: {
        action: "save",
        expected_revision: detail.revision,
        title: detail.title,
        ...(detail.can_manage_helper
          ? { helper_enabled: detail.helper_enabled }
          : {}),
        items: detail.items.map((i) => ({
          ...(i.item_id ? { item_id: i.item_id } : {}),
          kind: i.kind,
          source_id: (i.deck_id ??
            i.survey_id ??
            i.quiz_library_id ??
            i.quiz_definition_id)!,
          visible: i.visible,
          others_visible: i.others_visible,
          answers_visible: i.answers_visible,
        })),
      },
    });
  };
  const action = (
    r: api.HistoryClass,
    action: "publish" | "withdraw" | "archive" | "restore" | "delete",
  ) => {
    const texts = {
      publish: "确认发布？本课程学生将能查看已开放内容。",
      withdraw: "撤回后学生无法读取此课堂，包括本人作答。记录保留。",
      archive: "归档后学生不可见，关联课堂将移出当前课堂列表。教学记录保留。",
      restore: "恢复到未归档的待发布状态，需要重新确认发布。",
      delete:
        "删除此历史课堂发布条目，并将关联课堂移出当前课堂列表？原始教学记录、答卷和库内容保留。",
    };
    if (window.confirm(texts[action]))
      void perform({
        id: r.history_id,
        body: { action, expected_revision: r.revision },
      });
  };
  async function openPicker(k: typeof kind) {
    setError("");
    setKind(k);
    setChoices([]);
    setChosen(
      k === "deck"
        ? (detail?.items
            .filter((item) => item.kind === "deck" && item.deck_id)
            .map((item) => item.deck_id!) ?? [])
        : [],
    );
    setModal("pick");
    try {
      const signal = owner.current!.signal;
      const values = await readOwnedQuiz(accountId, signal, async (opts) => {
        if (k === "deck") {
          const v = await api.listCourseDecks(courseId, opts);
          return v.decks
            .filter(
              (x) =>
                !x.archived ||
                detail?.items.some(
                  (item) => item.kind === "deck" && item.deck_id === x.deck_id,
                ),
            )
            .map((x) => ({
              id: x.deck_id,
              title: x.title,
              meta: (x.languages ?? [x.primary_language])
                .map((l) => (l === "en" ? "English" : "中文"))
                .join(" / "),
            }));
        }
        if (k === "quiz") {
          const v = await api.listQuizLibrary(courseId, opts);
          return v.quizzes
            .filter((x) => !x.archived)
            .map((x) => ({
              id: x.library_id,
              title: x.content.title[locale],
              meta: `${x.content.questions.length} 题`,
            }));
        }
        const v = await api.listSurveyDefinitions(courseId, opts);
        return v.surveys.map((x) => ({
          id: x.survey_definition_id,
          title: x.title,
          meta: `${x.questions.length} 题`,
        }));
      });
      if (!signal.aborted) setChoices(values);
    } catch {
      if (!owner.current?.signal.aborted)
        setError("库内容读取失败，请关闭后重试。");
    }
  }
  function applyPick() {
    if (!detail) return;
    if (kind === "deck" && chosen.length > 20) {
      setError("每堂历史课堂最多引用 20 份课件。");
      return;
    }
    const items = detail.items.filter(
      (item) =>
        kind !== "deck" ||
        item.kind !== "deck" ||
        chosen.includes(item.deck_id ?? ""),
    );
    for (const id of chosen) {
      if (
        !id ||
        items.some(
          (i) => (i.deck_id ?? i.survey_id ?? i.quiz_library_id) === id,
        )
      )
        continue;
      items.push({
        item_id: "",
        history_id: detail.history_id,
        course_id: courseId,
        kind,
        deck_id: kind === "deck" ? id : null,
        survey_id: kind === "survey" ? id : null,
        quiz_library_id: kind === "quiz" ? id : null,
        quiz_definition_id: null,
        source_activity_id: null,
        title: choices.find((x) => x.id === id)?.title ?? "",
        visible: true,
        others_visible: true,
        answers_visible: false,
      });
    }
    setDetail({ ...detail, items });
    setDirty(true);
    setModal(null);
  }
  const back = () => {
    if (!dirty || window.confirm("放弃未保存的修改？")) {
      setDetail(undefined);
      setDirty(false);
    }
  };
  const status = (r: api.HistoryClass) => (
    <span
      className={`${styles.badge} ${r.archived ? styles.archived : r.published ? styles.live : ""}`}
    >
      {r.archived ? "已归档" : r.published ? "已发布" : "待发布"}
    </span>
  );
  const changeItem = (index: number, patch: Partial<api.HistoryItem>) => {
    if (detail) {
      setDetail({
        ...detail,
        items: detail.items.map((x, n) =>
          n === index ? { ...x, ...patch } : x,
        ),
      });
      setDirty(true);
    }
  };
  const errorNotice = error ? (
    <Notice tone="error">
      {error}
      {pending ? (
        <Button disabled={busy} onClick={() => void perform(pending)}>
          重试原请求
        </Button>
      ) : (
        <Button onClick={() => void refresh()}>重试</Button>
      )}
    </Notice>
  ) : null;
  return (
    <section className={styles.workspace}>
      <header className={styles.header}>
        <h2>历史课堂</h2>
        {!detail ? (
          <Button
            disabled={busy || !!pending}
            onClick={() => {
              setName("");
              setModal("create");
            }}
          >
            新增历史课堂
          </Button>
        ) : (
          <Button
            variant="secondary"
            disabled={busy || !!pending}
            onClick={back}
          >
            返回历史课堂
          </Button>
        )}
      </header>
      {modal ? null : errorNotice}
      {message ? <p role="status">{message}</p> : null}
      {!detail ? (
        <>
          <p className={styles.meta}>
            课堂结束后自动进入「未归档 · 待发布」，教师确认后向学生开放。
          </p>
          <LibraryArchiveTabs
            archived={archived}
            disabled={busy || !!pending}
            onChange={(v) => {
              setArchived(v);
              setFilter("all");
            }}
            counts={[
              rows.filter((r) => !r.archived).length,
              rows.filter((r) => r.archived).length,
            ]}
          />

          <div className={styles.toolbar}>
            <input
              aria-label="搜索课堂名称"
              placeholder="搜索课堂名称"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {!archived ? (
              <select
                aria-label="发布状态"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="all">全部发布状态</option>
                <option value="pending">待发布</option>
                <option value="published">已发布</option>
              </select>
            ) : null}
          </div>
          <div className={styles.panel}>
            {rows
              .filter(
                (r) =>
                  r.archived === archived &&
                  r.title.includes(query) &&
                  (filter === "all" ||
                    r.published === (filter === "published")),
              )
              .map((r) => (
                <div
                  className={styles.item}
                  key={r.history_id}
                  role="group"
                  aria-label={
                    zh ? `历史课堂：${r.title}` : `Class history: ${r.title}`
                  }
                >
                  <div className={styles.row}>
                    <div>
                      <h3>
                        {r.title}
                        {status(r)}
                      </h3>
                      <p className={styles.meta}>
                        {r.source_class_id ? "课堂已结束" : "手动新增 · 只读"} ·{" "}
                        {new Date(r.created_at).toLocaleString(locale)}
                      </p>
                      <p className={styles.meta}>
                        {r.published
                          ? "本课程学生可见"
                          : r.archived
                            ? "已归档 · 学生不可见"
                            : r.source_class_id
                              ? "课堂结束后自动进入待发布 · 学生不可见"
                              : "待发布 · 学生不可见"}
                      </p>
                      <p className={styles.meta}>
                        {zh
                          ? `AI Helper：${r.helper_enabled ? "教师允许" : "教师关闭"}`
                          : `AI Helper: ${r.helper_enabled ? "Allowed by teacher" : "Disabled by teacher"}`}
                        {r.archived
                          ? zh
                            ? " · 已归档，学生不可见。恢复到未归档后可修改设置。"
                            : " · Archived and hidden from students. Restore before changing settings."
                          : ""}
                      </p>
                    </div>
                    <div className={styles.actions}>
                      <Button
                        variant="secondary"
                        disabled={r.archived || busy || !!pending}
                        aria-label={
                          zh
                            ? `AI Helper 设置：${r.title}`
                            : `AI Helper settings: ${r.title}`
                        }
                        onClick={() =>
                          void readDetail(r.history_id, true).catch(() =>
                            setError(
                              zh
                                ? "AI Helper 设置读取失败，请重试。"
                                : "Could not read AI Helper settings. Please retry.",
                            ),
                          )
                        }
                      >
                        {zh ? "AI Helper 设置" : "AI Helper settings"}
                      </Button>
                      {!r.archived ? (
                        <Button
                          variant="secondary"
                          disabled={busy || !!pending}
                          onClick={() =>
                            void readDetail(r.history_id).catch(() =>
                              setError("课堂读取失败，请重试。"),
                            )
                          }
                        >
                          管理
                        </Button>
                      ) : null}
                      <Button
                        variant="secondary"
                        disabled={busy || !!pending}
                        onClick={() =>
                          void readDetail(r.history_id)
                            .then(() => setModal("preview"))
                            .catch(() => setError("课堂读取失败，请重试。"))
                        }
                      >
                        预览
                      </Button>
                      {r.archived ? (
                        <>
                          <Button
                            variant="secondary"
                            disabled={busy || !!pending}
                            onClick={() => action(r, "restore")}
                          >
                            恢复未归档
                          </Button>
                          <Button
                            variant="destructive"
                            className={styles.danger}
                            disabled={busy || !!pending}
                            onClick={() => action(r, "delete")}
                          >
                            删除
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="secondary"
                          disabled={busy || !!pending}
                          onClick={() => action(r, "archive")}
                        >
                          归档
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            {!rows.some((r) => r.archived === archived) ? (
              <p className={styles.empty}>
                暂无{archived ? "已归档" : "未归档"}历史课堂。
              </p>
            ) : null}
          </div>
        </>
      ) : (
        <>
          <header className={styles.header}>
            <h3>
              {detail.title}
              {status(detail)}
            </h3>
            <Button
              variant="secondary"
              disabled={dirty || busy}
              onClick={() => setModal("preview")}
            >
              预览学生视图
            </Button>
          </header>
          <Notice>
            {detail.archived
              ? "已归档，学生不可见。恢复后回到待发布。"
              : detail.published
                ? "已发布；保存设置后更新学生可见内容。"
                : detail.source_class_id
                  ? "课堂已结束，已自动进入待发布。确认内容后发布，学生目前不可见。"
                  : "手动新增的只读课堂，引用库内容后确认发布。"}
            {dirty ? " 请先保存设置，再预览或发布。" : ""}
          </Notice>
          {detail.source_class_id && (
            <ClassroomMaterials
              key={detail.history_id}
              source={{
                kind: "class",
                accountId,
                courseId,
                classId: detail.source_class_id,
                canPresent: false,
              }}
              disabled={detail.archived || dirty || busy || !!pending}
            />
          )}
          <div className={styles.panel}>
            <label className={styles.field}>
              课堂名称
              <input
                value={detail.title}
                disabled={detail.archived || busy || !!pending}
                onChange={(e) => {
                  setDetail({ ...detail, title: e.target.value });
                  setDirty(true);
                }}
              />
            </label>
            <section className={styles.panel} aria-labelledby={helperHeadingId}>
              <h4 id={helperHeadingId} ref={helperHeading} tabIndex={-1}>
                {zh ? "AI Helper 设置" : "AI Helper settings"}
              </h4>
              <div className={styles.checks}>
                <label>
                  <input
                    type="checkbox"
                    aria-describedby={helperDescriptionId}
                    checked={detail.helper_enabled}
                    disabled={
                      !detail.can_manage_helper ||
                      detail.archived ||
                      busy ||
                      !!pending
                    }
                    onChange={(e) => {
                      setDetail({
                        ...detail,
                        helper_enabled: e.target.checked,
                      });
                      setDirty(true);
                    }}
                  />
                  {zh
                    ? "允许学生在本历史课堂使用 AI Helper"
                    : "Allow students to use AI Helper in this classroom history"}
                </label>
              </div>
              <p className={styles.meta} id={helperDescriptionId}>
                {zh
                  ? "保存后生效。还需平台授权本课程资料；课堂考试暂停和助手服务可用性仍适用。"
                  : "Takes effect after saving. Platform authorization for this course’s materials is also required. Exam pauses and assistant service availability still apply."}
                {!detail.can_manage_helper
                  ? zh
                    ? " 只有本课程教师可以修改此设置。"
                    : " Only this course’s teachers can change this setting."
                  : ""}
                {detail.archived
                  ? zh
                    ? " 已归档，学生不可见。恢复到未归档后才能修改此设置。"
                    : " Archived and hidden from students. Restore before changing this setting."
                  : ""}
              </p>
            </section>
            {(["deck", "survey", "quiz"] as const).map((k) => (
              <section key={k}>
                <header className={styles.row}>
                  <h3>
                    {k === "deck"
                      ? "课件引用"
                      : k === "survey"
                        ? "Survey"
                        : "Quiz"}
                  </h3>
                  {!detail.archived ? (
                    <Button
                      variant="secondary"
                      disabled={busy || !!pending}
                      onClick={() => void openPicker(k)}
                    >
                      {k === "deck"
                        ? "从课件库引用"
                        : `从 ${k === "survey" ? "Survey" : "Quiz"} 库引用`}
                    </Button>
                  ) : null}
                </header>
                {detail.items.map((i, index) =>
                  i.kind === k ? (
                    <div
                      className={styles.item}
                      key={
                        i.item_id ||
                        `${k}:${i.deck_id ?? i.survey_id ?? i.quiz_library_id}`
                      }
                    >
                      <div className={styles.row}>
                        <strong>{i.title}</strong>
                        {!detail.archived ? (
                          <Button
                            variant="quiet"
                            disabled={busy || !!pending}
                            onClick={() => {
                              setDetail({
                                ...detail,
                                items: detail.items.filter(
                                  (_, n) => n !== index,
                                ),
                              });
                              setDirty(true);
                            }}
                          >
                            移除引用
                          </Button>
                        ) : null}
                      </div>
                      <p className={styles.meta}>
                        {i.source_activity_id
                          ? "原课堂活动 · 作答对应原题版本"
                          : "库内容引用 · 修改同步"}
                        {k === "deck" ? " · 同一课件支持中英文版本" : ""}
                      </p>
                      <div className={styles.checks}>
                        <label>
                          <input
                            type="checkbox"
                            checked={i.visible}
                            disabled={detail.archived || busy || !!pending}
                            onChange={(e) =>
                              changeItem(index, { visible: e.target.checked })
                            }
                          />
                          向学生开放
                        </label>
                        {i.source_activity_id && k !== "deck" ? (
                          <label>
                            <input
                              type="checkbox"
                              checked={i.others_visible}
                              disabled={detail.archived || busy || !!pending}
                              onChange={(e) =>
                                changeItem(index, {
                                  others_visible: e.target.checked,
                                })
                              }
                            />
                            允许查看所有人的回答（匿名）
                          </label>
                        ) : null}
                        {k === "quiz" ? (
                          <label>
                            <input
                              type="checkbox"
                              checked={i.answers_visible}
                              disabled={detail.archived || busy || !!pending}
                              onChange={(e) =>
                                changeItem(index, {
                                  answers_visible: e.target.checked,
                                })
                              }
                            />
                            公开标准答案、解析与评分标准
                          </label>
                        ) : null}
                      </div>
                      {i.source_activity_id && k !== "deck" ? (
                        <p className={styles.meta}>
                          本人作答默认可见；匿名问卷继续遵守原有匿名读取规则。
                        </p>
                      ) : null}
                    </div>
                  ) : null,
                )}
              </section>
            ))}
            <footer className={styles.footer}>
              <span className={styles.meta}>
                {detail.source_class_id
                  ? "原始教学和作答记录保留。"
                  : "只读课堂，不接受作答、不展示回答记录。"}
              </span>
              <div className={styles.actions}>
                {detail.archived ? (
                  <Button
                    disabled={busy || !!pending}
                    onClick={() => action(detail, "restore")}
                  >
                    恢复未归档
                  </Button>
                ) : (
                  <>
                    <Button
                      variant="secondary"
                      disabled={busy || !!pending || !dirty}
                      onClick={save}
                    >
                      保存设置
                    </Button>
                    <Button
                      disabled={busy || !!pending || dirty}
                      onClick={() =>
                        action(
                          detail,
                          detail.published ? "withdraw" : "publish",
                        )
                      }
                    >
                      {detail.published ? "撤回发布" : "确认发布"}
                    </Button>
                  </>
                )}
              </div>
            </footer>
          </div>
        </>
      )}
      <dialog
        ref={dialog}
        className={managementStyles.dialog}
        aria-labelledby={modalHeadingId}
        onCancel={(event) => {
          if (event.target !== event.currentTarget) return;
          event.preventDefault();
          if (!busy) setModal(null);
        }}
      >
        <header>
          <h2 id={modalHeadingId}>
            {modal === "create"
              ? "新增历史课堂"
              : modal === "pick"
                ? "从库中引用"
                : "学生视图预览"}
          </h2>
          <Button
            variant="quiet"
            disabled={busy}
            onClick={() => setModal(null)}
          >
            关闭
          </Button>
        </header>
        {error ? (
          <div
            className={managementStyles.feedback}
            data-history-feedback
            tabIndex={-1}
          >
            {errorNotice}
          </div>
        ) : null}
        {modal === "create" ? (
          <>
            <label className={styles.field}>
              课堂名称
              <input
                value={name}
                maxLength={256}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <p>新增后为待发布状态；从三个库引用只读内容。</p>
            <Button
              disabled={busy || !name.trim()}
              onClick={() =>
                void perform({ body: { action: "create", title: name.trim() } })
              }
            >
              新增并管理内容
            </Button>
          </>
        ) : modal === "preview" && detail ? (
          <HistoryView
            accountId={accountId}
            courseId={courseId}
            historyId={detail.history_id}
            teacher
          />
        ) : modal === "pick" ? (
          <>
            <p>
              {kind === "deck"
                ? "可选择最多 20 份完整课件，中英文版本作为同一引用。已选课件保持原有可见性设置。"
                : "选择要引用的内容。"}
            </p>
            {choices.map((c) => (
              <label className={`${styles.item} ${styles.row}`} key={c.id}>
                <span>
                  {c.title}
                  <small className={styles.meta}> · {c.meta}</small>
                </span>
                <input
                  type="checkbox"
                  disabled={
                    kind === "deck" &&
                    !chosen.includes(c.id) &&
                    chosen.length >= 20
                  }
                  name="library-reference"
                  checked={chosen.includes(c.id)}
                  onChange={(e) =>
                    setChosen(
                      e.target.checked
                        ? [...chosen, c.id]
                        : chosen.filter((x) => x !== c.id),
                    )
                  }
                />
              </label>
            ))}
            <Button disabled={!chosen.some(Boolean)} onClick={applyPick}>
              确认引用
            </Button>
          </>
        ) : null}
      </dialog>
    </section>
  );
}
