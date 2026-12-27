"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  getProjectTeams,
  changeProjectTeam,
  listStudentCourses,
  ApiClientError,
  type ProjectTeamsView,
  type ProjectTeamCommand,
} from "@classroom-tool/api-client";
import { Button, Notice } from "../ui";
import { useI18n } from "../i18n";
import { useSessionWriteLease } from "../auth/use-write-lease";
import { assertSessionWriteLease } from "../auth/write-lease";
import {
  readStoredIdempotentCommands,
  runStoredIdempotentCommand,
} from "../auth/session-client";
import { subscribeSessionBoundary } from "../auth/session-boundary";
import { readOwnedQuiz, quizClientOptions } from "../../../lib/quiz/client";
import styles from "./project-groups.module.css";

type Team = ProjectTeamsView["groups"][number];
export const ProjectGroupsPresentationContext = createContext(true);
export type StudentGroupSummary =
  | { kind: "loading" | "unavailable" | "no-course" }
  | { kind: "ready"; courseName: string; groupName: string | null };

export function StudentProjectGroups({
  accountId,
  onSummaryChange,
}: {
  accountId: string;
  onSummaryChange?: (summary: StudentGroupSummary) => void;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  const [courses, setCourses] = useState<
      { course_id: string; display_name: string }[]
    >([]),
    [selected, setSelected] = useState(""),
    [loaded, setLoaded] = useState(false),
    [error, setError] = useState(false),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    setCourses([]);
    setSelected("");
    setLoaded(false);
    setError(false);
    const off = subscribeSessionBoundary(() => {
      c.abort();
      setCourses([]);
      setSelected("");
      setLoaded(false);
    });
    void readOwnedQuiz(accountId, c.signal, listStudentCourses)
      .then((r) => {
        if (!c.signal.aborted) {
          setCourses(r.courses);
          setSelected(r.courses[0]?.course_id ?? "");
          setLoaded(true);
        }
      })
      .catch(() => {
        if (!c.signal.aborted) setError(true);
      });
    return () => {
      c.abort();
      off();
    };
  }, [accountId, retry]);
  const selectedCourseName =
    courses.find((course) => course.course_id === selected)?.display_name ?? "";
  const updateSummary = useCallback(
    (group: Team | null | undefined, unavailable: boolean) => {
      onSummaryChange?.(
        group === undefined
          ? { kind: unavailable ? "unavailable" : "loading" }
          : {
              kind: "ready",
              courseName: selectedCourseName,
              groupName: group?.name ?? null,
            },
      );
    },
    [onSummaryChange, selectedCourseName],
  );
  useEffect(() => {
    if (!selected)
      onSummaryChange?.({
        kind: error ? "unavailable" : loaded ? "no-course" : "loading",
      });
  }, [selected, error, loaded, onSummaryChange]);
  return (
    <section className={styles.panel}>
      <h2>{zh ? "我的项目小组" : "My project group"}</h2>
      {error ? (
        <Notice tone="error">
          {zh ? "课程读取失败。" : "Could not load courses."}
          <Button onClick={() => setRetry((x) => x + 1)}>
            {zh ? "重试" : "Retry"}
          </Button>
        </Notice>
      ) : (
        <>
          <label>
            {zh ? "所属课程" : "Course"}
            <select
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            >
              {courses.map((c) => (
                <option key={c.course_id} value={c.course_id}>
                  {c.display_name}
                </option>
              ))}
            </select>
          </label>
          {selected ? (
            <ProjectGroups
              key={`${accountId}:${selected}`}
              accountId={accountId}
              courseId={selected}
              onStudentSummaryChange={updateSummary}
            />
          ) : (
            <p role={loaded ? undefined : "status"}>
              {loaded
                ? zh
                  ? "暂无可用课程。"
                  : "No available courses."
                : zh
                  ? "正在读取课程…"
                  : "Loading courses…"}
            </p>
          )}
        </>
      )}
    </section>
  );
}
export function ProjectGroups({
  accountId,
  courseId,
  teacher = false,
  onStudentSummaryChange,
}: {
  accountId: string;
  courseId: string;
  teacher?: boolean;
  onStudentSummaryChange?: (
    group: Team | null | undefined,
    unavailable: boolean,
  ) => void;
}) {
  const { locale, formatDateTime } = useI18n(),
    zh = locale === "zh-CN",
    lease = useSessionWriteLease();
  const presentationVisible = useContext(ProjectGroupsPresentationContext);
  const [data, setData] = useState<ProjectTeamsView>(),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [pending, setPending] = useState<ProjectTeamCommand>(),
    [editing, setEditing] = useState<Team | null | undefined>(),
    [name, setName] = useState(""),
    [title, setTitle] = useState(""),
    [description, setDescription] = useState(""),
    [invitee, setInvitee] = useState(""),
    [accountSearch, setAccountSearch] = useState(""),
    [selected, setSelected] = useState(""),
    [capacity, setCapacity] = useState(""),
    [moveMember, setMoveMember] = useState(""),
    [destination, setDestination] = useState(""),
    [teacherView, setTeacherView] = useState<"overview" | "ungrouped">(
      "overview",
    ),
    [groupSearch, setGroupSearch] = useState(""),
    [ungroupedSearch, setUngroupedSearch] = useState(""),
    [showMove, setShowMove] = useState(false),
    [reloading, setReloading] = useState(false),
    [overCapacityGroups, setOverCapacityGroups] = useState<
      readonly { group_id: string; name: string; member_count: number }[]
    >([]);
  const owner = useRef<AbortController | null>(null),
    locked = useRef(false),
    dialog = useRef<HTMLDialogElement>(null),
    pageHeading = useRef<HTMLHeadingElement>(null),
    ungroupedOpener = useRef<HTMLButtonElement>(null),
    memberSelect = useRef<HTMLSelectElement>(null),
    managementHeading = useRef<HTMLHeadingElement>(null),
    previousView = useRef(teacherView);
  const prefix = `project-teams:${teacher ? "teacher" : "student"}:${accountId}:${courseId}`;
  const refresh = useCallback(async () => {
    const signal = owner.current?.signal;
    if (!signal) return;
    const r = await readOwnedQuiz(accountId, signal, (o) =>
      getProjectTeams(courseId, teacher, o),
    );
    if (!signal.aborted) setData(r);
  }, [accountId, courseId, teacher]);
  useEffect(() => {
    const c = new AbortController();
    owner.current = c;
    const off = subscribeSessionBoundary(() => {
      c.abort();
      setData(undefined);
      setEditing(undefined);
      setPending(undefined);
    });
    const saved = readStoredIdempotentCommands(prefix).find(
      (r) => r.ownerAccount === accountId,
    );
    if (saved) setPending(saved.payload as ProjectTeamCommand);
    void refresh().catch(() => {
      if (!c.signal.aborted)
        setError(
          zh ? "小组读取失败，请刷新。" : "Could not load groups. Reload.",
        );
    });
    return () => {
      c.abort();
      off();
    };
  }, [refresh, prefix, accountId, zh]);
  useEffect(() => {
    if (editing !== undefined) dialog.current?.showModal();
    else dialog.current?.close();
  }, [editing]);
  useEffect(() => {
    if (!presentationVisible) {
      setTeacherView("overview");
      setSelected("");
      setShowMove(false);
    }
  }, [presentationVisible]);
  useEffect(() => {
    if (teacherView !== previousView.current && presentationVisible) {
      if (teacherView === "ungrouped") pageHeading.current?.focus();
      else ungroupedOpener.current?.focus();
    }
    previousView.current = teacherView;
  }, [teacherView, presentationVisible]);
  useEffect(() => {
    if (showMove) memberSelect.current?.focus();
  }, [showMove, moveMember]);
  useEffect(() => {
    if (teacher && selected) managementHeading.current?.focus();
  }, [teacher, selected]);
  async function perform(command: ProjectTeamCommand) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    setOverCapacityGroups([]);
    try {
      assertSessionWriteLease(lease, accountId);
      await runStoredIdempotentCommand(
        lease,
        prefix,
        command,
        (csrf, key) =>
          changeProjectTeam(courseId, teacher, command, csrf, key, {
            ...quizClientOptions,
            signal: owner.current!.signal,
          }),
        refresh,
      );
      if (owner.current?.signal.aborted) return;
      setPending(undefined);
      setEditing(undefined);
      setInvitee("");
      setAccountSearch("");
      setMoveMember("");
      await refresh();
      setMessage(zh ? "操作已保存。" : "Saved.");
    } catch (e) {
      if (!owner.current?.signal.aborted) {
        if (
          e instanceof ApiClientError &&
          e.code === "project_group_capacity_below_members"
        )
          setOverCapacityGroups(e.overCapacityGroups ?? []);
        setPending(
          readStoredIdempotentCommands(prefix).some(
            (r) => r.ownerAccount === accountId,
          )
            ? command
            : undefined,
        );
        setError(
          e instanceof ApiClientError && e.code === "project_group_full"
            ? zh
              ? "小组已满员。请刷新查看名额，或请教师先调整人数上限或成员。"
              : "This group is full. Reload to check available seats, or ask the teacher to adjust the shared limit or members."
            : e instanceof ApiClientError &&
                e.code === "project_group_capacity_below_members"
              ? zh
                ? "统一上限未保存，不能小于小组的已确认成员数。停用成员仍占名额，请先调整成员。"
                : "The shared limit was not saved because it is below a group's confirmed member count. Inactive members occupy seats; adjust membership first."
              : e instanceof ApiClientError && e.status === 409
                ? command.action === "set_course_capacity"
                  ? zh
                    ? "课程人数上限已改变，请刷新后核对，再保存。"
                    : "The shared course limit changed. Reload, check it, and save again."
                  : zh
                    ? "小组或成员状态已改变，或组名／邀请重复。请刷新后核对。"
                    : "Group state changed, or the name/invitation already exists. Reload."
                : zh
                  ? "操作未确认，请重试原请求。"
                  : "Operation unconfirmed. Retry the same request.",
        );
      }
    } finally {
      locked.current = false;
      if (!owner.current?.signal.aborted) setBusy(false);
    }
  }
  function edit(g: Team | null) {
    setEditing(g);
    setName(g?.name ?? "");
    setTitle(g?.project_title ?? "");
    setDescription(g?.description ?? "");
  }
  const active = teacher
    ? data?.groups.find((g) => g.group_id === selected)
    : data?.groups[0];
  const policy = data?.capacity_policy;
  useEffect(() => {
    setCapacity(
      policy?.mode === "unified" ? (policy.max_members?.toString() ?? "") : "",
    );
  }, [policy?.mode, policy?.max_members, policy?.revision]);
  useEffect(() => {
    if (!teacher)
      onStudentSummaryChange?.(data ? (active ?? null) : undefined, !!error);
  }, [teacher, data, active, error, onStudentSummaryChange]);
  const disabled = busy || !!pending || reloading;
  const activeFull =
    active?.max_members != null && active.members.length >= active.max_members;
  const groupQuery = groupSearch.trim().toLocaleLowerCase(),
    studentQuery = ungroupedSearch.trim().toLocaleLowerCase();
  const matchingGroups = data?.groups.filter(
    (g) =>
      !groupQuery ||
      g.name.toLocaleLowerCase().includes(groupQuery) ||
      g.members.some((m) =>
        m.display_name.toLocaleLowerCase().includes(groupQuery),
      ),
  );
  const matchingStudents = data?.candidates.filter(
    (m) =>
      !studentQuery ||
      m.display_name.toLocaleLowerCase().includes(studentQuery) ||
      m.login_id.toLocaleLowerCase().includes(studentQuery),
  );
  async function reload() {
    setReloading(true);
    try {
      await refresh();
      setError("");
      setOverCapacityGroups([]);
    } catch {
      if (!owner.current?.signal.aborted)
        setError(zh ? "读取失败，请重试。" : "Could not reload. Try again.");
    } finally {
      if (!owner.current?.signal.aborted) setReloading(false);
    }
  }
  const invitationList = data ? (
    <>
      {!data.invitations.length ? (
        <p>{zh ? "暂无邀请" : "No pending invitations"}</p>
      ) : (
        <ul>
          {data.invitations.map((i) => (
            <li className={styles.row} key={i.invitation_id}>
              <span>
                {i.group_name} → {i.invitee_name}
              </span>
              {!teacher && i.roster_member_id === data.self_roster_member_id ? (
                <>
                  <Button
                    disabled={disabled}
                    onClick={() =>
                      void perform({
                        action: "respond",
                        invitation_id: i.invitation_id,
                        accept: true,
                      })
                    }
                  >
                    {zh ? "接受" : "Accept"}
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={disabled}
                    onClick={() =>
                      void perform({
                        action: "respond",
                        invitation_id: i.invitation_id,
                        accept: false,
                      })
                    }
                  >
                    {zh ? "拒绝" : "Decline"}
                  </Button>
                </>
              ) : (
                <Button
                  variant="secondary"
                  disabled={disabled}
                  onClick={() =>
                    void perform({
                      action: "cancel_invitation",
                      invitation_id: i.invitation_id,
                    })
                  }
                >
                  {zh ? "撤销邀请" : "Cancel invitation"}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  ) : null;
  return (
    <section
      className={styles.panel}
      aria-label={zh ? "项目小组管理" : "Project groups"}
    >
      <header className={styles.toolbar}>
        {teacher ? (
          data ? (
            <div
              className={styles.totals}
              aria-label={zh ? "当前课程组队概况" : "Course group summary"}
            >
              <span>
                <strong>{data.groups.length}</strong> {zh ? "个小组" : "groups"}
              </span>
              <span>
                <strong>
                  {data.groups.reduce(
                    (n, g) => n + g.members.filter((m) => m.active).length,
                    0,
                  )}
                </strong>{" "}
                {zh ? "人已加入小组" : "group members"}
              </span>
              <span className={styles.attention}>
                <strong>{data.candidates.length}</strong>{" "}
                {zh ? "人未组队" : "ungrouped"}
              </span>
            </div>
          ) : null
        ) : (
          <h2>{zh ? "小组资料" : "Group details"}</h2>
        )}
        <div className={styles.row}>
          {teacher && data ? (
            <Button
              variant="secondary"
              disabled={disabled}
              aria-expanded={showMove}
              aria-controls={`${prefix}:move`}
              onClick={() => setShowMove((value) => !value)}
            >
              {zh ? "调整成员" : "Adjust membership"}
            </Button>
          ) : null}
          <Button
            variant="secondary"
            disabled={busy || reloading}
            pending={reloading}
            pendingLabel={zh ? "正在刷新…" : "Reloading…"}
            onClick={() => void reload()}
          >
            {zh ? "刷新" : "Refresh"}
          </Button>
        </div>
      </header>
      {!teacher || teacherView === "overview" ? (
        <p className={styles.rule}>
          {zh
            ? "每人归属一个小组；至少 3 名有效已确认成员正式成组，不设组长。"
            : "One group per course; at least 3 active confirmed members to form a team. No leader role."}
        </p>
      ) : null}
      {error ? (
        <div id={`${prefix}:error`} role="alert">
          <Notice tone="error">{error}</Notice>
          {overCapacityGroups.length ? (
            <ul>
              {overCapacityGroups.map((g) => (
                <li key={g.group_id}>
                  {g.name} · {g.member_count}{" "}
                  {zh ? "人已确认" : "confirmed members"}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {message ? <p role="status">{message}</p> : null}
      {pending ? (
        <Button
          disabled={busy || reloading}
          onClick={() => void perform(pending)}
        >
          {zh ? "重试未确认操作" : "Retry unconfirmed operation"}
        </Button>
      ) : null}
      {!data ? (
        <p role="status">
          {error
            ? zh
              ? "暂无可显示的小组，请刷新重试。"
              : "No group data available. Reload to try again."
            : zh
              ? "正在读取…"
              : "Loading…"}
        </p>
      ) : (
        <>
          {teacher ? (
            teacherView === "overview" ? (
              <>
                <section
                  className={styles.capacity}
                  aria-labelledby={`${prefix}:capacity-heading`}
                >
                  <div className={styles.sectionHeading}>
                    <h3 id={`${prefix}:capacity-heading`}>
                      {zh ? "统一人数上限" : "Shared member limit"}
                    </h3>
                    <span className={styles.meta}>
                      {policy?.mode === "unified"
                        ? policy.max_members == null
                          ? zh
                            ? "当前不设上限"
                            : "Currently unlimited"
                          : zh
                            ? `当前每组最多 ${policy.max_members} 人`
                            : `Currently ${policy.max_members} members per group`
                        : policy?.mode === "legacy"
                          ? zh
                            ? "尚未统一"
                            : "Not unified yet"
                          : zh
                            ? "统一设置暂不可用"
                            : "Shared setting unavailable"}
                    </span>
                  </div>
                  <form
                    className={styles.capacityForm}
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (!policy) return;
                      void perform({
                        action: "set_course_capacity",
                        expected_revision: policy.revision,
                        max_members: capacity.trim() ? Number(capacity) : null,
                      });
                    }}
                  >
                    <label>
                      {zh ? "每组最多几人" : "Maximum members per group"}
                      <input
                        type="number"
                        min={3}
                        max={2_147_483_647}
                        step={1}
                        value={capacity}
                        placeholder={zh ? "不设上限" : "Unlimited"}
                        disabled={disabled || !policy}
                        onChange={(event) => setCapacity(event.target.value)}
                        aria-invalid={!!overCapacityGroups.length || undefined}
                        aria-describedby={`${prefix}:capacity-help${overCapacityGroups.length ? ` ${prefix}:error` : ""}`}
                      />
                    </label>
                    <Button type="submit" disabled={disabled || !policy}>
                      {zh ? "保存统一上限" : "Save shared limit"}
                    </Button>
                  </form>
                  <p id={`${prefix}:capacity-help`} className={styles.meta}>
                    {!policy
                      ? zh
                        ? "当前无法读取课程统一设置，请刷新后重试。"
                        : "Could not read the shared course setting. Reload and try again."
                      : policy.mode === "legacy"
                        ? zh
                          ? "各组原上限不同，暂按原设置执行。保存后，现有及以后新建的小组统一适用；留空表示不设上限。"
                          : "Existing group limits differ and remain in effect. Saving applies one limit to current and future groups; leave blank for no limit."
                        : zh
                          ? "现有及以后新建的小组都适用；留空表示不设上限。"
                          : "Applies to current and future groups; leave blank for no limit."}
                  </p>
                  <p className={styles.meta}>
                    {zh
                      ? "最低 3 人。停用成员仍占名额，待确认邀请不占名额。"
                      : "Minimum 3. Inactive members occupy seats; pending invitations do not."}
                  </p>
                </section>
                <Button
                  ref={ungroupedOpener}
                  className={styles.ungroupedButton}
                  variant="secondary"
                  onClick={() => {
                    setTeacherView("ungrouped");
                    setSelected("");
                    setShowMove(false);
                  }}
                >
                  {zh
                    ? `查看未组队学生（${data.candidates.length}）`
                    : `View ungrouped students (${data.candidates.length})`}
                </Button>
                <label className={styles.search}>
                  {zh ? "查找学生或小组" : "Find a student or group"}
                  <input
                    type="search"
                    value={groupSearch}
                    placeholder={
                      zh ? "输入姓名或小组名" : "Enter a student or group name"
                    }
                    onChange={(event) => setGroupSearch(event.target.value)}
                  />
                </label>
                <section aria-labelledby={`${prefix}:overview-heading`}>
                  <div className={styles.sectionHeading}>
                    <h3 id={`${prefix}:overview-heading`}>
                      {zh ? "小组总览" : "Group overview"}
                    </h3>
                    <span className={styles.meta}>
                      {zh
                        ? `${data.groups.filter((g) => g.state !== "formed").length} 个组建中`
                        : `${data.groups.filter((g) => g.state !== "formed").length} assembling`}
                    </span>
                  </div>
                  {groupQuery ? (
                    <p className={styles.meta} role="status">
                      {zh
                        ? `找到 ${matchingGroups?.length ?? 0} 个小组`
                        : `${matchingGroups?.length ?? 0} matching groups`}
                    </p>
                  ) : null}
                  <div className={styles.groupGrid}>
                    {matchingGroups?.length ? (
                      matchingGroups.map((g) => (
                        <article key={g.group_id} className={styles.groupCard}>
                          <div className={styles.sectionHeading}>
                            <div className={styles.groupTitle}>
                              <h4>{g.name}</h4>
                              <span
                                className={styles.badge}
                                data-formed={g.state === "formed"}
                              >
                                {g.state === "formed"
                                  ? zh
                                    ? "已成组"
                                    : "Formed"
                                  : zh
                                    ? "组建中"
                                    : "Assembling"}
                              </span>
                            </div>
                            <Button
                              variant="quiet"
                              disabled={disabled}
                              aria-label={
                                zh ? `管理 ${g.name} 小组` : `Manage ${g.name}`
                              }
                              aria-expanded={selected === g.group_id}
                              aria-controls={
                                selected === g.group_id
                                  ? `${prefix}:management`
                                  : undefined
                              }
                              onClick={() => {
                                setSelected((value) =>
                                  value === g.group_id ? "" : g.group_id,
                                );
                                setInvitee("");
                                setAccountSearch("");
                              }}
                            >
                              {zh ? "管理" : "Manage"}
                            </Button>
                          </div>
                          <p className={styles.meta}>
                            {g.project_title ||
                              (zh
                                ? "尚未填写项目名称"
                                : "No project title yet")}
                          </p>
                          <p className={styles.meta}>
                            {zh
                              ? `已确认 ${g.members.length} 人 · 有效 ${g.members.filter((m) => m.active).length} 人`
                              : `${g.members.length} confirmed · ${g.members.filter((m) => m.active).length} active`}
                            {" · "}
                            {g.max_members == null
                              ? zh
                                ? "无上限"
                                : "Unlimited"
                              : zh
                                ? `上限 ${g.max_members} 人${g.members.length >= g.max_members ? " · 已满" : ` · 剩余 ${g.max_members - g.members.length} 个名额`}`
                                : `Limit ${g.max_members} · ${Math.max(0, g.max_members - g.members.length)} seats remaining`}
                          </p>
                          <ul className={styles.members}>
                            {g.members.map((m) => (
                              <li
                                key={m.roster_member_id}
                                data-inactive={!m.active}
                              >
                                {groupQuery &&
                                m.display_name
                                  .toLocaleLowerCase()
                                  .includes(groupQuery) ? (
                                  <mark>{m.display_name}</mark>
                                ) : (
                                  m.display_name
                                )}
                                {!m.active
                                  ? zh
                                    ? "（已停用）"
                                    : " (inactive)"
                                  : ""}
                              </li>
                            ))}
                          </ul>
                          {!g.members.length ? (
                            <p className={styles.meta}>
                              {zh ? "暂无已确认成员" : "No confirmed members"}
                            </p>
                          ) : null}
                        </article>
                      ))
                    ) : (
                      <p className={styles.empty}>
                        {data.groups.length
                          ? zh
                            ? "没有匹配的小组或成员，请调整搜索。"
                            : "No matching groups or members. Change your search."
                          : zh
                            ? "本课程还没有小组，学生创建后会显示在这里。"
                            : "No groups in this course yet. Student-created groups will appear here."}
                      </p>
                    )}
                  </div>
                </section>
              </>
            ) : (
              <section
                id={`${prefix}:ungrouped`}
                aria-labelledby={`${prefix}:ungrouped-heading`}
              >
                <Button
                  variant="quiet"
                  onClick={() => {
                    setTeacherView("overview");
                    setShowMove(false);
                  }}
                >
                  {zh ? "返回小组总览" : "Back to group overview"}
                </Button>
                <div className={styles.ungroupedHeading}>
                  <h3
                    ref={pageHeading}
                    tabIndex={-1}
                    id={`${prefix}:ungrouped-heading`}
                  >
                    {zh
                      ? `尚未加入小组：${data.candidates.length} 人`
                      : `Ungrouped students: ${data.candidates.length}`}
                  </h3>
                  <p className={styles.meta}>
                    {zh
                      ? "待确认邀请仍属于未组队。"
                      : "Students with pending invitations are still ungrouped."}
                  </p>
                </div>
                <label className={styles.search}>
                  {zh ? "查找未组队学生" : "Find an ungrouped student"}
                  <input
                    type="search"
                    value={ungroupedSearch}
                    placeholder={
                      zh ? "输入姓名或账号" : "Enter a name or account"
                    }
                    onChange={(event) => setUngroupedSearch(event.target.value)}
                  />
                </label>
                <p className={styles.meta} role="status">
                  {zh
                    ? `显示 ${matchingStudents?.length ?? 0} 人`
                    : `${matchingStudents?.length ?? 0} students shown`}
                </p>
                <ul className={styles.students}>
                  {matchingStudents?.length ? (
                    matchingStudents.map((m) => {
                      const invitations = data.invitations.filter(
                        (i) => i.roster_member_id === m.roster_member_id,
                      );
                      return (
                        <li key={m.roster_member_id} className={styles.student}>
                          <div>
                            <strong>{m.display_name}</strong>
                            <span className={styles.account}>{m.login_id}</span>
                            <p
                              className={styles.meta}
                              data-pending={!!invitations.length}
                            >
                              {invitations.length
                                ? zh
                                  ? `待确认：${invitations.map((i) => i.group_name).join("、")}`
                                  : `Pending: ${invitations.map((i) => i.group_name).join(", ")}`
                                : zh
                                  ? "未收到邀请"
                                  : "No invitation received"}
                            </p>
                          </div>
                          <Button
                            variant="quiet"
                            disabled={disabled}
                            aria-label={
                              zh
                                ? `调整 ${m.display_name} 的小组`
                                : `Adjust ${m.display_name}'s group`
                            }
                            onClick={() => {
                              setMoveMember(m.roster_member_id);
                              setDestination("");
                              setShowMove(true);
                            }}
                          >
                            {zh ? "调整" : "Adjust"}
                          </Button>
                        </li>
                      );
                    })
                  ) : (
                    <li className={styles.empty}>
                      {studentQuery
                        ? zh
                          ? "没有匹配的未组队学生，请调整搜索。"
                          : "No matching students. Change your search."
                        : zh
                          ? "所有有效学生均已加入小组。"
                          : "All active students have joined a group."}
                    </li>
                  )}
                </ul>
              </section>
            )
          ) : null}
          {!active && (!teacher || teacherView === "overview") ? (
            <Button disabled={disabled} onClick={() => edit(null)}>
              {zh ? "创建小组" : "Create group"}
            </Button>
          ) : null}
          {active && (!teacher || teacherView === "overview") ? (
            <article
              id={teacher ? `${prefix}:management` : undefined}
              className={styles.card}
            >
              <header className={styles.row}>
                <h3
                  ref={teacher ? managementHeading : undefined}
                  tabIndex={teacher ? -1 : undefined}
                >
                  {teacher
                    ? zh
                      ? `管理 ${active.name}`
                      : `Manage ${active.name}`
                    : active.name}
                </h3>
                <span>
                  {active.state === "formed"
                    ? zh
                      ? "已成组"
                      : "Formed"
                    : zh
                      ? "组建中"
                      : "Assembling"}
                </span>
                {teacher ? (
                  <Button variant="quiet" onClick={() => setSelected("")}>
                    {zh ? "收起管理" : "Close management"}
                  </Button>
                ) : null}
              </header>
              <p>
                {active.project_title ||
                  (zh ? "尚未填写项目名称" : "No project title yet")}
              </p>
              <p className={styles.description}>{active.description}</p>
              <p aria-live="polite">
                {zh
                  ? `已确认 ${active.members.length} 人 · 有效 ${active.members.filter((m) => m.active).length} 人 · ${active.max_members == null ? "未设置上限" : `上限 ${active.max_members} 人，剩余 ${Math.max(0, active.max_members - active.members.length)} 个名额`}`
                  : `${active.members.length} confirmed · ${active.members.filter((m) => m.active).length} active · ${active.max_members == null ? "No limit set" : `Limit ${active.max_members}; ${Math.max(0, active.max_members - active.members.length)} seats remaining`}`}
              </p>
              <ul>
                {active.members.map((m) => (
                  <li key={m.roster_member_id}>
                    {m.display_name}
                    {!m.active ? (zh ? "（已停用）" : " (inactive)") : ""}
                    {m.roster_member_id === data.self_roster_member_id
                      ? zh
                        ? "（我）"
                        : " (me)"
                      : ""}
                  </li>
                ))}
              </ul>
              <div className={styles.row}>
                <Button disabled={disabled} onClick={() => edit(active)}>
                  {zh ? "编辑资料" : "Edit details"}
                </Button>
                {teacher ? (
                  <Button
                    variant="secondary"
                    disabled={disabled}
                    onClick={() => {
                      if (
                        window.confirm(
                          zh
                            ? "确认解散该小组？成员将恢复未组队。"
                            : "Dissolve this group? All members will become ungrouped.",
                        )
                      )
                        void perform({
                          action: "dissolve",
                          group_id: active.group_id,
                          expected_revision: active.revision,
                        });
                    }}
                  >
                    {zh ? "解散小组" : "Dissolve group"}
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    disabled={disabled}
                    onClick={() => {
                      const last = active.members.length === 1;
                      if (
                        window.confirm(
                          last
                            ? zh
                              ? "你是最后一名成员，退出将解散小组，确认继续？"
                              : "You are the last member. Leaving will dissolve the group. Continue?"
                            : zh
                              ? "确认退出小组？"
                              : "Leave this group?",
                        )
                      )
                        void perform({
                          action: "leave",
                          group_id: active.group_id,
                          expected_revision: active.revision,
                          confirm_dissolve: last,
                        });
                    }}
                  >
                    {zh ? "退出小组" : "Leave group"}
                  </Button>
                )}
              </div>
              <div className={styles.row}>
                <label>
                  {zh ? "搜索账号邀请同学" : "Search account to invite"}
                  <input
                    type="search"
                    value={accountSearch}
                    disabled={disabled}
                    placeholder={
                      zh
                        ? "输入同学的登录账号"
                        : "Enter a student's login account"
                    }
                    onChange={(e) => {
                      setAccountSearch(e.target.value);
                      setInvitee("");
                    }}
                  />
                </label>
              </div>
              {accountSearch.trim() ? (
                <div aria-live="polite">
                  {data.candidates.filter((m) =>
                    m.login_id
                      .toLowerCase()
                      .includes(accountSearch.trim().toLowerCase()),
                  ).length ? (
                    <ul>
                      {data.candidates
                        .filter((m) =>
                          m.login_id
                            .toLowerCase()
                            .includes(accountSearch.trim().toLowerCase()),
                        )
                        .map((m) => (
                          <li key={m.roster_member_id}>
                            <label>
                              <input
                                type="radio"
                                name={`${prefix}:invitee`}
                                checked={invitee === m.roster_member_id}
                                disabled={disabled}
                                onChange={() => setInvitee(m.roster_member_id)}
                              />
                              {m.login_id} · {m.display_name}
                            </label>
                          </li>
                        ))}
                    </ul>
                  ) : (
                    <p>
                      {zh
                        ? "没有匹配的可邀请同学，请核对账号；对方须在本课程且尚未组队。"
                        : "No eligible account found. Check the account; the student must belong to this course and have no group."}
                    </p>
                  )}
                </div>
              ) : null}
              <p>
                {zh
                  ? activeFull
                    ? "小组已满员，暂不能邀请。停用成员仍占名额，可请教师调整。"
                    : "待确认邀请不保留名额，对方接受时须仍有空位。"
                  : activeFull
                    ? "This group is full. Inactive members still occupy seats; ask the teacher to adjust membership or the limit."
                    : "Pending invitations do not reserve seats. A seat must still be available when the student accepts."}
              </p>
              <div className={styles.row}>
                <Button
                  disabled={disabled || !invitee || activeFull}
                  onClick={() =>
                    void perform({
                      action: "invite",
                      group_id: active.group_id,
                      expected_revision: active.revision,
                      roster_member_id: invitee,
                    })
                  }
                >
                  {zh ? "发送邀请" : "Send invitation"}
                </Button>
              </div>
            </article>
          ) : null}
          {teacher ? (
            teacherView === "overview" ? (
              <details className={styles.disclosure}>
                <summary>
                  {zh
                    ? `待确认邀请 · ${data.invitations.length}`
                    : `Pending invitations · ${data.invitations.length}`}
                </summary>
                {invitationList}
              </details>
            ) : null
          ) : (
            <>
              <h3>{zh ? "待确认邀请" : "Pending invitations"}</h3>
              {invitationList}
            </>
          )}
          {teacher ? (
            <>
              <section
                id={`${prefix}:move`}
                hidden={!showMove}
                className={styles.movePanel}
                aria-labelledby={`${prefix}:move-heading`}
              >
                <div className={styles.sectionHeading}>
                  <h3 id={`${prefix}:move-heading`}>
                    {zh ? "调整成员" : "Adjust membership"}
                  </h3>
                  <Button variant="quiet" onClick={() => setShowMove(false)}>
                    {zh ? "收起调整" : "Close adjustment"}
                  </Button>
                </div>
                <div className={styles.row}>
                  <label>
                    {zh ? "学生" : "Student"}
                    <select
                      ref={memberSelect}
                      value={moveMember}
                      onChange={(e) => setMoveMember(e.target.value)}
                      disabled={disabled}
                    >
                      <option value="">{zh ? "请选择" : "Select"}</option>
                      {data.groups.flatMap((g) =>
                        g.members.map((m) => (
                          <option
                            key={m.roster_member_id}
                            value={m.roster_member_id}
                          >
                            {m.display_name} · {g.name}
                          </option>
                        )),
                      )}
                      {data.candidates.map((m) => (
                        <option
                          key={m.roster_member_id}
                          value={m.roster_member_id}
                        >
                          {m.display_name} · {zh ? "未组队" : "Ungrouped"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {zh ? "调整到" : "Move to"}
                    <select
                      value={destination}
                      onChange={(e) => setDestination(e.target.value)}
                      disabled={disabled}
                    >
                      <option value="">{zh ? "未组队" : "Ungrouped"}</option>
                      {data.groups.map((g) => (
                        <option
                          key={g.group_id}
                          value={g.group_id}
                          disabled={
                            g.max_members != null &&
                            g.members.length >= g.max_members
                          }
                        >
                          {g.name}
                          {g.max_members != null
                            ? ` · ${g.members.length}/${g.max_members}`
                            : ""}
                          {g.max_members != null &&
                          g.members.length >= g.max_members
                            ? zh
                              ? "（已满）"
                              : " (full)"
                            : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Button
                    disabled={
                      disabled ||
                      !moveMember ||
                      (data.groups.find((g) =>
                        g.members.some(
                          (m) => m.roster_member_id === moveMember,
                        ),
                      )?.group_id ?? "") === destination
                    }
                    onClick={() => {
                      const from = data.groups.find((g) =>
                          g.members.some(
                            (m) => m.roster_member_id === moveMember,
                          ),
                        ),
                        to = data.groups.find(
                          (g) => g.group_id === destination,
                        );
                      if (
                        window.confirm(
                          zh
                            ? "调整将立即生效，并通知相关学生。确认继续？"
                            : "This takes effect immediately and notifies affected students. Continue?",
                        )
                      )
                        void perform({
                          action: "move",
                          roster_member_id: moveMember,
                          from_group_id: from?.group_id ?? null,
                          from_revision: from?.revision ?? null,
                          to_group_id: to?.group_id ?? null,
                          to_revision: to?.revision ?? null,
                        });
                    }}
                  >
                    {zh ? "确认调整" : "Apply change"}
                  </Button>
                </div>
              </section>
              <details
                className={styles.disclosure}
                hidden={teacherView !== "overview"}
              >
                <summary>{zh ? "最近操作记录" : "Recent changes"}</summary>
                {!data.audit.length ? (
                  <p className={styles.meta}>
                    {zh ? "暂无操作记录" : "No recent changes"}
                  </p>
                ) : null}
                <ul>
                  {data.audit.map((e) => (
                    <li key={e.event_id}>
                      {formatDateTime(e.created_at)} ·{" "}
                      {actionLabel(e.action, zh)} · {e.actor_name}
                      <p>{auditSummary(e.detail, zh)}</p>
                    </li>
                  ))}
                </ul>
              </details>
            </>
          ) : (
            <details open>
              <summary>{zh ? "小组通知" : "Group notifications"}</summary>
              <ul>
                {data.notices.map((n) => (
                  <li key={n.notice_id}>
                    {n.message} <small>{formatDateTime(n.created_at)}</small>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      <dialog
        ref={dialog}
        className={styles.dialog}
        onCancel={(e) => {
          if (busy || pending) e.preventDefault();
          else setEditing(undefined);
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (editing === undefined) return;
            void perform(
              editing
                ? {
                    action: "edit",
                    group_id: editing.group_id,
                    expected_revision: editing.revision,
                    name,
                    project_title: title,
                    description,
                  }
                : { action: "create", name, project_title: title, description },
            );
          }}
        >
          <h3>
            {editing
              ? zh
                ? "编辑小组"
                : "Edit group"
              : zh
                ? "创建小组"
                : "Create group"}
          </h3>
          <fieldset disabled={disabled}>
            <label>
              {zh ? "小组名称" : "Group name"}
              <input
                required
                maxLength={128}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              {zh ? "项目名称（选填）" : "Project title (optional)"}
              <input
                maxLength={256}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label>
              {zh ? "项目简介（选填）" : "Description (optional)"}
              <textarea
                maxLength={4000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
          </fieldset>
          {error ? <p role="alert">{error}</p> : null}
          <div className={styles.row}>
            <Button type="submit" disabled={disabled || !name.trim()}>
              {zh ? "保存" : "Save"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={busy || !!pending}
              onClick={() => setEditing(undefined)}
            >
              {zh ? "取消" : "Cancel"}
            </Button>
            {pending ? (
              <Button
                type="button"
                disabled={busy}
                onClick={() => void perform(pending)}
              >
                {zh ? "重试未确认操作" : "Retry unconfirmed operation"}
              </Button>
            ) : null}
          </div>
        </form>
      </dialog>
    </section>
  );
}
function actionLabel(action: string, zh: boolean) {
  const labels: Record<string, string> = {
    create: "创建小组",
    edit: "编辑资料",
    invite: "发送邀请",
    respond: "回复邀请",
    cancel_invitation: "撤销邀请",
    leave: "退出小组",
    move: "教师调整",
    dissolve: "解散小组",
    set_capacity: "设置人数上限",
    set_course_capacity: "设置统一人数上限",
  };
  return zh ? (labels[action] ?? action) : action.replaceAll("_", " ");
}

function auditSummary(d: Record<string, unknown>, zh: boolean) {
  if (d.after && typeof d.after === "object" && "max_members" in d.after) {
    const limitLabel = (limit: unknown) =>
      typeof limit === "number"
        ? zh
          ? `${limit} 人`
          : `${limit} members`
        : limit === null
          ? zh
            ? "不限"
            : "Unlimited"
          : zh
            ? "尚未统一"
            : "Not unified";
    const before =
      d.before && typeof d.before === "object" && "max_members" in d.before
        ? d.before.max_members
        : undefined;
    return `${limitLabel(before)} → ${limitLabel(d.after.max_members)}`;
  }
  const names = [d.name, d.from_name, d.to_name];
  if (d.before && typeof d.before === "object" && "name" in d.before)
    names.push(d.before.name);
  if (d.after && typeof d.after === "object" && "name" in d.after)
    names.push(d.after.name);
  return names.filter((v) => typeof v === "string").join(" → ");
}
