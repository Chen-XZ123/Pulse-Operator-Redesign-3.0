"use client";
import { useEffect, useRef, useState } from "react";
import * as api from "@classroom-tool/api-client";
import { useI18n } from "../../_components/i18n";
import { useSessionWriteLease } from "../../_components/auth/use-write-lease";
import { Button, Notice } from "../../_components/ui";
import { clientOptions } from "../operator-client";
import {
  ImportClient,
  clearJobPointer,
  readPointer,
  title,
  type Job,
  type Selection,
  type Item,
} from "./client";
import { QuizPreview } from "./quiz-preview";
import styles from "./import-center.module.css";

export function PreparationImportCenter(props: {
  accountId: string;
  courseId: string;
  courseName: string;
}) {
  const lease = useSessionWriteLease();
  // A remount isolates all callbacks and state across account, course AND lease changes.
  return (
    <ImportCenter
      key={`${props.accountId}:${props.courseId}:${lease?.id ?? "unverified"}`}
      {...props}
    />
  );
}
function ImportCenter({
  accountId,
  courseId,
  courseName,
}: {
  accountId: string;
  courseId: string;
  courseName: string;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN",
    lease = useSessionWriteLease();
  const say = (cn: string, en: string) => (zh ? cn : en);
  const [job, setJob] = useState<Job>(),
    [selected, setSelected] = useState<string[]>([]);
  const [sessions, setSessions] = useState<api.ClassSessionView[]>([]),
    [target, setTarget] = useState("");
  const [classroom, setClassroom] = useState<{
    session: api.ClassSessionView;
    deck: api.CourseDeckDetail | null;
  }>();
  const [primary, setPrimary] = useState(""),
    [intent, setIntent] = useState<"" | "keep" | "replace">("");
  const [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [preview, setPreview] = useState<Item>();
  const [pointerVersion, setPointerVersion] = useState(0),
    [targetError, setTargetError] = useState("");
  const lifetime = useRef<AbortController | null>(null),
    operation = useRef<AbortController | null>(null),
    lock = useRef(false),
    currentJob = useRef<string | undefined>(undefined);
  const pointer =
    typeof window !== "undefined"
      ? readPointer(accountId, courseId, job?.job_id)
      : undefined;
  const frozen = !!job?.selection || !!pointer?.confirm;
  const decks =
    job?.items.filter((i) => i.kind === "deck" && selected.includes(i.id)) ??
    [];
  const makeClient = (signal: AbortSignal) =>
    new ImportClient(accountId, courseId, lease, signal);
  function apply(value: Job) {
    const changed = currentJob.current !== value.job_id;
    currentJob.current = value.job_id;
    setJob(value);
    setPointerVersion((v) => v + 1);
    const frozenSelection =
      value.selection ??
      readPointer(accountId, courseId, value.job_id)?.confirm?.selection;
    if (frozenSelection || changed)
      setSelected(
        frozenSelection?.items ??
          value.items.filter((i) => i.suggested_selected).map((i) => i.id),
      );
    if (frozenSelection) {
      setTarget(frozenSelection.destination?.class_session_id ?? "");
      setPrimary(frozenSelection.destination?.deck?.item_id ?? "");
      setIntent(frozenSelection.destination?.deck?.intent ?? "");
    } else if (changed) {
      setTarget("");
      setPrimary("");
      setIntent("");
    }
    const url = new URL(location.href);
    url.searchParams.set("section", "preparation-import");
    url.searchParams.set("import-course", courseId);
    url.searchParams.set("import-job", value.job_id);
    history.replaceState({}, "", url);
  }
  function failure(e: unknown) {
    const code =
      e instanceof api.ApiClientError
        ? e.code
        : e instanceof Error
          ? e.message
          : "";
    if (e instanceof api.ApiClientError && [401, 403, 404].includes(e.status))
      return say(
        "无法读取任务，请检查当前登录、课程与任务创建者权限。",
        "Cannot read this task. Check your sign-in, course and task ownership.",
      );
    if (code === "original_zip_required")
      return say(
        "请重新选择原 ZIP 文件，以原上传键恢复。",
        "Select the original ZIP to resume with the original upload key.",
      );
    if (code === "expired")
      return say(
        "任务已过期。成功阶段仍保留；如需继续，请重新上传新任务。",
        "Task expired. Successful stages remain; upload a new task to continue.",
      );
    return (
      say(
        "结果尚未确认。请先查询任务结果；若上传未完成，重新选择原 ZIP 恢复。",
        "Result unconfirmed. Check the task first; if upload is incomplete, select the original ZIP to resume.",
      ) + (code ? ` (${code})` : "")
    );
  }
  async function perform(run: (c: ImportClient) => Promise<Job | undefined>) {
    if (lock.current || !lifetime.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const controller = new AbortController();
    operation.current = controller;
    const client = makeClient(
      AbortSignal.any([lifetime.current.signal, controller.signal]),
    );
    try {
      const value = await run(client);
      client.assert();
      if (value) apply(value);
    } catch (e) {
      if (!lifetime.current.signal.aborted && !lease?.signal.aborted) {
        setError(failure(e));
        setPointerVersion((v) => v + 1);
        if (
          e instanceof api.ApiClientError &&
          [401, 403, 404].includes(e.status) &&
          job
        ) {
          setJob(undefined);
          setPreview(undefined);
          setSelected([]);
        }
        // Preserve all pending pointers. Recovery is a separate, visible read action.
      }
    } finally {
      lock.current = false;
      if (!lifetime.current.signal.aborted) {
        setBusy(false);
        setPointerVersion((v) => v + 1);
      }
    }
  }
  useEffect(() => {
    const owner = new AbortController();
    lifetime.current = owner;
    const client = makeClient(owner.signal);
    lock.current = true;
    setBusy(true);
    async function restore() {
      try {
        const url = new URL(location.href);
        const id =
          url.searchParams.get("import-course") === courseId
            ? url.searchParams.get("import-job")
            : null;
        const value = id ? await client.get(id) : await client.recover();
        client.assert();
        if (value) {
          client.remember(value);
          apply(value);
        }
      } catch (e) {
        if (!owner.signal.aborted) setError(failure(e));
      } finally {
        if (!owner.signal.aborted) {
          lock.current = false;
          setBusy(false);
        }
      }
    }
    void restore();
    void api
      .listClassSessions(courseId, { ...clientOptions, signal: owner.signal })
      .then((r) => {
        client.assert();
        setSessions(
          r.class_sessions.filter((s) =>
            ["draft", "check_in_open"].includes(s.state),
          ),
        );
      })
      .catch(() => {
        if (!owner.signal.aborted)
          setTargetError(
            say(
              "课堂列表读取失败，可仅入库或重新读取。",
              "Classrooms unavailable. Import to the library or reload.",
            ),
          );
      });
    return () => {
      owner.abort();
    };
    // This component is keyed by account/course/lease, so its lifetime never changes authority.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!target || frozen) return;
    const controller = new AbortController();
    setClassroom(undefined);
    setIntent("");
    setPrimary("");
    setTargetError("");
    const client = makeClient(controller.signal);
    void Promise.all([
      api.getClassSession(courseId, target, client.options()),
      api.getClassDeck(courseId, target, client.options()),
    ])
      .then(([session, deck]) => {
        client.assert();
        if (!["draft", "check_in_open"].includes(session.state))
          throw new Error("invalid_state");
        setClassroom({ session, deck });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setTargetError(
            say(
              "无法确认课堂状态，请重新选择或仅入素材库。",
              "Could not confirm classroom state. Select again or import to the library.",
            ),
          );
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, frozen]);
  function choose(ids: string[]) {
    setSelected(ids);
    if (!ids.includes(primary)) setPrimary("");
  }
  function upload(file?: File) {
    if (!file) return;
    if (
      !file.name.toLowerCase().endsWith(".zip") ||
      file.size > 128 * 1024 * 1024
    ) {
      setError(
        say(
          "请选择不超过 128 MiB 的交付 ZIP。",
          "Choose a delivery ZIP up to 128 MiB.",
        ),
      );
      return;
    }
    void perform((c) => c.upload(file));
  }
  const pendingSelection = pointer?.confirm?.selection;
  const selection: Selection = pendingSelection ?? {
    items: selected,
    ...(target
      ? {
          destination: {
            class_session_id: target,
            ...(decks.length && classroom && intent
              ? {
                  deck: {
                    item_id: primary,
                    intent,
                    expected_version: classroom.session.version,
                  },
                }
              : {}),
          },
        }
      : {}),
  };
  const ready =
    selected.length > 0 &&
    (!target ||
      (!!classroom &&
        (!decks.length || (!!intent && selected.includes(primary)))));
  const unfinished = job?.items.some(
    (i) =>
      i.selected &&
      (i.library.state !== "succeeded" ||
        (job.selection?.destination && i.binding.state !== "succeeded")),
  );
  function stage(value: Item["library"]) {
    const labels: Record<string, [string, string]> = {
      pending: ["待处理", "Pending"],
      failed: ["失败", "Failed"],
      not_requested: ["未选择课堂", "Not requested"],
      created: ["新建入库", "Created"],
      reused: ["复用已有材料", "Reused"],
      bound: ["已加入课堂", "Added"],
      skipped: ["课堂已有 · 已跳过", "Already present · skipped"],
      kept: ["保留原课件", "Existing deck kept"],
      not_chosen: ["非主课件 · 仅入库", "Not primary · library only"],
      succeeded: ["成功", "Succeeded"],
    };
    const label = labels[value.result?.disposition ?? value.state] ?? [
      value.state,
      value.state,
    ];
    return label[zh ? 0 : 1] + (value.error ? ` · ${value.error}` : "");
  }
  function newPackage() {
    if (busy) return;
    if (job) clearJobPointer(accountId, courseId, job.job_id);
    currentJob.current = undefined;
    setJob(undefined);
    setSelected([]);
    setTarget("");
    setClassroom(undefined);
    setError("");
    setPointerVersion((v) => v + 1);
    const url = new URL(location.href);
    url.searchParams.delete("import-job");
    history.replaceState({}, "", url);
  }
  return (
    <section
      className={styles.center}
      aria-labelledby="import-center-title"
      data-recovery-version={pointerVersion}
    >
      <header>
        <h1 id="import-center-title">{say("导入中心", "Import center")}</h1>
        <p className={styles.muted}>
          {say("统一整理本次备课材料", "Organize materials for this lesson")} ·{" "}
          {courseName}
        </p>
      </header>
      {error ? (
        <Notice tone="warning">
          <span role="alert">{error}</span>
        </Notice>
      ) : null}
      <div className={styles.actions}>
        <span role="status">
          {busy
            ? say("正在处理，请稍候…", "Processing…")
            : job
              ? say("已读取持久任务结果", "Persistent task loaded")
              : say(
                  "上传一个交付 ZIP 后核对材料",
                  "Upload one delivery ZIP to review materials",
                )}
        </span>
        {busy ? (
          <Button
            variant="secondary"
            onClick={() => {
              operation.current?.abort();
            }}
          >
            {say("取消等待", "Cancel waiting")}
          </Button>
        ) : pointer || job ? (
          <Button
            variant="secondary"
            onClick={() =>
              void perform((c) => (job ? c.get(job.job_id) : c.recover()))
            }
          >
            {say("查询任务结果", "Check task result")}
          </Button>
        ) : null}
      </div>
      {!job || job.state === "uploading" ? (
        <div
          className={`${styles.panel} ${styles.upload}`}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (!busy && e.dataTransfer.files.length === 1)
              upload(e.dataTransfer.files[0]);
          }}
        >
          <h2>{say("上传备课交付包", "Upload preparation package")}</h2>
          <p>
            {say(
              "拖入一个 ZIP，或选择文件。有效材料核对后才入库。",
              "Drop a ZIP, or choose a file. Valid materials are saved after confirmation.",
            )}
          </p>
          <label>
            {pointer?.upload
              ? say("重新选择原 ZIP 恢复上传", "Select original ZIP to resume")
              : say("选择交付 ZIP", "Choose delivery ZIP")}
            <input
              type="file"
              accept=".zip,application/zip"
              disabled={busy}
              onChange={(e) => {
                upload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          <p className={styles.muted}>
            {say(
              "支持课件与 Quiz。Surveys 模板尚不支持，不能选择或导入。",
              "Decks and Quiz supported. Survey templates are unsupported and cannot be selected or imported.",
            )}
          </p>
        </div>
      ) : null}
      {job && job.state !== "uploading" ? (
        <>
          <p>
            {say("解析材料", "Parsed materials")} {job.items.length} ·{" "}
            {say("有效", "Valid")}{" "}
            {job.items.filter((i) => i.status === "valid").length} ·{" "}
            {say("无效", "Invalid")}{" "}
            {job.items.filter((i) => i.status === "invalid").length} ·{" "}
            {say("不支持", "Unsupported")}{" "}
            {job.items.filter((i) => i.status === "unsupported").length}
          </p>
          {job.expired ? (
            <Notice tone="warning">
              {say(
                "任务已过期，不能继续写入；已成功阶段保留。",
                "Task expired. No further writes; successful stages remain.",
              )}
            </Notice>
          ) : null}
          {(["deck", "quiz", "survey"] as const).map((kind) => {
            const list = job.items.filter((i) => i.kind === kind),
              valid = list.filter((i) => i.status === "valid");
            return (
              <section
                className={styles.panel}
                key={kind}
                aria-label={
                  kind === "deck"
                    ? say("课件", "Decks")
                    : kind === "quiz"
                      ? "Quiz"
                      : "Surveys"
                }
              >
                <header className={styles.header}>
                  <h2>
                    {kind === "deck"
                      ? say("课件", "Decks")
                      : kind === "quiz"
                        ? "Quiz"
                        : "Surveys"}
                  </h2>
                  <span>
                    {list.filter((i) => selected.includes(i.id)).length} /{" "}
                    {list.length} {say("份已选", "selected")}
                  </span>
                  {!job.selection ? (
                    <div className={styles.actions}>
                      <Button
                        variant="secondary"
                        disabled={
                          busy || frozen || !valid.length || job.expired
                        }
                        onClick={() =>
                          choose([
                            ...new Set([
                              ...selected,
                              ...valid.map((i) => i.id),
                            ]),
                          ])
                        }
                      >
                        {say("全选", "Select all")}
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={
                          busy || frozen || !valid.length || job.expired
                        }
                        onClick={() =>
                          choose(
                            selected.filter(
                              (id) => !list.some((i) => i.id === id),
                            ),
                          )
                        }
                      >
                        {say("取消全选", "Clear selection")}
                      </Button>
                    </div>
                  ) : null}
                </header>
                {!list.length ? (
                  <p className={styles.muted}>
                    {say("本包无此类材料", "No materials of this kind")}
                  </p>
                ) : null}
                {list.map((item) => (
                  <article className={styles.item} key={item.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={selected.includes(item.id)}
                        disabled={
                          busy ||
                          frozen ||
                          job.expired ||
                          item.status !== "valid"
                        }
                        onChange={(e) =>
                          choose(
                            e.target.checked
                              ? [...selected, item.id]
                              : selected.filter((id) => id !== item.id),
                          )
                        }
                      />
                      <strong>{title(item, locale)}</strong>
                    </label>
                    <p className={styles.muted}>
                      {item.file}
                      {item.preview
                        ? ` · ${item.preview.definition.questions.length} ${say("题", "questions")}`
                        : ""}{" "}
                      ·{" "}
                      {item.status === "valid"
                        ? say("校验通过", "Valid")
                        : item.status === "unsupported"
                          ? say(
                              "尚不支持，不能导入",
                              "Unsupported; cannot import",
                            )
                          : say("校验失败，不能选择", "Invalid; cannot select")}
                    </p>
                    {item.issue ? (
                      <p className={styles.error}>
                        {item.issue.code === "unsupported_template"
                          ? say(
                              "等待真实 Survey 模板；本次不支持导入。",
                              "Awaiting a real Survey template; import is unsupported.",
                            )
                          : item.issue.code}{" "}
                        · {item.issue.file}
                        {item.issue.field ? ` · ${item.issue.field}` : ""}
                        {item.issue.line
                          ? ` · ${say("行", "line")} ${item.issue.line}`
                          : ""}
                      </p>
                    ) : null}
                    {item.kind === "quiz" && item.preview ? (
                      <Button
                        variant="secondary"
                        onClick={() => setPreview(item)}
                      >
                        {say("预览内容", "Preview content")}
                      </Button>
                    ) : null}
                    {job.selection && item.selected ? (
                      <>
                        <p>
                          {say("素材库：", "Library: ")}
                          {stage(item.library)}
                        </p>
                        <p>
                          {say("课堂：", "Classroom: ")}
                          {stage(item.binding)}
                        </p>
                        {item.library.state === "succeeded" &&
                        item.binding.state === "failed" ? (
                          <p className={styles.error}>
                            {say(
                              "已入库，未加入课堂。成功入库阶段不会重跑。",
                              "Saved in library, not added to class. The successful library stage will not run again.",
                            )}
                          </p>
                        ) : null}
                      </>
                    ) : null}
                  </article>
                ))}
              </section>
            );
          })}
          {!job.selection ? (
            <section className={`${styles.panel} ${styles.destination}`}>
              <h2>{say("导入到哪里", "Import destination")}</h2>
              <p>
                {say("素材库：", "Library: ")}
                {courseName} · {say("当前课程", "Current course")}
              </p>
              <fieldset disabled={busy || frozen || job.expired}>
                <label>
                  {say(
                    "同时加入课堂（可选）",
                    "Also add to classroom (optional)",
                  )}
                  <select
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                  >
                    <option value="">
                      {say("仅入素材库", "Library only")}
                    </option>
                    {frozen &&
                    target &&
                    !sessions.some((s) => s.class_session_id === target) ? (
                      <option value={target}>{target}</option>
                    ) : null}
                    {sessions.map((s) => (
                      <option
                        key={s.class_session_id}
                        value={s.class_session_id}
                      >
                        {s.title}
                      </option>
                    ))}
                  </select>
                </label>
                <p className={styles.muted}>
                  {say(
                    "仅显示当前课程可修改备课的课堂。导入不会启动活动。",
                    "Only editable classrooms in this course. Import does not start activities.",
                  )}
                </p>
                {targetError ? <p role="alert">{targetError}</p> : null}
                {target && decks.length ? (
                  <>
                    <p>
                      {classroom
                        ? classroom.deck
                          ? say("课堂已有课件：", "Existing deck: ") +
                            classroom.deck.deck.package.title
                          : say("课堂尚无主课件", "No primary deck yet")
                        : say(
                            "正在读取课堂版本…",
                            "Loading classroom version…",
                          )}
                    </p>
                    <label>
                      {say("课堂课件处理", "Classroom deck action")}
                      <select
                        value={intent}
                        onChange={(e) =>
                          setIntent(e.target.value as typeof intent)
                        }
                      >
                        <option value="">
                          {say("请选择", "Choose an action")}
                        </option>
                        <option value="keep">
                          {say(
                            "保留当前课堂课件",
                            "Keep current classroom deck",
                          )}
                        </option>
                        <option value="replace">
                          {say(
                            "使用本次选中的课件（替换）",
                            "Use selected deck (replace)",
                          )}
                        </option>
                      </select>
                    </label>
                    <label>
                      {say(
                        "用于课堂的课件（只选一份）",
                        "Primary deck (one only)",
                      )}
                      <select
                        value={primary}
                        onChange={(e) => setPrimary(e.target.value)}
                      >
                        <option value="">
                          {say("请选择课件", "Choose a deck")}
                        </option>
                        {decks.map((i) => (
                          <option key={i.id} value={i.id}>
                            {title(i, locale)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p className={styles.muted}>
                      {say(
                        "其余课件仍入库。保留时所有新课件仅入库。",
                        "Other decks still enter the library. Keep leaves all new decks in the library only.",
                      )}
                    </p>
                  </>
                ) : null}
              </fieldset>
              {frozen ? (
                <p>
                  {say(
                    "原确认结果尚未知，选择与目标已冻结。查询后只能恢复原确认。",
                    "Original confirmation is unconfirmed. Selection and destination are frozen; query before resuming.",
                  )}
                </p>
              ) : null}
              <div className={styles.actions}>
                <strong>
                  {say("已选择", "Selected")} {selected.length}{" "}
                  {say("份材料", "materials")}
                </strong>
                <Button
                  disabled={
                    busy || job.expired || (!ready && !pendingSelection)
                  }
                  onClick={() =>
                    void perform((c) => c.confirm(job.job_id, selection))
                  }
                >
                  {pendingSelection
                    ? say("恢复原确认", "Resume original confirmation")
                    : say("确认导入", "Confirm import")}
                </Button>
              </div>
            </section>
          ) : (
            <section className={styles.panel}>
              <h2>{say("导入结果", "Import results")}</h2>
              <p>
                {say(
                  "选择和目标已确认并冻结。",
                  "Selection and destination are confirmed and frozen.",
                )}{" "}
                {job.selection.destination
                  ? `${say("目标课堂", "Classroom")}: ${sessions.find((s) => s.class_session_id === target)?.title ?? target}`
                  : say("仅入素材库", "Library only")}
              </p>
              {job.items.some((i) => i.binding.error === "stale_version") ? (
                <Notice tone="warning">
                  {say(
                    "课堂版本已变化。若需更换目标或版本，请用新任务重新确认；已入库内容可复用。",
                    "Classroom version changed. Use a new task to choose a new target/version; saved materials can be reused.",
                  )}
                </Notice>
              ) : null}
              <div className={styles.actions}>
                {unfinished && !job.expired ? (
                  <Button
                    disabled={busy}
                    onClick={() => void perform((c) => c.retry(job.job_id))}
                  >
                    {say("仅重试未成功阶段", "Retry unfinished stages")}
                  </Button>
                ) : null}
              </div>
            </section>
          )}
          <Button
            variant="secondary"
            disabled={busy || (!job.expired && !!pointer?.confirm)}
            onClick={newPackage}
          >
            {say("继续导入新包", "Import another package")}
          </Button>
        </>
      ) : null}
      {preview ? (
        <QuizPreview item={preview} onClose={() => setPreview(undefined)} />
      ) : null}
    </section>
  );
}
