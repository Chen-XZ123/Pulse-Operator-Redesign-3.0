import { LessonItems } from "../../../../../src/demo/simulation";
"use client";
import { QuizPanel } from "./quiz-panel";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import { useCommandRecovery } from "./use-command-recovery";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ApiClientError,
  getExitPulseResults,
  getLivePollResults,
  getLearningSignalResults,
  type ClassSessionView,
  type ClassroomPreparation,
  type TeachingConsoleSnapshot,
  type SurveyResult,
  type LivePollResult,
  type LearningSignalResult,
  type PreparationItem,
} from "@classroom-tool/api-client";
import { useI18n } from "../_components/i18n";
import { checkInIsOpen } from "../_components/check-in-state";
import { Button, Notice, ConfirmDialog } from "../_components/ui";
import { ServerDeadline } from "../_components/server-deadline";
import { AnonymousExportControls } from "./anonymous-export-controls";
import { SurveyResultBreakdown } from "../_components/survey-result-breakdown";
import { TeacherControlControls } from "./teacher-control-controls";
import { SurveyWallControls } from "./survey-wall-controls";
import { IdentityRevealControl } from "./identity-reveal-control";
import { clientOptions } from "./operator-client";
import {
  advanceWorkbenchCommand,
  type ActivityItem,
  type ActivityKind,
  type WorkbenchCommand,
  type WorkbenchOperation,
} from "./activity-workbench-command";
import { ActivityCategory } from "./activity-category";
import {
  persistWorkbenchPhase,
  runWorkbenchPhases,
} from "./activity-workbench-recovery";
import { RecoveryStorageUnavailableError } from "../_components/auth/session-client";
import styles from "./activity-workbench.module.css";

export type ActivityRequest = {
  kind: ActivityKind;
  revision: number;
  activityId?: string | undefined;
};
type Entry = {
  id: string;
  kind: ActivityKind;
  title: string;
  runtime?: ActivityItem | undefined;
  prepared?: PreparationItem;
};
const collecting = (a: ActivityItem) =>
  [
    "open",
    "profile_open",
    "profile_paused",
    "active",
    "active_paused",
  ].includes(a.state);
export function ActivityWorkbench({
  preparing,
  accountId,
  courseId,
  session,
  snapshot,
  preparation,
  visible,
  listTarget,
  request,
  onRefresh,
  onOpenTemplates,
  checkIn,
  onToggleCheckIn,
  onOpenReports,
  onReturnSlides,
  onBusyChange,
  externalBusy,
}: {
  preparing: boolean;
  accountId: string;
  courseId: string;
  session: ClassSessionView;
  snapshot: TeachingConsoleSnapshot | undefined;
  preparation: ClassroomPreparation | undefined;
  externalBusy: boolean;
  checkIn: ReactNode;
  onToggleCheckIn: () => void;
  visible: boolean;
  listTarget: HTMLElement | null;
  request?: ActivityRequest | undefined;
  onRefresh: () => Promise<void>;
  onOpenTemplates: (kind: "exit_pulse" | "live_poll" | "quiz") => void;
  onOpenReports: () => void;
  onReturnSlides: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const writeLease = useSessionWriteLease();

  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  const label = (kind: ActivityKind) =>
    ({
      live_poll: zh ? "问卷 / 投票" : "Survey / Poll",
      exit_pulse: zh ? "离场反馈" : "Exit Pulse",
      learning_signal: zh ? "学习信号" : "Learning signal",
      networking: "Speed Networking",
    })[kind];
  const runtime = snapshot?.activities ?? [];
  const entries: Entry[] = (preparation?.items ?? [])
    .filter(
      (p) =>
        p.activity_kind !== "learning_signal" &&
        p.activity_kind !== "networking",
    )
    .map((p) => ({
      id: p.runtime_id,
      kind: p.activity_kind,
      title: p.title,
      prepared: p,
      runtime: runtime.find((a) => a.activity_id === p.runtime_id),
    }));
  for (const a of runtime)
    if (
      a.activity_kind !== "learning_signal" &&
      !entries.some((e) => e.id === a.activity_id)
    )
      entries.push({
        id: a.activity_id,
        kind: a.activity_kind,
        title: a.title,
        runtime: a,
      });
  for (const kind of ["live_poll", "exit_pulse"] as const)
    if (!entries.some((e) => e.kind === kind))
      entries.push({ id: kind, kind, title: label(kind) });
  const [selected, setSelected] = useState("checkin"),
    [modal, setModal] = useState<"results" | null>(null),
    [controlsOpen, setControlsOpen] = useState(true),
    [confirmation, setConfirmation] = useState<WorkbenchCommand | null>(null);
  const entry =
      entries.find((e) => e.id === selected) ??
      entries.find((e) => e.kind === selected),
    a = entry?.runtime;
  const isSurvey = entry?.kind === "live_poll" || entry?.kind === "exit_pulse";
  const [projectionTarget, setProjectionTarget] =
    useState<HTMLDivElement | null>(null);
  const [minutes, setMinutes] = useState(2),
    [mode, setMode] = useState<"identified" | "pseudonymous" | "anonymous">(
      "identified",
    ),
    [visibility, setVisibility] = useState<
      "operator" | "display" | "reviewed_display"
    >("display");
  const pendingRequestFocus = useRef<{
    origin: Element | null;
    revision: number;
  } | null>(null);
  const configurationDirty = useRef(false);
  const configurationSelection = useRef(selected);
  const [resultReady, setResultReady] = useState(false);
  const [resultVisited, setResultVisited] = useState<string>();
  const [wallBusy, setWallBusy] = useState(false);
  useEffect(() => {
    if (modal === "results" && a) setResultVisited(a.activity_id);
  }, [modal, a?.activity_id]);
  useEffect(() => setResultReady(false), [selected, modal]);
  const [pending, setPending] = useState<WorkbenchCommand | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<string | null>(null);
  const storageKey = `classroom-tool.activity-workbench.v1:${accountId}:${courseId}:${session.class_session_id}`;
  const alive = useRef(true),
    lock = useRef(false);
  useEffect(() => {
    alive.current = true;
    try {
      const stored = sessionStorage.getItem(storageKey);
      if (stored) {
        const c = JSON.parse(stored) as WorkbenchCommand;
        if (c.key && c.operation && c.kind) {
          setPending(c);
          if (c.leaseId !== writeLease?.id)
            void onRefresh().catch(() => undefined);
          setError(
            c.leaseId !== writeLease?.id
              ? zh
                ? "上次登录的操作结果尚未确认，已重新读取课堂状态。请先核对；原操作已保留。"
                : "An action from the previous sign-in is unconfirmed. Review the refreshed classroom state; the original action is preserved."
              : zh
                ? "上次操作尚未确认，请重试同一操作。"
                : "The last action is unconfirmed. Retry it.",
          );
        }
      }
    } catch {}
    return () => {
      alive.current = false;
    };
  }, [storageKey, zh]);
  useEffect(() => {
    onBusyChange?.(
      busy || wallBusy || (!!pending && pending.leaseId === writeLease?.id),
    );
    return () => onBusyChange?.(false);
  }, [busy, wallBusy, pending, onBusyChange]);
  useEffect(() => {
    if (!visible) {
      setModal(null);
      setConfirmation(null);
    }
  }, [visible]);
  useEffect(() => {
    if (request && !wallBusy) {
      const match = entries.find((e) => e.kind === request.kind);
      if (request.activityId) setSelected(request.activityId);
      else if (match) setSelected(match.id);
      pendingRequestFocus.current = {
        origin: document.activeElement,
        revision: request.revision,
      };
    }
  }, [request?.revision]);
  useEffect(() => {
    const pending = pendingRequestFocus.current;
    if (
      !pending ||
      !request ||
      !entry ||
      pending.revision !== request.revision ||
      (request.activityId
        ? entry.id !== request.activityId
        : entry.kind !== request.kind)
    )
      return;
    const frame = requestAnimationFrame(() => {
      pendingRequestFocus.current = null;
      const current = document.activeElement;
      if (
        current !== pending.origin &&
        current !== document.body &&
        current?.id !== "operator-current-task-heading"
      )
        return;
      document
        .getElementById("operator-activity-preview-heading")
        ?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [request?.revision, entry?.id]);
  useEffect(() => {
    setModal(null);
    setControlsOpen(true);
  }, [selected]);
  useEffect(() => {
    if (configurationSelection.current !== selected) {
      configurationSelection.current = selected;
      configurationDirty.current = false;
    }
    if (configurationDirty.current && !entry?.prepared) return;
    setMinutes(
      Math.max(
        1,
        (entry?.prepared?.configuration.duration_seconds ??
          a?.duration_seconds ??
          (entry?.kind === "networking" ? 60 : 120)) / 60,
      ),
    );
    setMode(
      entry?.prepared?.configuration.participation_mode ??
        a?.participation_mode ??
        "identified",
    );
    setVisibility(
      entry?.prepared
        ? (entry.prepared.configuration.result_visibility ??
            (entry.kind === "exit_pulse" ? "reviewed_display" : "display"))
        : (a?.result_visibility ??
            (entry?.kind === "exit_pulse" ? "reviewed_display" : "display")),
    );
  }, [
    selected,
    a?.activity_id,
    entry?.prepared?.preparation_item_id,
    entry?.prepared?.configuration.duration_seconds,
    entry?.prepared?.configuration.participation_mode,
    entry?.prepared?.configuration.result_visibility,
  ]);
  const save = (c: WorkbenchCommand | null) => {
    persistWorkbenchPhase(storageKey, c);
    if (alive.current) setPending(c);
  };
  async function execute(
    command: WorkbenchCommand,
    explicitSessionRecovery = true,
  ) {
    if (lock.current) return;
    const restoreFocus = captureWorkbenchFocus();
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      await runWorkbenchPhases(command, {
        persist: (c) => persistWorkbenchPhase(storageKey, c),
        pending: (c) => {
          if (alive.current) setPending(c);
        },
        active: () => alive.current,
        advance: async (c) => {
          const next = await advanceWorkbenchCommand(
            writeLease,
            courseId,
            session,
            c,
            explicitSessionRecovery,
          );
          if (
            alive.current &&
            next &&
            ["configure", "open", "present"].includes(next.operation)
          )
            setSelected(next.target);
          return next;
        },
      });
      await onRefresh();
    } catch (e) {
      if (alive.current) {
        const rejected =
          e instanceof ApiClientError &&
          e.status >= 400 &&
          e.status < 500 &&
          ![401, 403].includes(e.status) &&
          !(e.status === 409 && command.leaseId !== writeLease?.id);
        let storageFailure = e instanceof RecoveryStorageUnavailableError;
        if (rejected)
          try {
            save(null);
          } catch {
            storageFailure = true;
          }

        setError(
          storageFailure
            ? zh
              ? "浏览器未能保存原请求，已停止后续发送。恢复浏览器存储后，请重试原操作。"
              : "The original request could not be retained. No further action was sent. Restore browser storage and retry the original action."
            : rejected
              ? zh
                ? "操作未执行：课堂或活动状态已变化，已重新读取，请核对后操作。"
                : "The action was rejected. Review the refreshed classroom state."
              : zh
                ? "操作结果尚未确认，其他写入已暂停。请重试刚才的操作。"
                : "The result is unconfirmed. Retry the same action.",
        );
        await onRefresh().catch(() => undefined);
      }
    } finally {
      lock.current = false;
      if (alive.current) {
        setBusy(false);
        restoreFocus();
      }
    }
  }
  useCommandRecovery(
    pending?.leaseId === writeLease?.id ? pending : null,
    busy,
    (command) => execute(command, false),
  );
  const writeBlocked =
    externalBusy || busy || wallBusy || !!pending || !snapshot;
  const disabled = writeBlocked || session.state !== "active";
  const preparationDisabled =
    writeBlocked ||
    !entry?.prepared ||
    !!a ||
    !["draft", "check_in_open"].includes(session.state);
  const other = runtime.find(
    (i) =>
      (collecting(i) || i.state === "locked") &&
      i.activity_id !== a?.activity_id,
  );
  const command = (
    operation: WorkbenchOperation,
    extra: Partial<WorkbenchCommand> = {},
  ): WorkbenchCommand => ({
    leaseId: writeLease?.id,
    key: crypto.randomUUID(),
    operation,
    kind: entry?.kind ?? "live_poll",
    target:
      a?.activity_id ?? entry?.prepared?.preparation_item_id ?? entry?.id ?? "",
    version: a?.version ?? session.version,
    mode: entry?.prepared?.configuration.participation_mode ?? mode,
    visibility: entry?.prepared
      ? (entry.prepared.configuration.result_visibility ??
        (entry.kind === "exit_pulse" ? "reviewed_display" : "display"))
      : visibility,
    duration: entry?.prepared?.configuration.duration_seconds ?? minutes * 60,
    ...extra,
  });
  const issue = (
    operation: WorkbenchOperation,
    extra: Partial<WorkbenchCommand> = {},
  ) => {
    if (!(operation === "prepare-configure" ? preparationDisabled : disabled))
      void execute(command(operation, extra));
  };
  const present = (presentation: "activity" | "results") => {
    if (
      presentation === "results" &&
      a &&
      a.activity_kind !== "networking" &&
      a.result_visibility === "display" &&
      !a.teacher_control.results_revealed
    ) {
      issue("teacher", { action: "reveal", follow: "show", presentation });
    } else
      issue("present", { presentation, revision: snapshot?.public.revision });
  };
  const start = () => {
    const op =
      entry?.prepared && !a
        ? "materialize"
        : !a
          ? "create"
          : a.activity_kind === "networking"
            ? "open"
            : "configure";
    const launch = command(op, { follow: "start" });
    setConfirmation(
      other
        ? {
            ...launch,
            key: crypto.randomUUID(),
            operation: "finish-other",
            kind: other.activity_kind,
            target: other.activity_id,
            version: other.version,
            continuation: launch,
          }
        : launch,
    );
  };
  const stateLabel = (item?: ActivityItem) =>
    !item
      ? zh
        ? "待启动"
        : "Ready"
      : ({
          lobby: zh ? "待启动" : "Ready",
          draft: zh ? "待启动" : "Ready",
          open: zh ? "收集中" : "Collecting",
          locked: zh ? "已停止收集" : "Collection stopped",
          closed: zh ? "已结束" : "Closed",
          profile_open: zh ? "填写档案" : "Profiles open",
          profile_paused: zh ? "档案已暂停" : "Profiles paused",
          active: zh ? "建立连接" : "Connecting",
          active_paused: zh ? "连接已暂停" : "Connections paused",
          ended: zh ? "已结束" : "Ended",
        }[item.state] ?? item.state);
  const missingTemplate = isSurvey && !a && !entry?.prepared;
  const canPrepare = session.state === "draft" || session.state === "check_in_open";
  const entryState = (item: Entry) => item.runtime || item.prepared
    ? stateLabel(item.runtime) : zh ? "未添加" : "Not added";
  const privateInstructions = entry?.prepared?.teacher_instructions;
  const questions =
    a?.questions ??
    entry?.prepared?.definition_snapshot?.questions.map((q) => ({
      ...q,
      options: q.options?.map((o) => o.label) ?? [],
    })) ??
    [];
  const publicAllowed =
    a &&
    a.result_visibility !== "operator" &&
    (a.activity_kind === "networking" ||
      a.state === "closed" ||
      (a.state === "locked" && a.participation_mode !== "anonymous")) &&
    (a.activity_kind !== "exit_pulse" ||
      a.result_visibility !== "reviewed_display" ||
      !!a.published_at);
  const onTeacher = (
    action: NonNullable<WorkbenchCommand["action"]>,
    seconds?: number,
  ) => issue("teacher", { action, seconds });
  const projectionActions = (
    <>
      <Button
        variant="secondary"
        disabled={!a || disabled}
        onClick={() => present("activity")}
      >
        {zh ? "展示活动题目" : "Show activity"}
      </Button>
      <Button
        variant="secondary"
        disabled={externalBusy || busy || !!pending}
        onClick={onReturnSlides}
      >
        {preparing || snapshot?.public.mode === "slides"
          ? zh ? "返回课件" : "Return to slides"
          : zh ? "大屏切回课件" : "Show slides on display"}
      </Button>
    </>
  );
  const list = (
    <div
      className={styles.list}
      aria-label={zh ? "课堂活动" : "Class activities"}
    >
      <strong>{zh ? "活动目录" : "Activity list"}</strong>
      <button
        type="button"
        disabled={wallBusy}
        aria-pressed={selected === "checkin"}
        onClick={() => setSelected("checkin")}
      >
        <strong>{zh ? "课堂签到" : "Class check-in"}</strong>
        <span>{zh ? "预览学生入口" : "Preview student entry"}</span>
      </button>
      <button
        type="button"
        disabled={wallBusy}
        aria-pressed={selected === "quiz"}
        onClick={() => setSelected("quiz")}
      >
        <strong>{zh ? "学习检查（Quiz）" : "Learning check (Quiz)"}</strong>
        <span>{zh ? "限时作答 · 手动评分" : "Timed exam · rubric review"}</span>
      </button>
      {(["networking", "live_poll", "exit_pulse"] as const)
        .filter(
          (kind) =>
            kind !== "networking" ||
            entries.some((item) => item.kind === kind && item.runtime),
        )
        .map((kind) => {
          const placeholder = entries.find((e) => e.kind === kind && !e.runtime && !e.prepared);
          if (placeholder) return (
            <button type="button" key={kind} data-activity-id={placeholder.id}
              disabled={wallBusy} aria-pressed={entry?.id === placeholder.id}
              onClick={() => setSelected(placeholder.id)}>
              <strong>{label(kind)}</strong>
              <span>{entryState(placeholder)}</span>
            </button>
          );
          return (
          <ActivityCategory
            key={kind}
            className={styles.category}
            title={label(kind)}
            count={
              entries.filter(
                (e) => e.kind === kind && (e.prepared || e.runtime),
              ).length
            }
            revealKey={
              entry?.kind === kind
                ? entry.id
                : preparing ? kind : entries.find(
                    (e) =>
                      e.kind === kind && e.runtime && collecting(e.runtime),
                  )?.id
            }
          >
            {entries
              .filter((e) => e.kind === kind)
              .map((e) => (
                <button
                  type="button"
                  disabled={wallBusy}
                  key={e.id}
                  data-activity-id={e.id}
                  aria-pressed={entry?.id === e.id}
                  onClick={() => setSelected(e.id)}
                >
                  <strong>{e.title}</strong>
                  <small>
                    {(e.runtime?.participation_mode ??
                      e.prepared?.configuration.participation_mode) ===
                    "anonymous"
                      ? zh
                        ? "匿名"
                        : "Anonymous"
                      : e.kind !== "networking" &&
                          (e.runtime?.participation_mode ??
                            e.prepared?.configuration.participation_mode) ===
                            "pseudonymous"
                        ? zh
                          ? "课堂化名"
                          : "Class pseudonym"
                        : zh
                          ? "实名"
                          : "Identified"}
                  </small>
                  <span>
                    {entryState(e)}
                    {e.runtime?.response_count != null
                      ? ` · ${e.runtime.response_count} ${zh ? "份" : "responses"}`
                      : ""}
                  </span>
                </button>
              ))}
          </ActivityCategory>
          );
        })}
      {canPrepare && <LessonItems key={session.class_session_id} id={session.class_session_id} refresh={onRefresh}/>}
      {canPrepare && !missingTemplate && (
        <Button variant="secondary" onClick={() => onOpenTemplates("live_poll")}
          disabled={externalBusy || busy || !!pending}>
          {zh ? "从问卷库添加" : "Add from survey library"}
        </Button>
      )}
    </div>
  );
  const activitySelector = (
    <label className={styles.activitySelector}>
      <span>{zh ? "选择活动" : "Activity"}</span>
      <select
        aria-label={zh ? "选择课堂活动" : "Choose class activity"}
        disabled={wallBusy}
        value={selected}
        onChange={(event) => {
          if (!wallBusy) setSelected(event.target.value);
        }}
      >
        <option value="checkin">{zh ? "课堂签到" : "Class check-in"}</option>
        <option value="quiz">
          {zh ? "学习检查（Quiz）" : "Learning check (Quiz)"}
        </option>
        {(["networking", "live_poll", "exit_pulse"] as const).map((kind) => {
          const category = entries.filter((item) => item.kind === kind);
          return category.length ? (
            <optgroup
              key={kind}
              label={label(kind)}
            >
              {category.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title} · {entryState(item)}
                </option>
              ))}
            </optgroup>
          ) : null;
        })}
      </select>
    </label>
  );
  const controls =
    entry && selected !== "checkin" ? (
      <section
        className={styles.inlineControls}
        onKeyDown={(event) => {
          if (event.key === "Escape" && controlsOpen) {
            event.stopPropagation();
            setControlsOpen(false);
            event.currentTarget
              .querySelector<HTMLButtonElement>("button[aria-expanded]")
              ?.focus();
          }
        }}
        aria-label={`${entry.title} · ${zh ? "控制" : "Controls"}`}
      >
        {!isSurvey ? (
          <button
            type="button"
            className={styles.controlToggle}
            data-disclosure
            aria-expanded={controlsOpen}
            aria-controls="operator-inline-activity-controls"
            onClick={() => setControlsOpen(!controlsOpen)}
          >
            <span>{zh ? "活动控制" : "Activity controls"}</span>
            <span>
              {controlsOpen
                ? zh
                  ? "收起"
                  : "Collapse"
                : zh
                  ? "展开"
                  : "Expand"}
            </span>
          </button>
        ) : null}
        <div
          id="operator-inline-activity-controls"
          tabIndex={0}
          role="region"
          aria-label={zh ? "活动控制详情" : "Activity control details"}
          className={styles.controlBody}
          hidden={!isSurvey && !controlsOpen}
        >
          <div
            className={styles.actions}
            role="group"
            aria-label={
              selected === "checkin"
                ? zh
                  ? "签到操作"
                  : "Check-in controls"
                : zh
                  ? "活动操作"
                  : "Activity controls"
            }
          >
            {entry ? (
              <>
                {entry.kind === "networking" ? null : !a || ["lobby", "draft"].includes(a.state) ? (
                  <Button
                    prominent
                    disabled={
                      disabled ||
                      !Number.isInteger(minutes) ||
                      minutes < 1 ||
                      minutes > 180
                    }
                    onClick={start}
                  >
                    {zh ? "启动并展示" : "Start and show"}
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    disabled={
                      disabled ||
                      (["locked", "closed"].includes(a.state) && !!other)
                    }
                    onClick={() =>
                      onTeacher(
                        a.state === "open"
                          ? a.teacher_control.activity_paused
                            ? "resume"
                            : "pause"
                          : "reopen",
                      )
                    }
                  >
                    {a.state === "open"
                      ? a.teacher_control.activity_paused
                        ? zh
                          ? "恢复收集"
                          : "Resume collection"
                        : zh
                          ? "暂停收集"
                          : "Pause collection"
                      : zh
                        ? "重新开放"
                        : "Reopen"}
                  </Button>
                )}
                {!isSurvey ? (
                  <Button
                    variant="secondary"
                    disabled={!a || disabled}
                    onClick={() => present("activity")}
                  >
                    {zh ? "展示活动题目" : "Show activity"}
                  </Button>
                ) : null}
                {!isSurvey ? (
                  <Button
                    variant="secondary"
                    disabled={!a || ["lobby", "draft"].includes(a.state)}
                    id="operator-view-activity-results"
                    onClick={() =>
                      setModal(modal === "results" ? null : "results")
                    }
                  >
                    {modal === "results"
                      ? zh
                        ? "返回活动题目"
                        : "Back to questions"
                      : zh
                        ? "查看结果"
                        : "View results"}
                  </Button>
                ) : null}
              </>
            ) : null}
            {selected !== "checkin" && !isSurvey ? (
              <Button
                variant="secondary"
                disabled={externalBusy || busy || !!pending}
                onClick={onReturnSlides}
              >
                {zh ? "返回课件" : "Return to slides"}
              </Button>
            ) : null}
            {a ? (
              <>
                <div className={styles.actions}>
                  {a.activity_kind === "networking" ? (
                    a.state !== "draft" && a.state !== "ended" ? (
                      <Button
                        disabled={disabled}
                        onClick={() => setConfirmation(command("network-end"))}
                      >
                        {zh ? "结束本轮" : "End round"}
                      </Button>
                    ) : null
                  ) : ["open", "locked"].includes(a.state) ? (
                    <Button
                      variant="secondary"
                      disabled={disabled}
                      onClick={() => setConfirmation(command("close"))}
                    >
                      {zh ? "结束活动" : "End activity"}
                    </Button>
                  ) : null}
                </div>
                {a.activity_kind !== "networking" ? (
                  isSurvey ? (
                    <details
                      className={styles.timerMenu}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") {
                          event.preventDefault();
                          event.stopPropagation();
                          event.currentTarget.open = false;
                          event.currentTarget.querySelector("summary")?.focus();
                        }
                      }}
                    >
                      <summary>{zh ? "计时设置" : "Timer settings"} ▾</summary>
                      <div className={styles.timerPopover}>
                        <TeacherControlControls
                          control={a.teacher_control}
                          state={a.state}
                          busy={disabled}
                          canReopen={!other}
                          canReveal={
                            a.result_visibility === "display" &&
                            (a.state === "closed" ||
                              (a.state === "locked" &&
                                a.participation_mode !== "anonymous"))
                          }
                          activityControls={false}
                          compact
                          onAction={onTeacher}
                        />
                      </div>
                    </details>
                  ) : (
                    <TeacherControlControls
                      control={a.teacher_control}
                      state={a.state}
                      busy={disabled}
                      canReopen={!other}
                      canReveal={
                        a.result_visibility === "display" &&
                        (a.state === "closed" ||
                          (a.state === "locked" &&
                            a.participation_mode !== "anonymous"))
                      }
                      activityControls={false}
                      compact
                      onAction={onTeacher}
                    />
                  )
                ) : null}
              </>
            ) : null}
          </div>
          <>
            {entry.kind !== "networking" &&
            (!a || ["lobby", "draft"].includes(a.state)) ? (
              <fieldset disabled={preparationDisabled}>
                <legend>
                  {zh ? "已确认的启动设置" : "Confirmed start settings"}
                </legend>
                <label>
                  {zh ? "参与模式" : "Participation"}
                  <select
                    value={mode}
                    onChange={(e) => {
                      configurationDirty.current = true;
                      setMode(e.target.value as typeof mode);
                    }}
                  >
                    <option value="identified">
                      {zh ? "实名" : "Identified"}
                    </option>
                    <option value="pseudonymous">
                      {zh ? "课堂化名" : "Class display name"}
                    </option>
                    <option value="anonymous">
                      {zh ? "匿名" : "Anonymous"}
                    </option>
                  </select>
                </label>
                <label>
                  {zh ? "时长（分钟）" : "Duration (minutes)"}
                  <input
                    type="number"
                    min="1"
                    max="180"
                    step="1"
                    value={minutes}
                    onChange={(e) => {
                      configurationDirty.current = true;
                      setMinutes(Number(e.target.value));
                    }}
                  />
                </label>
                {entry.kind !== "learning_signal" && (
                  <label>
                    {zh ? "结果可见性" : "Result visibility"}
                    <select
                      value={visibility}
                      onChange={(e) => {
                        configurationDirty.current = true;
                        setVisibility(e.target.value as typeof visibility);
                      }}
                    >
                      <option value="operator">
                        {zh ? "仅教师" : "Teacher only"}
                      </option>
                      <option value="display">
                        {zh ? "大屏汇总" : "Display aggregate"}
                      </option>
                      {entry.kind === "exit_pulse" ? (
                        <option value="reviewed_display">
                          {zh ? "审核后公布" : "After review"}
                        </option>
                      ) : null}
                    </select>
                  </label>
                )}
                {entry.prepared && preparation && !a && (
                  <Button
                    disabled={
                      preparationDisabled ||
                      !Number.isInteger(minutes) ||
                      minutes < 1 ||
                      minutes > 180
                    }
                    onClick={() =>
                      issue("prepare-configure", {
                        version: preparation.revision,
                        preparedItem: {
                          title: entry.prepared!.title,
                          teacher_instructions:
                            entry.prepared!.teacher_instructions,
                        },
                        mode,
                        visibility,
                        duration: minutes * 60,
                      })
                    }
                  >
                    {zh ? "保存启动设置" : "Save start settings"}
                  </Button>
                )}
              </fieldset>
            ) : null}
            {a ? (
              <>
                <ServerDeadline
                  closesAt={a.closes_at}
                  serverTime={
                    snapshot?.public.server_time ?? new Date().toISOString()
                  }
                  teacherControl={a.teacher_control}
                  open={collecting(a)}
                  sound={false}
                />
              </>
            ) : null}
          </>
        </div>
      </section>
    ) : null;
  return (
    <>
      {listTarget ? createPortal(list, listTarget) : null}
      {visible ? (
        <div className={styles.heading}>
          {isSurvey && !missingTemplate ? (
            <div
              className={styles.viewControls}
              role="group"
              aria-label={zh ? "教师查看内容" : "Teacher view"}
            >
              <Button
                variant="secondary"
                aria-pressed={modal !== "results"}
                onClick={() => setModal(null)}
              >
                {zh ? "题目" : "Questions"}
              </Button>
              <Button
                variant="secondary"
                id="operator-view-activity-results"
                aria-pressed={modal === "results"}
                disabled={!a || ["lobby", "draft"].includes(a.state)}
                onClick={() => setModal("results")}
              >
                {zh ? "结果与讲解" : "Results"}
              </Button>

            </div>
          ) : null}
          <span>
            {a &&
            snapshot?.public.activity_id === a.activity_id &&
            snapshot.public.mode !== "slides"
              ? zh
                ? "已选为大屏内容"
                : "Selected on display"
              : zh
                ? "仅教师预览"
                : "Teacher preview"}
          </span>
          {!preparing && activitySelector}
        </div>
      ) : null}
      <div
        className={styles.workbench}
        data-survey-management={isSurvey}
        hidden={!visible || selected === "quiz"}
        onKeyDown={(event) => {
          if (event.key === "Escape" && modal === "results") {
            event.stopPropagation();
            setModal(null);
            document.getElementById("operator-view-activity-results")?.focus();
          }
        }}
      >
        {error ? (
          <Notice tone="error" announce>
            {error}
          </Notice>
        ) : null}
        {pending ? (
          <Button
            pending={busy}
            pendingLabel={zh ? "正在处理活动…" : "Processing activity…"}
            onClick={() => void execute(pending)}
          >
            {zh ? "重试刚才的操作" : "Retry the last action"}
          </Button>
        ) : null}
        {missingTemplate && entry ? (
          <div className={styles.missingTemplate}>
            <h2 id="operator-activity-preview-heading" tabIndex={-1}>
              {zh ? `本堂未添加${label(entry.kind)}` : `No ${label(entry.kind)} added`}
            </h2>
            <p>{canPrepare
              ? zh ? "从问卷库选择模板，添加到本堂后即可预览题目。" : "Add a template from the survey library to preview questions."
              : zh ? "课堂开始后无法再添加问卷。下次可在备课时从问卷库添加。" : "Add a template during preparation before the next class."}</p>
            {canPrepare && (
              <Button disabled={externalBusy || busy || !!pending}
                onClick={() => onOpenTemplates(entry.kind === "exit_pulse" ? "exit_pulse" : "live_poll")}>
                {zh ? "从问卷库添加" : "Add from survey library"}
              </Button>
            )}
            {!preparing && snapshot?.public.mode !== "slides" && (
              <Button variant="secondary" disabled={externalBusy || busy || !!pending}
                onClick={onReturnSlides}>
                {zh ? "大屏切回课件" : "Show slides on display"}
              </Button>
            )}
          </div>
        ) : isSurvey ? (
          <div className={styles.surveyTopRow}>
            {" "}
            {isSurvey && entry ? (
              <header className={styles.surveyIdentity}>
                <div>
                  <small>
                    {label(entry.kind)} ·{" "}
                    {mode === "anonymous"
                      ? zh
                        ? "匿名"
                        : "Anonymous"
                      : mode === "pseudonymous"
                        ? zh
                          ? "课堂化名"
                          : "Pseudonymous"
                        : zh
                          ? "实名"
                          : "Identified"}{" "}
                    · {stateLabel(a)}
                  </small>
                  <h2 id="operator-activity-preview-heading" tabIndex={-1}>
                    {entry.title}
                  </h2>
                </div>
                <span>
                  <strong>{a?.response_count ?? "—"}</strong>
                  {zh ? "份回答" : "responses"}
                </span>
              </header>
            ) : null}
            {controls}
          </div>
        ) : (
          controls
        )}
        <div
          className={styles.preview}
          hidden={missingTemplate}
          tabIndex={0}
          role="region"
          aria-label={zh ? "活动预览" : "Activity preview"}
        >
          {entry &&
          (modal === "results" || (a && resultVisited === a.activity_id)) ? (
            <section
              hidden={modal !== "results"}
              aria-label={`${entry.title} · ${zh ? "结果" : "Results"}`}
            >
              <h2
                className={styles.resultHeading}
                hidden={isSurvey}
                id={
                  modal === "results" && !isSurvey
                    ? "operator-activity-preview-heading"
                    : undefined
                }
                tabIndex={-1}
              >
                {entry.title} · {zh ? "结果" : "Results"}
              </h2>
              {a ? (
                <>
                  {a.activity_kind === "networking" ? (
                    <div className={styles.metrics}>
                      <span>
                        <strong>{a.response_count ?? 0}</strong>
                        {zh ? "份档案" : "profiles"}
                      </span>
                      <span>
                        <strong>{a.connection_count ?? 0}</strong>
                        {zh ? "条连接" : "connections"}
                      </span>
                    </div>
                  ) : (
                    <ActivityResults
                      key={a.activity_id}
                      courseId={courseId}
                      sessionId={session.class_session_id}
                      item={a}
                      projectionTarget={projectionTarget}
                      projectionActions={projectionActions}
                      onReady={setResultReady}
                      onWallBusy={setWallBusy}
                      presentationDisabled={disabled || !publicAllowed}
                      wallManagementDisabled={
                        externalBusy || busy || !!pending || !snapshot
                      }
                      displayMode={snapshot?.public.mode ?? "legacy"}
                      displayingResults={
                        snapshot?.public.mode === "results" &&
                        snapshot.public.activity_id === a.activity_id
                      }
                      onPresentQuestion={(wallControl) => {
                        if (disabled || !publicAllowed) return;
                        const alreadySelected =
                          snapshot?.public.mode === "results" &&
                          snapshot.public.activity_id === a.activity_id;
                        const needsReveal =
                          a.result_visibility === "display" &&
                          !a.teacher_control.results_revealed;
                        const focus = command("wall", {
                          wallControl,
                          ...(alreadySelected
                            ? {}
                            : {
                                continuation: command("present", {
                                  presentation: "results",
                                  revision: snapshot?.public.revision,
                                }),
                              }),
                        });
                        // The existing reveal command resets the wall. Confirm it before
                        // setting the selected question, retaining each original phase.
                        if (needsReveal)
                          issue("teacher", {
                            action: "reveal",
                            presentation: "results",
                            continuation: focus,
                          });
                        else void execute(focus);
                      }}
                    />
                  )}
                  <div className={styles.resultActions}>
                    {a.activity_kind === "exit_pulse" &&
                    a.state === "closed" ? (
                      <>
                        <Button
                          disabled={disabled || !resultReady}
                          onClick={() =>
                            issue("review", { decision: "keep_private" })
                          }
                        >
                          {zh ? "审核：保持私密" : "Review: keep private"}
                        </Button>
                        <Button
                          disabled={disabled || !resultReady}
                          onClick={() =>
                            setConfirmation(
                              command("review", {
                                decision: "publish_aggregate",
                              }),
                            )
                          }
                        >
                          {zh
                            ? "审核：允许公布汇总"
                            : "Review: allow aggregate"}
                        </Button>
                        <Button
                          disabled={
                            disabled ||
                            !resultReady ||
                            a.review_decision !== "publish_aggregate" ||
                            !!a.published_at
                          }
                          onClick={() => setConfirmation(command("publish"))}
                        >
                          {zh
                            ? "发布审核后的汇总"
                            : "Publish reviewed aggregate"}
                        </Button>
                      </>
                    ) : null}
                    {a.activity_kind === "networking" ? (
                      <Button
                        disabled={disabled || !publicAllowed}
                        onClick={() => present("results")}
                      >
                        {zh ? "将结果展示到大屏" : "Show results on display"}
                      </Button>
                    ) : null}
                    {a.participation_mode !== "anonymous" &&
                    session.state === "completed" ? (
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setModal(null);
                          onOpenReports();
                        }}
                      >
                        {zh ? "导出课堂记录" : "Export class records"}
                      </Button>
                    ) : null}
                  </div>
                  {!publicAllowed && !isSurvey ? (
                    <Notice>
                      {zh
                        ? a.state === "open"
                          ? "结束活动后才能公布结果；当前仅在教师端查看。"
                          : "当前结果仅教师可见；需要满足本活动的可见性与审核发布条件后才能上屏。"
                        : "Results are private until this activity's visibility and publication requirements are met."}
                    </Notice>
                  ) : null}
                </>
              ) : null}
            </section>
          ) : null}
          {modal !== "results" ? (
            <>
              {selected === "checkin" ? (
                <>
                  <h2>{zh ? "签到入口预览" : "Check-in preview"}</h2>
                  <p>{preparing
                    ? zh ? "上课时可在顶部管理签到。" : "Manage check-in from the teaching toolbar."
                    : zh ? "点击顶部签到人数可管理签到。" : "Select the attendance count to manage check-in."}</p>
                  {checkIn}
                </>
              ) : entry ? (
                <>
                  <div className={styles.row} hidden={isSurvey}>
                    <span className={styles.pill}>
                      {label(entry.kind)} ·{" "}
                      {mode === "identified"
                        ? zh
                          ? "实名"
                          : "Identified"
                        : mode === "anonymous"
                          ? zh
                            ? "匿名"
                            : "Anonymous"
                          : zh
                            ? "课堂化名"
                            : "Class display name"}
                    </span>
                    <span className={styles.pill}>{stateLabel(a)}</span>
                  </div>
                  <h2
                    id={
                      isSurvey ? undefined : "operator-activity-preview-heading"
                    }
                    hidden={isSurvey}
                    tabIndex={-1}
                  >
                    {entry.title}
                  </h2>
                  {entry.kind === "networking" ? (
                    <>
                      <p>
                        {zh
                          ? "旧课堂社交已停止启用。保留历史记录；进行中的活动可结束。"
                          : "Classroom networking is retired. History remains available; existing rounds can be ended."}
                      </p>
                      <div className={styles.metrics}>
                        <span>
                          <strong>{a?.response_count ?? 0}</strong>
                          {zh ? "份档案" : "profiles"}
                        </span>
                        <span>
                          <strong>{a?.connection_count ?? 0}</strong>
                          {zh ? "条连接" : "connections"}
                        </span>
                      </div>
                    </>
                  ) : questions.length ? (
                    <ol className={styles.questions}>
                      {questions.map((q, i) => (
                        <li key={i}>
                          <small>
                            {i + 1} / {questions.length} ·{" "}
                            {q.required
                              ? zh
                                ? "必答"
                                : "Required"
                              : zh
                                ? "选答"
                                : "Optional"}
                          </small>
                          <h3>{q.prompt}</h3>
                          {q.options.length ? (
                            <p>{q.options.join(" / ")}</p>
                          ) : null}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p>
                      {zh
                        ? "先从模板库选择本课堂要使用的问卷。"
                        : "Choose a saved survey template for this class."}
                    </p>
                  )}
                  {a && !isSurvey ? (
                    <div className={styles.response}>
                      <strong>
                        {a.response_count ?? "—"} {zh ? "份回答" : "responses"}
                      </strong>
                      <ServerDeadline
                        closesAt={a.closes_at}
                        serverTime={
                          snapshot?.public.server_time ??
                          new Date().toISOString()
                        }
                        teacherControl={a.teacher_control}
                        open={collecting(a)}
                        sound={false}
                      />
                    </div>
                  ) : null}
                </>
              ) : null}
            </>
          ) : null}
        </div>
        <div className={styles.projectionDock} hidden={!isSurvey || missingTemplate}>
          <div ref={setProjectionTarget} hidden={modal !== "results"} />
          {modal !== "results" ? (
            <div className={styles.projectionActions}>
              {projectionActions}
            </div>
          ) : null}
        </div>
        {!missingTemplate && selected !== "checkin" && session.state !== "active" ? (
          <Notice>
            {session.state === "completed"
              ? zh
                ? "课堂已结束，不能再启动活动。"
                : "This class has ended; activities cannot be started."
              : zh
                ? "课堂尚未开始。请先确认备课完成、开放签到，再点击上方的“开始上课”。"
                : "The class has not started. Confirm preparation, open check-in, then choose Start class above."}
          </Notice>
        ) : null}
        {other ? (
          <Notice>
            {zh
              ? `当前正在收集「${other.title}」，选择和预览其他活动不会改变收集状态。`
              : `${other.title} is collecting. Previewing another activity does not change collection.`}
          </Notice>
        ) : null}
        <details className={styles.instructions}>
          <summary>
            {zh
              ? "教师说明 · 仅教师可见"
              : "Teacher instructions · Teacher only"}
          </summary>
          <p>
            {privateInstructions ||
              (zh
                ? "先说明活动目标，给同学独立思考的时间，再邀请分享。"
                : "Explain the activity, give students thinking time, then invite them to share.")}
          </p>
        </details>
      </div>
      {visible && selected === "quiz" ? (
        <QuizPanel
          key={`${accountId}:${session.class_session_id}`}
          accountId={accountId}
          courseId={courseId}
          sessionId={session.class_session_id}
          classState={session.state}
          onOpenLibrary={canPrepare ? () => onOpenTemplates("quiz") : undefined}
          onRefresh={onRefresh}
        />
      ) : null}
      <ConfirmDialog
        open={!!confirmation}
        title={zh ? "确认活动操作" : "Confirm activity action"}
        description={
          confirmation?.operation === "finish-other"
            ? zh
              ? `结束当前活动「${other?.title}」并启动「${entry?.title}」。已接受的回答和连接会保留。`
              : `End ${other?.title} and start ${entry?.title}. Accepted answers and connections are preserved.`
            : confirmation?.follow === "start"
              ? zh
                ? `启动「${entry?.title}」并展示到大屏，开始接收学生参与。`
                : `Start ${entry?.title}, show it on the display and accept participation.`
              : confirmation?.operation === "network-restart"
                ? zh
                  ? "当前轮次会保留为历史记录，并创建新的一轮。"
                  : "The current round will be kept in history and a new round created."
                : zh
                  ? "该操作会更新活动状态或结果发布范围。"
                  : "This updates the activity state or result publication."
        }
        confirmLabel={zh ? "确认" : "Confirm"}
        cancelLabel={zh ? "取消" : "Cancel"}
        pending={busy}
        pendingLabel={zh ? "正在处理…" : "Working…"}
        onCancel={() => setConfirmation(null)}
        onConfirm={() => {
          if (confirmation) {
            const c = confirmation;
            setConfirmation(null);
            void execute(c);
          }
        }}
        variant="primary"
      />
    </>
  );
}
function ActivityResults({
  courseId,
  sessionId,
  item,
  onReady,
  onPresentQuestion,
  presentationDisabled,
  wallManagementDisabled,
  displayingResults,
  displayMode,
  onWallBusy,
  projectionTarget,
  projectionActions,
}: {
  onPresentQuestion: (
    control: import("@classroom-tool/api-client").SurveyWallControlRequest,
  ) => void;
  presentationDisabled: boolean;
  wallManagementDisabled: boolean;
  displayingResults: boolean;
  displayMode: string;
  onWallBusy: (busy: boolean) => void;
  projectionTarget: HTMLElement | null;
  projectionActions: ReactNode;
  onReady: (ready: boolean) => void;
  courseId: string;
  sessionId: string;
  item: ActivityItem;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  const [inspected, setInspected] = useState(0);
  const [result, setResult] = useState<
      SurveyResult | LivePollResult | LearningSignalResult
    >(),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    const read = async () => {
      try {
        const get =
          item.activity_kind === "exit_pulse"
            ? getExitPulseResults
            : item.activity_kind === "live_poll"
              ? getLivePollResults
              : getLearningSignalResults;
        const r = await get(courseId, item.activity_id, {
          ...clientOptions,
          signal: abort.signal,
        });
        if (!abort.signal.aborted) {
          setResult(r);
          onReady(r.projection_status === "ready");
          setFailed(false);
        }
      } catch {
        if (!abort.signal.aborted) {
          onReady(false);
          setFailed(true);
        }
      }
    };
    void read();
    const timer = setInterval(() => void read(), 2000);
    return () => {
      abort.abort();
      clearInterval(timer);
    };
  }, [courseId, item.activity_id, item.activity_kind, onReady]);
  const inspectedQuestion = result?.questions[inspected];
  const wallControls =
    result &&
    (item.activity_kind === "exit_pulse" ||
      item.activity_kind === "live_poll") ? (
      <div hidden={failed}>
        <SurveyWallControls
          key={item.activity_id}
          courseId={courseId}
          activityId={item.activity_id}
          activityKind={item.activity_kind}
          initial={result}
          preparedQuestionId={inspectedQuestion?.question_id ?? null}
          onPresentQuestion={onPresentQuestion}
          presentationDisabled={
            presentationDisabled ||
            failed ||
            result.projection_status !== "ready"
          }
          managementDisabled={wallManagementDisabled || failed}
          displayingResults={displayingResults}
          displayMode={displayMode}
          onBusyChange={onWallBusy}
          additionalActions={projectionActions}
        />
      </div>
    ) : null;
  return (
    <>
      {failed ? (
        <Notice tone="error">
          {zh
            ? "结果暂时不可用，正在重新读取。"
            : "Results are unavailable; retrying."}
        </Notice>
      ) : null}
      {result ? (
        <div hidden={failed} className={styles.surveyResults}>
          <div className={styles.inspectControls}>
            <label>
              {zh ? "教师查看" : "Teacher view"}
              <select
                aria-label={zh ? "教师查看题目" : "Question to inspect"}
                value={inspectedQuestion ? inspected : -1}
                onChange={(event) => setInspected(Number(event.target.value))}
              >
                <option value={-1}>{zh ? "回答概况" : "Overview"}</option>
                {result.questions.map((q, index) => (
                  <option key={q.question_id} value={index}>
                    {index + 1}. {q.prompt}
                  </option>
                ))}
              </select>
            </label>
            <small>
              {zh
                ? "切换查看不会改变大屏"
                : "Inspecting does not change the display"}
            </small>
          </div>
          {result.projection_status === "pending" ? (
            <p role="status">{zh ? "正在生成结果" : "Preparing results"}</p>
          ) : null}
          {(item.activity_kind === "exit_pulse" ||
            item.activity_kind === "live_poll") &&
          item.state === "closed" &&
          result.participation_mode === "anonymous" &&
          result.projection_status === "ready" ? (
            <AnonymousExportControls
              key={`${courseId}:${item.activity_id}`}
              courseId={courseId}
              scopeId={item.activity_id}
            />
          ) : null}
          {item.activity_kind !== "learning_signal" &&
          !(
            result.participation_mode === "anonymous" && item.state !== "closed"
          ) ? (
            <SurveyQuestionDetails
              result={result}
              question={inspectedQuestion}
              identityControl={
                (item.activity_kind === "exit_pulse" ||
                  item.activity_kind === "live_poll") &&
                result.participation_mode !== "anonymous" ? (
                  <IdentityRevealControl
                    courseId={courseId}
                    classSessionId={sessionId}
                    targetInstanceId={item.activity_id}
                    surveyKind={item.activity_kind}
                    expectedResultVersion={result.version}
                  />
                ) : null
              }
            />
          ) : (
            <>
              {result.participation_mode === "anonymous" &&
              item.state !== "closed" ? (
                <p className={styles.emptyResults} role="status">
                  {zh
                    ? "匿名回答收集中。结束活动后可查看无身份的最终回答。"
                    : "Collecting anonymous responses. Final answers are available after the activity closes."}
                </p>
              ) : (
                <SurveyResultBreakdown
                  questions={
                    inspectedQuestion ? [inspectedQuestion] : result.questions
                  }
                  respondents={
                    "respondents" in result ? result.respondents : undefined
                  }
                  anonymousAnswers={result.anonymous_answers}
                  {...(item.activity_kind === "learning_signal"
                    ? { activityKind: "learning_signal" as const }
                    : {})}
                />
              )}
            </>
          )}
          <details
            className={styles.resultDetails}
            hidden={
              result.response_count === 0 ||
              (result.participation_mode === "anonymous" &&
                item.state !== "closed")
            }
          >
            <summary>
              {zh ? "全部题目与回答记录" : "All questions and responses"}
            </summary>
            <SurveyResultBreakdown
              questions={result.questions}
              respondents={
                "respondents" in result ? result.respondents : undefined
              }
              anonymousAnswers={result.anonymous_answers}
              showRespondents
              {...(item.activity_kind === "learning_signal"
                ? { activityKind: "learning_signal" as const }
                : {})}
            />
          </details>
          {!projectionTarget ? wallControls : null}
        </div>
      ) : failed ? null : (
        <Notice>{zh ? "读取结果中…" : "Loading results…"}</Notice>
      )}
      {projectionTarget
        ? createPortal(
            <>
              {wallControls}
              {!result || failed ? projectionActions : null}
            </>,
            projectionTarget,
          )
        : null}
    </>
  );
}

type ActivityResultData = SurveyResult | LivePollResult | LearningSignalResult;
type InspectedQuestion = ActivityResultData["questions"][number];
function SurveyQuestionDetails({
  result,
  question,
  identityControl,
}: {
  result: ActivityResultData;
  question: InspectedQuestion | undefined;
  identityControl: ReactNode;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  const respondents =
    "respondents" in result
      ? result.respondents?.filter((r) =>
          Object.hasOwn(r.answers, question?.question_id ?? ""),
        )
      : undefined;
  const anonymous = result.anonymous_answers?.filter((answers) =>
    Object.hasOwn(answers, question?.question_id ?? ""),
  );
  const labels = new Map(
    question?.options.map((option) => [option.option_id, option.label]) ?? [],
  );
  const answerText = (value: unknown): string =>
    Array.isArray(value)
      ? value.map((v) => labels.get(String(v)) ?? String(v)).join(" → ")
      : (labels.get(String(value)) ?? String(value));
  const entries = Object.entries(question?.responses ?? {}).filter(
    ([key]) => key !== "answered",
  );
  const maximum = Math.max(1, ...entries.map(([, count]) => count));
  return (
    <section
      className={styles.questionDetails}
      aria-label={zh ? "当前题目结果" : "Current question results"}
    >
      {question ? (
        <h3>{question.prompt}</h3>
      ) : (
        <SurveyResultBreakdown
          questions={result.questions}
          anonymousAnswers={result.anonymous_answers}
        />
      )}
      {!question ? null : result.response_count === 0 ? (
        <p className={styles.emptyResults} role="status">
          {zh
            ? "还没有同学提交回答。提交后，这里会显示统计和回答记录。"
            : "No responses yet. Statistics and response records will appear here."}
        </p>
      ) : (
        <>
          {question.type === "ranking" ? (
            <SurveyResultBreakdown questions={[question]} />
          ) : question.type !== "free_text" ? (
            <ul
              className={styles.answerChart}
              aria-label={zh ? "选项统计" : "Option counts"}
            >
              {entries.map(([key, count]) => (
                <li key={key}>
                  <span>
                    {labels.get(key) ??
                      (question.type === "scale"
                        ? `${zh ? "量表" : "Scale"}: ${key}`
                        : key)}
                  </span>
                  <i aria-hidden="true">
                    <span style={{ width: `${(count / maximum) * 100}%` }} />
                  </i>
                  <strong>{count}</strong>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
      <div
        className={styles.responseHeading}
        hidden={!question || result.response_count === 0}
      >
        <h4>
          {result.participation_mode === "anonymous"
            ? zh
              ? "最终匿名回答"
              : "Final anonymous responses"
            : zh
              ? "本题回答记录"
              : "Responses to this question"}
        </h4>
        {identityControl}
      </div>
      {question &&
      result.response_count > 0 &&
      (respondents?.length || anonymous?.length) ? (
        <table className={styles.responseTable}>
          <thead>
            <tr>
              <th scope="col">
                {result.participation_mode === "anonymous"
                  ? zh
                    ? "回答序号"
                    : "Response"
                  : zh
                    ? "学生"
                    : "Student"}
              </th>
              <th scope="col">{zh ? "回答内容" : "Answer"}</th>
              {respondents?.some((r) => "submitted_at" in r) ? (
                <th scope="col">{zh ? "提交时间" : "Submitted"}</th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {respondents?.map((r) => (
              <tr
                key={
                  "roster_member_id" in r
                    ? r.roster_member_id
                    : r.response_reference
                }
              >
                <td>{r.display_name}</td>
                <td>{answerText(r.answers[question.question_id])}</td>
                {"submitted_at" in r ? (
                  <td>
                    <time dateTime={r.submitted_at}>
                      {new Date(r.submitted_at).toLocaleString(locale)}
                    </time>
                  </td>
                ) : null}
              </tr>
            ))}
            {anonymous?.map((answers, index) => (
              <tr key={index}>
                <td>{index + 1}</td>
                <td>{answerText(answers[question.question_id])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}

function captureWorkbenchFocus() {
  const origin = document.activeElement;
  const heading = document.querySelector<HTMLElement>(
    "#operator-activity-preview-heading",
  );
  return () =>
    requestAnimationFrame(() => {
      if (!heading?.isConnected) return;
      const current = document.activeElement;
      if (current !== origin && current !== document.body) return;
      if (
        origin instanceof HTMLElement &&
        origin.isConnected &&
        origin.getClientRects().length > 0 &&
        !origin.matches(":disabled")
      )
        origin.focus();
      else heading.focus();
    });
}
