"use client";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiClientError,
  readClassroomPreparation,
  changeClassroomPreparation,
  type ClassroomPreparation,
  type PreparationCommand,
  type PreparationItem,
  type SurveyDefinitionRequest,
  type ClassSessionView,
  type TeachingConsoleSnapshot,
} from "@classroom-tool/api-client";
import {
  runStoredIdempotentCommand,
  readStoredIdempotentCommands,
  RecoveryStorageUnavailableError,
} from "../_components/auth/session-client";
import { useI18n } from "../_components/i18n";
import { Button, Notice, StatusBadge } from "../_components/ui";
import { clientOptions } from "./operator-client";
import { SurveyQuestionFields } from "./survey-template-builder";
import { ActivityCategory } from "./activity-category";
import styles from "./classroom-preparation.module.css";

type Change = PreparationCommand extends infer C
  ? C extends PreparationCommand
    ? Omit<C, "expected_revision">
    : never
  : never;
export function useClassroomPreparation(
  courseId: string,
  classSessionId?: string,
  accountId = "",
) {
  const writeLease = useSessionWriteLease();

  const commandKey = `preparation:v2:${accountId}:${courseId}:${classSessionId ?? ""}`;
  const [pending, setPending] = useState<PreparationCommand>();
  const [saved, setSaved] = useState<{
    scope: string;
    value: ClassroomPreparation;
  }>();
  const snapshot = saved?.scope === commandKey ? saved.value : undefined;
  const latest = useRef<
    { scope: string; value: ClassroomPreparation } | undefined
  >(undefined);
  const unresolved = useRef<PreparationCommand | undefined>(undefined);
  const completed = useRef(
    new Map<string, { revision: number; preparation_item_id?: string }>(),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const epoch = useRef(0);
  const lock = useRef(false);
  const reads = useRef(0);
  const appliedReads = useRef(0);
  const refresh = useCallback(async () => {
    if (!courseId || !classSessionId) return;
    const current = epoch.current;
    const request = ++reads.current;
    try {
      const result = await readClassroomPreparation(
        courseId,
        classSessionId,
        clientOptions,
      );
      // A newer pending poll must not discard a completed command refresh.
      // Only a response already accepted (or a command barrier) supersedes it.
      if (current === epoch.current && request >= appliedReads.current) {
        if (
          !latest.current ||
          latest.current.scope !== commandKey ||
          result.revision >= latest.current.value.revision
        ) {
          appliedReads.current = request;
          latest.current = { scope: commandKey, value: result };
          setSaved(latest.current);
        }
        setError(false);
      }
    } catch {
      if (current === epoch.current && request === reads.current) {
        appliedReads.current = request;
        setSaved(undefined);
        latest.current = undefined;
        setError(true);
      }
    }
  }, [courseId, classSessionId, commandKey]);
  useEffect(() => {
    epoch.current++;
    setSaved(undefined);
    latest.current = undefined;
    completed.current.clear();
    setBusy(false);
    lock.current = false;
    unresolved.current = readStoredIdempotentCommands(commandKey).find(
      (c) => c.storageKey === commandKey,
    )?.payload as PreparationCommand | undefined;
    setPending(unresolved.current);
    void refresh();
    const refreshLocal = () => void refresh();
    window.addEventListener("pulse-demo-state", refreshLocal);
    const timer = setInterval(() => void refresh(), 3000);
    return () => {
      epoch.current++;
      window.removeEventListener("pulse-demo-state", refreshLocal);
      clearInterval(timer);
    };
  }, [refresh, commandKey]);
  const execute = async (body: PreparationCommand) => {
    const cached = completed.current.get(
      `${commandKey}:${JSON.stringify(body)}`,
    );
    if (cached) return cached;
    if (
      lock.current ||
      !classSessionId ||
      (unresolved.current &&
        JSON.stringify(unresolved.current) !== JSON.stringify(body))
    )
      throw new Error("preparation_not_ready");
    lock.current = true;
    appliedReads.current = ++reads.current;
    setBusy(true);
    const current = epoch.current;
    const previouslyUnresolved = unresolved.current;
    let shouldRefresh = true;
    setPending(body);
    unresolved.current = body;
    try {
      const result = await runStoredIdempotentCommand(
        writeLease,
        commandKey,
        body,
        (csrf, key) =>
          changeClassroomPreparation(
            courseId,
            classSessionId,
            body,
            csrf,
            key,
            clientOptions,
          ),
        () => readClassroomPreparation(courseId, classSessionId, clientOptions),
        {
          requireRecoveryStorage: body.action === "apply_template",
          requireExistingRecord:
            body.action === "apply_template" && !!previouslyUnresolved,
        },
      );
      if (current === epoch.current) {
        completed.current.set(`${commandKey}:${JSON.stringify(body)}`, result);
        unresolved.current = undefined;
        setPending(undefined);
      }
      return result;
    } catch (error) {
      if (
        current === epoch.current &&
        error instanceof RecoveryStorageUnavailableError
      ) {
        shouldRefresh = false;
        unresolved.current = previouslyUnresolved;
        setPending(previouslyUnresolved);
      }
      if (
        current === epoch.current &&
        error instanceof ApiClientError &&
        error.status >= 400 &&
        error.status < 500 &&
        (body.action !== "apply_template" || ![401, 403].includes(error.status))
      ) {
        unresolved.current = undefined;
        setPending(undefined);
      }
      throw error;
    } finally {
      if (current === epoch.current) {
        if (shouldRefresh) await refresh();
        if (current === epoch.current) {
          lock.current = false;
          setBusy(false);
        }
      }
    }
  };
  const change = (input: Change) => {
    if (unresolved.current || latest.current?.scope !== commandKey)
      return Promise.reject(new Error("preparation_not_ready"));
    return execute({
      ...input,
      expected_revision: latest.current.value.revision,
    } as PreparationCommand);
  };
  const retry = () => (pending ? execute(pending) : Promise.resolve(undefined));
  return {
    snapshot,
    busy: busy || !!pending,
    retrying: busy,
    pending: !!pending,
    error,
    refresh,
    change,
    retry,
    execute,
    currentRevision: () =>
      latest.current?.scope === commandKey
        ? latest.current.value.revision
        : undefined,
  };
}
export type PreparationModel = ReturnType<typeof useClassroomPreparation>;

export function PreparationSummary({
  model,
  session,
  onTeach,
  saving = false,
  slideCount = 0,
}: {
  saving?: boolean;
  slideCount?: number;
  model: PreparationModel;
  session: ClassSessionView;
  onTeach: () => void;
}) {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  const [failure, setFailure] = useState(false);
  const editable =
    session.state === "draft" || session.state === "check_in_open";
  const count = (model.snapshot?.items.length??0) + ((model.snapshot as (ClassroomPreparation & {quizCount?:number})|undefined)?.quizCount??0);
  const ready =
    model.snapshot?.confirmed_revision != null &&
    model.snapshot.confirmed_revision === model.snapshot.revision;
  return (
    <section
      className={styles.summary}
      aria-label={zh ? "备课准备情况" : "Preparation status"}
    >
      {model.pending && !model.retrying ? (
        <Notice tone="warning" announce>
          {zh
            ? "上次备课操作尚未确认，请重试同一操作。"
            : "The last preparation action is unconfirmed. Retry it."}
          <Button
            disabled={model.retrying}
            onClick={() => {
              setFailure(false);
              void model.retry().catch(() => setFailure(true));
            }}
          >
            {zh ? "重试备课操作" : "Retry preparation action"}
          </Button>
        </Notice>
      ) : null}
      <div data-preparation-counts>
        <p>{slideCount} {zh ? "页课件" : "slides"} · {count} {zh ? "项活动" : "activities"}</p>
      </div>
      <StatusBadge tone={ready ? "success" : "info"}>
        {ready
          ? zh
            ? "备课已确认"
            : "Preparation confirmed"
          : zh
            ? "待确认备课"
            : "Review preparation"}
      </StatusBadge>
      {editable && !ready ? (
        <Button
          disabled={saving || model.busy || !model.snapshot || (!slideCount && !count)}
          title={!slideCount && !count ? zh ? "请先选择课件或添加活动" : "Select a deck or add an activity first" : undefined}
          onClick={() => {
            setFailure(false);
            void model
              .change({ action: "confirm" })
              .catch(() => setFailure(true));
          }}
        >
          {zh ? "确认备课完成" : "Confirm preparation"}
        </Button>
      ) : (
        <Button disabled={saving || model.busy} onClick={onTeach}>
          {session.state === "active"
            ? zh ? "返回上课" : "Resume teaching"
            : session.state === "completed"
              ? zh ? "查看课堂" : "View class"
              : zh ? "进入上课" : "Go to class"}
        </Button>
      )}
      {failure || model.error ? (
        <Notice tone="error" announce>
          {zh
            ? "准备情况未能保存或读取，请重试。"
            : "Could not save or load preparation. Please retry."}
          <Button variant="quiet" onClick={() => void model.refresh()}>
            {zh ? "重试" : "Retry"}
          </Button>
        </Notice>
      ) : null}
    </section>
  );
}

export function PreparationActivities({
  model,
  session,
  onTemplates,
  onCheckIn,
  onRuntime,
  runtimeSnapshot,
}: {
  model: PreparationModel;
  runtimeSnapshot?: TeachingConsoleSnapshot | undefined;
  session: ClassSessionView;
  onTemplates: () => void;
  onCheckIn: () => void;
  onRuntime: (
    kind: PreparationItem["activity_kind"],
    activityId?: string,
  ) => void;
}) {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  const editable =
    session.state === "draft" || session.state === "check_in_open";
  const [failure, setFailure] = useState("");
  const [editing, setEditing] = useState<string>();
  const [questionEdits, setQuestionEdits] =
    useState<SurveyDefinitionRequest["questions"]>();
  async function change(input: Change) {
    setFailure("");
    try {
      await model.change(input);
      setEditing(undefined);
    } catch (error) {
      setFailure(
        error instanceof ApiClientError && error.status === 409
          ? zh
            ? "内容已变化，请核对后重试。"
            : "Preparation changed. Review and retry."
          : zh
            ? "未能保存准备内容，请重试。"
            : "Could not save preparation. Please retry.",
      );
    }
  }
  const labels = {
    exit_pulse: "Exit Pulse",
    live_poll: zh ? "问卷 / 即时投票" : "Questionnaire / live poll",
  };
  return (
    <div className={styles.activities}>
      <p>
        {zh
          ? "确认本课堂要使用的活动。准备不会启动收集，也不会改变学生大屏。"
          : "Prepare the activities for this class. Preparation does not start collection or change the display."}
      </p>
      {failure ? (
        <Notice tone="error" announce>
          {failure}
        </Notice>
      ) : null}
      <article className={styles.activity}>
        <div>
          <span className={styles.kind}>{zh ? "签到" : "Check-in"}</span>
          <h3>{zh ? "课堂签到" : "Class check-in"}</h3>
          <p>
            {zh
              ? "使用本课堂的签到入口和学生名单。"
              : "Uses this classroom's entry and roster."}
          </p>
        </div>
        <Button variant="secondary" onClick={onCheckIn}>
          {zh ? "查看签到入口" : "Check-in setup"}
        </Button>
      </article>
      {Object.entries(labels).map(([rawKind, label]) => {
        const activityKind = rawKind as PreparationItem["activity_kind"];
        const items =
          model.snapshot?.items.filter(
            (item) => item.activity_kind === activityKind,
          ) ?? [];
        const runtimeItems =
          runtimeSnapshot?.public.class_session_id === session.class_session_id
            ? (runtimeSnapshot.activities ?? []).filter(
                (activity) =>
                  activity.activity_kind === activityKind &&
                  !items.some(
                    (item) => item.runtime_id === activity.activity_id,
                  ),
              )
            : [];
        return (
          <ActivityCategory
            key={activityKind}
            className={styles.activityGroup}
            title={activityKind === "live_poll" ? "Survey" : label}
            count={items.length + runtimeItems.length}
            revealKey={
              items.find((item) => item.preparation_item_id === editing)
                ?.preparation_item_id ??
              runtimeItems.find((item) =>
                [
                  "open",
                  "active",
                  "profile_open",
                  "profile_paused",
                  "active_paused",
                ].includes(item.state),
              )?.activity_id
            }
          >
            <header>
              {editable &&
              (activityKind === "live_poll" ||
                activityKind === "exit_pulse" ||
                items.length === 0) ? (
                <Button
                  variant="secondary"
                  disabled={model.busy || !model.snapshot}
                  onClick={() =>
                    activityKind === "networking" ||
                    activityKind === "learning_signal"
                      ? void change({
                          action: "add_activity",
                          activity_kind: activityKind,
                        })
                      : onTemplates()
                  }
                >
                  {activityKind === "networking" ||
                  activityKind === "learning_signal"
                    ? zh
                      ? "加入课堂"
                      : "Add to class"
                    : zh
                      ? "选择模板"
                      : "Choose template"}
                </Button>
              ) : null}
            </header>
            {items.length === 0 && runtimeItems.length === 0 ? (
              <p>
                {activityKind === "exit_pulse" && editable
                  ? zh
                    ? "尚未配置可用的默认问卷，或默认问卷不适用于本教学班。请在问卷库选择模板。"
                    : "No available default questionnaire matches this class. Choose a template in the questionnaire library."
                  : zh
                    ? "尚未加入本课堂"
                    : "Not yet prepared for this class"}
                {!editable ? (
                  <Button
                    variant="quiet"
                    onClick={() => onRuntime(activityKind)}
                  >
                    {zh ? "打开活动" : "Open activity"}
                  </Button>
                ) : null}
              </p>
            ) : (
              items.map((item) => (
                <article
                  className={styles.activity}
                  key={item.preparation_item_id}
                >
                  <div>
                    <h4>{item.title}</h4>
                    <p>
                      {item.configuration.participation_mode === "identified"
                        ? zh
                          ? "实名"
                          : "Identified"
                        : zh
                          ? "课堂化名"
                          : "Class pseudonym"}{" "}
                      · {item.configuration.duration_seconds}s
                    </p>
                    <StatusBadge>
                      {item.instantiated_at
                        ? zh
                          ? "已创建课堂活动"
                          : "Class activity created"
                        : zh
                          ? "已准备"
                          : "Prepared"}
                    </StatusBadge>
                  </div>
                  {editable ? (
                    <div className={styles.actions}>
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setQuestionEdits(undefined);
                          setEditing(item.preparation_item_id);
                        }}
                      >
                        {zh ? "编辑" : "Edit"}
                      </Button>
                      <Button
                        variant="quiet"
                        disabled={model.busy}
                        onClick={() =>
                          void change({
                            action: "remove_item",
                            preparation_item_id: item.preparation_item_id,
                          })
                        }
                      >
                        {zh ? "移除" : "Remove"}
                      </Button>
                    </div>
                  ) : (
                    <Button
                      variant="secondary"
                      onClick={() => onRuntime(activityKind, item.runtime_id)}
                    >
                      {zh ? "打开活动" : "Open activity"}
                    </Button>
                  )}
                  {editing === item.preparation_item_id ? (
                    <form
                      className={styles.editor}
                      onSubmit={(event) => {
                        event.preventDefault();
                        const form = new FormData(event.currentTarget);
                        void change({
                          action: "update_item",
                          preparation_item_id: item.preparation_item_id,
                          title: String(form.get("title")),
                          ...(questionEdits
                            ? { questions: questionEdits }
                            : {}),
                          teacher_instructions: String(
                            form.get("instructions"),
                          ),
                          configuration: {
                            participation_mode:
                              item.activity_kind === "networking"
                                ? "identified"
                                : (form.get("mode") as
                                    | "identified"
                                    | "pseudonymous"
                                    | "anonymous"),
                            duration_seconds: Number(form.get("duration")),
                            ...(item.activity_kind === "live_poll" ||
                            item.activity_kind === "exit_pulse"
                              ? {
                                  result_visibility: form.get("visibility") as
                                    | "operator"
                                    | "display"
                                    | "reviewed_display",
                                }
                              : {}),
                          },
                        });
                      }}
                    >
                      {item.definition_snapshot ? (
                        <>
                          <p>
                            {zh
                              ? "正在编辑本课堂的独立副本。问卷库和其他课堂不受影响。"
                              : "Editing this classroom copy. The library and other classrooms keep their content."}
                          </p>
                          <SurveyQuestionFields
                            key={item.preparation_item_id}
                            initialQuestions={
                              item.definition_snapshot.questions
                            }
                            onChange={setQuestionEdits}
                            disabled={model.busy}
                          />
                        </>
                      ) : null}
                      <label>
                        {zh ? "活动名称" : "Title"}
                        <input
                          name="title"
                          required
                          maxLength={160}
                          defaultValue={item.title}
                        />
                      </label>
                      <label>
                        {zh ? "参与方式" : "Participation"}
                        <select
                          name="mode"
                          defaultValue={item.configuration.participation_mode}
                          disabled={item.activity_kind === "networking"}
                        >
                          <option value="identified">
                            {zh ? "实名" : "Identified"}
                          </option>
                          <option value="pseudonymous">
                            {zh ? "课堂化名" : "Class pseudonym"}
                          </option>
                        </select>
                      </label>
                      <label>
                        {zh ? "时长（秒）" : "Duration (seconds)"}
                        <input
                          name="duration"
                          type="number"
                          min={60}
                          max={10800}
                          step={60}
                          readOnly={item.activity_kind === "networking"}
                          required
                          defaultValue={item.configuration.duration_seconds}
                        />
                      </label>
                      {item.activity_kind === "live_poll" ||
                      item.activity_kind === "exit_pulse" ? (
                        <label>
                          {zh ? "结果可见性" : "Result visibility"}
                          <select
                            name="visibility"
                            defaultValue={
                              item.configuration.result_visibility ??
                              (item.activity_kind === "exit_pulse"
                                ? "reviewed_display"
                                : "display")
                            }
                          >
                            <option value="operator">
                              {zh ? "仅教师" : "Teacher only"}
                            </option>
                            <option value="display">
                              {zh ? "大屏汇总" : "Display aggregate"}
                            </option>
                            {item.activity_kind === "exit_pulse" ? (
                              <option value="reviewed_display">
                                {zh ? "审核后公布" : "After review"}
                              </option>
                            ) : null}
                            <option value="anonymous">
                              {zh ? "完全匿名" : "Anonymous"}
                            </option>
                          </select>
                        </label>
                      ) : null}
                      <label>
                        {zh ? "教师说明" : "Teacher instructions"}
                        <textarea
                          name="instructions"
                          maxLength={8000}
                          defaultValue={item.teacher_instructions}
                        />
                      </label>
                      <div className={styles.actions}>
                        <Button type="submit" disabled={model.busy}>
                          {zh ? "保存" : "Save"}
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() => setEditing(undefined)}
                        >
                          {zh ? "取消" : "Cancel"}
                        </Button>
                      </div>
                    </form>
                  ) : null}
                </article>
              ))
            )}
            {runtimeItems.map((activity) => (
              <article className={styles.activity} key={activity.activity_id}>
                <div>
                  <h4>{activity.title}</h4>
                  <p>{zh ? "已创建课堂活动" : "Class activity created"}</p>
                </div>
                <Button
                  variant="secondary"
                  onClick={() => onRuntime(activityKind, activity.activity_id)}
                >
                  {zh ? "打开活动" : "Open activity"}
                </Button>
              </article>
            ))}
          </ActivityCategory>
        );
      })}
    </div>
  );
}

export function TemplateClassTarget({
  sessions,
  selectedId,
  onSelect,
  kind,
  onKind,
}: {
  sessions: readonly ClassSessionView[];
  selectedId?: string | undefined;
  onSelect: (id: string) => void;
  kind: "exit_pulse" | "live_poll";
  onKind: (kind: "exit_pulse" | "live_poll") => void;
}) {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  const [group, setGroup] = useState("all");
  const [week, setWeek] = useState("all");
  const groups = [
    ...new Map(
      sessions.map((s) => [s.teaching_group_id, s.teaching_group_name]),
    ).entries(),
  ];
  const weeks = [
    ...new Set(
      sessions
        .filter((s) => group === "all" || s.teaching_group_id === group)
        .map((s) => s.week)
        .filter((w): w is number => w != null),
    ),
  ].sort((a, b) => a - b);
  const filtered = sessions.filter(
    (s) =>
      (group === "all" || s.teaching_group_id === group) &&
      (week === "all" || String(s.week) === week),
  );
  return (
    <fieldset className={styles.target}>
      <legend>{zh ? "应用到课堂" : "Apply to classroom"}</legend>
      <label>
        Session
        <select
          value={group}
          onChange={(e) => {
            setGroup(e.target.value);
            setWeek("all");
          }}
        >
          <option value="all">{zh ? "全部教学班" : "All sessions"}</option>
          {groups.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {zh ? "周次" : "Week"}
        <select value={week} onChange={(e) => setWeek(e.target.value)}>
          <option value="all">{zh ? "全部周次" : "All weeks"}</option>
          {weeks.map((w) => (
            <option key={w} value={w}>
              Week {w}
            </option>
          ))}
        </select>
      </label>
      <label>
        {zh ? "目标课堂" : "Target classroom"}
        <select
          value={
            filtered.some((s) => s.class_session_id === selectedId)
              ? selectedId
              : ""
          }
          onChange={(e) => onSelect(e.target.value)}
        >
          <option value="" disabled>
            {zh ? "选择已创建课堂" : "Select a created classroom"}
          </option>
          {filtered.map((s) => (
            <option
              key={s.class_session_id}
              value={s.class_session_id}
              disabled={s.state === "completed"}
            >
              {s.title} · Week {s.week ?? "—"}
            </option>
          ))}
        </select>
      </label>
      <label>
        {zh ? "活动类型" : "Activity type"}
        <select
          value={kind}
          onChange={(e) => onKind(e.target.value as typeof kind)}
        >
          <option value="live_poll">
            {zh ? "问卷 / 即时投票" : "Questionnaire / live poll"}
          </option>
          <option value="exit_pulse">Exit Pulse</option>
        </select>
      </label>
    </fieldset>
  );
}
