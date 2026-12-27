"use client";

import {
  ApiClientError,
  createDirectoryStudent,
  enrollDirectoryStudent,
  getStudentDirectoryContext,
  getStudentDirectoryStudent,
  listStudentDirectory,
  setManagedMemberState,
  type StudentDirectoryContext,
  type StudentDirectoryCreateRequest,
  type StudentDirectoryList,
  type StudentDirectoryStudent,
  type StudentCourseEnrollmentRequest,
} from "@classroom-tool/api-client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { readSessionCsrfToken } from "../_components/auth/session-client";
import { useI18n } from "../_components/i18n";
import { Button, Notice, StatusBadge } from "../_components/ui";
import { MemberManagementPanel } from "./member-management-panel";
import { clientOptions } from "./operator-client";
import styles from "./student-management.module.css";

type Scope = "course" | "directory";
type View = "list" | "new" | "join" | "detail";
type Enrollment = StudentDirectoryCreateRequest["enrollments"][number];
type Pending = { readonly key: string } & (
  | { readonly kind: "create"; readonly body: StudentDirectoryCreateRequest }
  | { readonly kind: "join"; readonly body: StudentCourseEnrollmentRequest }
  | {
      readonly kind: "restore";
      readonly rosterId: string;
      readonly version: number;
    }
);

/** One owner survives modal close, scope changes and read failures. No PII is persisted in browser storage. */
export function StudentManagementPanel({
  courseId,
  presentation,
  scope,
  onScopeChange,
}: {
  readonly courseId: string;
  readonly presentation: "management" | "export";
  readonly scope: Scope;
  readonly onScopeChange: (scope: Scope) => void;
}) {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  const text = (cn: string, en: string) => (zh ? cn : en);
  const lease = useSessionWriteLease();
  const [context, setContext] = useState<StudentDirectoryContext>();
  const [view, setView] = useState<View>("list");
  const [directory, setDirectory] = useState<StudentDirectoryList>();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ value: string; error: boolean }>();
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [state, setState] = useState<"all" | "unassigned">("all");
  const [cursor, setCursor] = useState<string>();
  const [pages, setPages] = useState<(string | undefined)[]>([]);
  const [selected, setSelected] = useState<StudentDirectoryStudent>();
  const [identity, setIdentity] = useState({
    student_number: "",
    real_name: "",
  });
  const [assignments, setAssignments] = useState<Enrollment[]>([]);
  const [joinProfile, setJoinProfile] = useState({
    teaching_group_id: "",
    major: "",
    education_level: "",
  });
  const [pending, setPending] = useState<Pending>();
  const pendingRef = useRef<Pending | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [courseRevision, setCourseRevision] = useState(0);
  const [readRevision, setReadRevision] = useState(0);
  const generation = useRef(0);
  const readTicket = useRef(0);
  const detailTicket = useRef(0);
  const mounted = useRef(true);
  const heading = useRef<HTMLHeadingElement>(null);
  const directoryAllowed = context?.can_manage_students === true;
  const course = context?.courses.find((item) => item.course_id === courseId);
  const selectedAssociation = selected?.courses.find(
    (item) => item.course_id === courseId,
  );
  const fieldLocked = Boolean(pending);

  const clearAccess = useCallback(() => {
    generation.current++;
    readTicket.current++;
    detailTicket.current++;
    setContext(undefined);
    setDirectory(undefined);
    setSelected(undefined);
    setIdentity({ student_number: "", real_name: "" });
    setAssignments([]);
    setJoinProfile({ teaching_group_id: "", major: "", education_level: "" });
    pendingRef.current = undefined;
    setPending(undefined);
    setUnknown(false);
    setBusy(false);
    setLoading(false);
    setQuery("");
    setAppliedQuery("");
    setCursor(undefined);
    setPages([]);
    setState("all");
    setView("list");
  }, []);
  useEffect(() => {
    mounted.current = true;
    const unsubscribe = subscribeSessionBoundary(clearAccess);
    return () => {
      mounted.current = false;
      generation.current++;
      readTicket.current++;
      unsubscribe();
    };
  }, [clearAccess]);
  useEffect(() => {
    let alive = true;
    const revision = generation.current;
    void getStudentDirectoryContext(clientOptions)
      .then((value) => {
        if (alive && revision === generation.current) setContext(value);
      })
      .catch((error) => {
        if (!alive || revision !== generation.current) return;
        if (denied(error)) clearAccess();
        setMessage({
          value: zh
            ? "无法确认全局名单权限，请重试。"
            : "Could not confirm directory permission. Retry.",
          error: true,
        });
      });
    return () => {
      alive = false;
    };
  }, [clearAccess, readRevision, zh]);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [view, scope]);
  useEffect(() => {
    if (
      !directoryAllowed ||
      !(
        (scope === "directory" && view === "list") ||
        (view === "join" && !selected)
      )
    )
      return;
    let alive = true;
    const ticket = ++readTicket.current;
    setLoading(true);
    setDirectory(undefined);
    void listStudentDirectory(
      { query: appliedQuery, state, ...(cursor ? { cursor } : {}) },
      clientOptions,
    )
      .then((value) => {
        if (alive && ticket === readTicket.current) setDirectory(value);
      })
      .catch((error) => {
        if (!alive || ticket !== readTicket.current) return;
        if (denied(error)) clearAccess();
        setMessage({
          value: zh
            ? "名单加载失败，请重试。"
            : "Could not load students. Retry.",
          error: true,
        });
      })
      .finally(() => {
        if (alive && ticket === readTicket.current) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [
    directoryAllowed,
    selected?.account_id,
    scope,
    view,
    appliedQuery,
    state,
    cursor,
    readRevision,
    clearAccess,
    zh,
  ]);

  function go(next: View) {
    detailTicket.current++;
    setLoading(false);
    setView(next);
  }
  function search(event: FormEvent) {
    event.preventDefault();
    setAppliedQuery(query.trim());
    setCursor(undefined);
    setPages([]);
    setReadRevision((value) => value + 1);
  }
  function choose(student: StudentDirectoryStudent) {
    if (pendingRef.current) return;
    setSelected(student);
    setJoinProfile({
      teaching_group_id:
        course?.teaching_groups.length === 1
          ? course.teaching_groups[0]!.teaching_group_id
          : "",
      major: "",
      education_level: "",
    });
    go("join");
  }
  async function detail(student: StudentDirectoryStudent) {
    const revision = generation.current;
    setSelected(undefined);
    go("detail");
    const ticket = ++detailTicket.current;
    setLoading(true);
    try {
      const value = await getStudentDirectoryStudent(
        student.account_id,
        clientOptions,
      );
      if (
        mounted.current &&
        revision === generation.current &&
        ticket === detailTicket.current
      )
        setSelected(value);
    } catch (error) {
      if (
        !mounted.current ||
        revision !== generation.current ||
        ticket !== detailTicket.current
      )
        return;
      if (denied(error)) clearAccess();
      setMessage({
        value: text(
          "无法读取学生资料，请返回名单重试。",
          "Could not read student details. Return to the list and retry.",
        ),
        error: true,
      });
    } finally {
      if (
        mounted.current &&
        revision === generation.current &&
        ticket === detailTicket.current
      )
        setLoading(false);
    }
  }
  function toggleCourse(id: string, checked: boolean) {
    if (fieldLocked) return;
    const target = context?.courses.find((item) => item.course_id === id);
    setAssignments((current) =>
      checked && target
        ? [
            ...current,
            {
              course_id: id,
              teaching_group_id:
                target.teaching_groups.length === 1
                  ? target.teaching_groups[0]!.teaching_group_id
                  : "",
              major: "",
              education_level: "",
            },
          ]
        : current.filter((item) => item.course_id !== id),
    );
  }
  function submitCreate(event: FormEvent) {
    event.preventDefault();
    if (pendingRef.current || busy) return;
    const command: Pending = {
      kind: "create",
      key: crypto.randomUUID(),
      body: {
        student_number: identity.student_number.trim(),
        real_name: identity.real_name.trim(),
        enrollments: assignments.map((item) => ({
          ...item,
          major: item.major.trim(),
          education_level: item.education_level.trim(),
        })),
      },
    };
    pendingRef.current = command;
    setPending(command);
    void execute(command);
  }
  function submitJoin(event: FormEvent) {
    event.preventDefault();
    if (!selected || pendingRef.current || busy || !course) return;
    const command: Pending =
      selectedAssociation?.state === "inactive"
        ? {
            kind: "restore",
            key: crypto.randomUUID(),
            rosterId: selectedAssociation.roster_member_id,
            version: selectedAssociation.version,
          }
        : {
            kind: "join",
            key: crypto.randomUUID(),
            body: {
              student_account_id: selected.account_id,
              ...joinProfile,
              major: joinProfile.major.trim(),
              education_level: joinProfile.education_level.trim(),
            },
          };
    pendingRef.current = command;
    setPending(command);
    void execute(command);
  }
  async function execute(command: Pending) {
    if (busy) return;
    const revision = generation.current;
    let sent = false;
    setBusy(true);
    setMessage(undefined);
    try {
      const csrf = readSessionCsrfToken(lease);
      sent = true;
      if (command.kind === "create")
        await createDirectoryStudent(
          command.body,
          csrf,
          command.key,
          clientOptions,
        );
      else if (command.kind === "join")
        await enrollDirectoryStudent(
          courseId,
          command.body,
          csrf,
          command.key,
          clientOptions,
        );
      else
        await setManagedMemberState(
          courseId,
          command.rosterId,
          { version: command.version, state: "active" },
          csrf,
          command.key,
          clientOptions,
        );
      if (!mounted.current || revision !== generation.current) return;
      pendingRef.current = undefined;
      setPending(undefined);
      setUnknown(false);
      if (command.kind === "create") {
        setIdentity({ student_number: "", real_name: "" });
        setAssignments([]);
      }
      setSelected(undefined);
      go("list");
      setMessage({
        value:
          command.kind === "create" && command.body.enrollments.length === 0
            ? text(
                "建档成功。尚未分配课程，暂不能登录平台。",
                "Student created without a course. Platform sign-in is unavailable until enrollment.",
              )
            : text(
                "操作成功，课程名单已更新。",
                "Saved. The course roster is updated.",
              ),
        error: false,
      });
      setReadRevision((value) => value + 1);
      setCourseRevision((value) => value + 1);
    } catch (error) {
      if (!mounted.current || revision !== generation.current) return;
      if (denied(error)) {
        clearAccess();
        setMessage({
          value: text(
            "权限或登录状态已变化，请重新登录后核对名单。",
            "Your access changed. Sign in again and check the roster.",
          ),
          error: true,
        });
        return;
      }
      const uncertain =
        sent && (!(error instanceof ApiClientError) || error.status >= 500);
      if (!uncertain) {
        pendingRef.current = undefined;
        setPending(undefined);
      }
      setUnknown(uncertain);
      setMessage({
        value: uncertain
          ? text(
              "提交结果尚未确认。已保留原操作，请使用“核对并重试”，不要重复新建。",
              "The result is unknown. The original command is retained. Use Check and retry.",
            )
          : errorText(error, zh),
        error: true,
      });
    } finally {
      if (mounted.current && revision === generation.current) setBusy(false);
    }
  }
  const directoryRows = directory?.students ?? [];
  return (
    <div className={styles.panel}>
      {presentation !== "export" ? (
        <nav
          className={styles.tabs}
          aria-label={text("名单范围", "Student list scope")}
        >
          <button
            type="button"
            aria-pressed={scope === "course"}
            onClick={() => {
              onScopeChange("course");
              go("list");
            }}
          >
            {text("当前课程", "Current course")}
          </button>
          {directoryAllowed ? (
            <button
              type="button"
              aria-pressed={scope === "directory"}
              onClick={() => {
                onScopeChange("directory");
                go("list");
              }}
            >
              {text("全局学生名单", "Student directory")}
            </button>
          ) : null}
        </nav>
      ) : null}
      {message ? (
        <Notice tone={message.error ? "error" : "success"}>
          {message.value}
        </Notice>
      ) : null}
      {unknown && pending ? (
        <div className={styles.pending} role="status">
          <p>
            {text(
              "有一项待确认操作。关闭窗口或切换名单会保留原操作。",
              "A command needs confirmation. Closing the window or switching lists retains it.",
            )}
          </p>
          <Button disabled={busy} onClick={() => void execute(pending)}>
            {text("核对并重试", "Check and retry")}
          </Button>
        </div>
      ) : null}
      <div hidden={scope !== "course" || view !== "list"}>
        <MemberManagementPanel
          courseId={courseId}
          presentation={presentation}
          refreshToken={courseRevision}
          onJoinStudent={
            directoryAllowed
              ? () => {
                  setSelected(undefined);
                  go("join");
                }
              : undefined
          }
          onCreateStudent={
            context?.can_create_students ? () => go("new") : undefined
          }
        />
      </div>
      <div
        hidden={
          presentation === "export" ||
          !(
            (view === "list" && scope === "directory") ||
            (view === "join" && !selected)
          )
        }
      >
        <div className={styles.titleRow}>
          <h3
            className={view === "list" ? styles.srOnly : undefined}
            ref={view === "list" ? heading : undefined}
            tabIndex={-1}
          >
            {view === "join"
              ? text("补选加入 · 选择已有学生", "Add an existing student")
              : text("全局学生名单", "Student directory")}
          </h3>
          {context?.can_create_students ? (
            <Button
              disabled={busy || Boolean(pending)}
              onClick={() => go("new")}
            >
              {text("新建学生", "New student")}
            </Button>
          ) : null}
        </div>
        {!directoryAllowed ? (
          <p>
            {text(
              "全局名单权限尚未确认。",
              "Directory permission is not confirmed.",
            )}{" "}
            <Button
              variant="secondary"
              onClick={() => setReadRevision((value) => value + 1)}
            >
              {text("重试", "Retry")}
            </Button>
          </p>
        ) : (
          <>
            <p className={styles.hint}>
              {text(
                "建档与课程资格分别管理。移出课程保留账号和教学历史；没有有效课程时不能登录平台。",
                "Identity and course enrollment are separate. Removal preserves the account and history. An active course is required to sign in.",
              )}
            </p>
            <form className={styles.toolbar} onSubmit={search}>
              <label>
                {text("搜索学号、正式姓名", "Search student number or name")}
                <input
                  type="search"
                  value={query}
                  maxLength={256}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <label>
                {text("课程资格", "Course eligibility")}
                <select
                  value={state}
                  onChange={(event) => {
                    setState(event.target.value as "all" | "unassigned");
                    setCursor(undefined);
                    setPages([]);
                  }}
                >
                  <option value="all">
                    {text("全部学生", "All students")}
                  </option>
                  <option value="unassigned">
                    {text("无有效课程", "No active course")}
                  </option>
                </select>
              </label>
              <Button type="submit" disabled={loading}>
                {text("搜索", "Search")}
              </Button>
              <Button
                variant="secondary"
                disabled={loading}
                onClick={() => setReadRevision((value) => value + 1)}
              >
                {text("刷新", "Refresh")}
              </Button>
            </form>
            {loading ? (
              <p role="status">{text("正在加载名单…", "Loading students…")}</p>
            ) : directory ? (
              <>
                <p role="status">
                  {text(
                    `全局共 ${directory.total} 人，无有效课程 ${directory.unassigned} 人；本页 ${directoryRows.length} 人。`,
                    `${directory.total} students, ${directory.unassigned} without an active course; ${directoryRows.length} on this page.`,
                  )}
                </p>
                <div className={styles.tableRegion}>
                  <table>
                    <caption className={styles.srOnly}>
                      {text("全局学生名单", "Student directory")}
                    </caption>
                    <thead>
                      <tr>
                        {[
                          text("学号", "Student number"),
                          text("正式姓名", "Name"),
                          text("账号状态", "Account status"),
                          text("课程资格", "Course eligibility"),
                          text("操作", "Actions"),
                        ].map((label) => (
                          <th key={label} scope="col">
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {directoryRows.map((student) => (
                        <tr key={student.account_id}>
                          <th
                            scope="row"
                            data-label={text("学号", "Student number")}
                          >
                            {student.student_number || "—"}
                          </th>
                          <td data-label={text("正式姓名", "Name")}>
                            {student.real_name || "—"}
                          </td>
                          <td data-label={text("账号状态", "Account status")}>
                            {student.identity_status === "conflict" ? (
                              <StatusBadge tone="warning">
                                {text("身份待核对", "Identity conflict")}
                              </StatusBadge>
                            ) : student.school_status === "verified" ? (
                              text("学校认证已绑定", "School identity linked")
                            ) : (
                              text(
                                "学校认证待验证",
                                "School verification pending",
                              )
                            )}
                          </td>
                          <td
                            data-label={text("课程资格", "Course eligibility")}
                          >
                            {student.active_course_count
                              ? text(
                                  `${student.active_course_count} 门有效课程`,
                                  `${student.active_course_count} active courses`,
                                )
                              : text(
                                  "无有效课程 · 暂不能登录",
                                  "No active course · sign-in unavailable",
                                )}
                          </td>
                          <td data-label={text("操作", "Actions")}>
                            <div className={styles.actions}>
                              <Button
                                variant="quiet"
                                onClick={() => void detail(student)}
                                aria-label={text(
                                  `查看${student.real_name}的资料`,
                                  `View ${student.real_name}`,
                                )}
                              >
                                {text("查看资料", "Details")}
                              </Button>
                              {course ? (
                                <Button
                                  variant="quiet"
                                  disabled={
                                    Boolean(pending) ||
                                    student.identity_status !== "ready"
                                  }
                                  onClick={() => choose(student)}
                                  aria-label={text(
                                    `将${student.real_name}加入当前课程`,
                                    `Enroll ${student.real_name} in this course`,
                                  )}
                                >
                                  {text("加入当前课程", "Enroll in course")}
                                </Button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!directoryRows.length ? (
                  <p>
                    {text(
                      "没有符合条件的学生。可调整搜索条件，或新建学生。",
                      "No students match. Adjust the search or create a student.",
                    )}
                  </p>
                ) : null}
                <div className={styles.actions}>
                  <Button
                    variant="secondary"
                    disabled={!pages.length || loading}
                    onClick={() => {
                      setCursor(pages.at(-1));
                      setPages((current) => current.slice(0, -1));
                    }}
                  >
                    {text("上一页", "Previous")}
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={!directory.next_cursor || loading}
                    onClick={() => {
                      setPages((current) => [...current, cursor]);
                      setCursor(directory.next_cursor ?? undefined);
                    }}
                  >
                    {text("下一页", "Next")}
                  </Button>
                </div>
              </>
            ) : null}
          </>
        )}
        {view === "join" ? (
          <Button variant="secondary" onClick={() => go("list")}>
            {text("返回名单", "Back to list")}
          </Button>
        ) : null}
      </div>
      <div hidden={view !== "new" || presentation === "export"}>
        <h3 tabIndex={-1} ref={view === "new" ? heading : undefined}>
          {text("新建学生", "New student")}
        </h3>
        <p className={styles.hint}>
          {text(
            "正式姓名和学号用于匹配学校统一身份认证。新建学生不设置平台密码；专业、本／研按课程保存。",
            "Name and student number must match school authentication. No platform password is issued. Profiles are saved separately for each course.",
          )}
        </p>
        <form onSubmit={submitCreate} className={styles.form}>
          <fieldset disabled={fieldLocked || !context?.can_create_students}>
            <legend>{text("身份资料", "Identity")}</legend>
            <div className={styles.fields}>
              <label>
                {text("学号（必填）", "Student number (required)")}
                <input
                  value={identity.student_number}
                  onChange={(event) =>
                    setIdentity((current) => ({
                      ...current,
                      student_number: event.target.value,
                    }))
                  }
                  required
                  maxLength={128}
                  pattern="[a-zA-Z0-9][a-zA-Z0-9._\-]{0,127}"
                  autoComplete="off"
                />
              </label>
              <label>
                {text("正式姓名（必填）", "Official name (required)")}
                <input
                  value={identity.real_name}
                  onChange={(event) =>
                    setIdentity((current) => ({
                      ...current,
                      real_name: event.target.value,
                    }))
                  }
                  required
                  maxLength={256}
                  autoComplete="off"
                />
              </label>
            </div>
          </fieldset>
          <fieldset disabled={fieldLocked || !context?.can_create_students}>
            <legend>
              {text(
                "分配已有课程（可多选）",
                "Assign existing courses (optional)",
              )}
            </legend>
            <details className={styles.coursePicker}>
              <summary>
                {text(
                  assignments.length
                    ? `已选择 ${assignments.length} 门课程`
                    : "选择已有课程",
                  assignments.length
                    ? `${assignments.length} courses selected`
                    : "Select existing courses",
                )}
              </summary>
              {context?.courses.map((item) => (
                <label className={styles.check} key={item.course_id}>
                  <input
                    type="checkbox"
                    checked={assignments.some(
                      (selected) => selected.course_id === item.course_id,
                    )}
                    disabled={
                      !item.teaching_groups.length ||
                      (assignments.length >= 50 &&
                        !assignments.some(
                          (selected) => selected.course_id === item.course_id,
                        ))
                    }
                    onChange={(event) =>
                      toggleCourse(item.course_id, event.target.checked)
                    }
                  />
                  <span>
                    {item.display_name}
                    {!item.teaching_groups.length
                      ? text(
                          "（尚无教学班，暂不可分配）",
                          " (no teaching group)",
                        )
                      : ""}
                  </span>
                </label>
              ))}
              {context?.courses.length === 0 ? (
                <p>
                  {text(
                    "暂无可管理的课程，可先建档。",
                    "No manageable courses. You can create an unassigned student.",
                  )}
                </p>
              ) : null}
            </details>
            {assignments.map((item) => {
              const target = context?.courses.find(
                (course) => course.course_id === item.course_id,
              );
              return target ? (
                <fieldset key={item.course_id}>
                  <legend>{target.display_name}</legend>
                  <CourseFields
                    course={target}
                    value={item}
                    onChange={(change) =>
                      setAssignments((current) =>
                        current.map((row) =>
                          row.course_id === item.course_id
                            ? { ...row, ...change }
                            : row,
                        ),
                      )
                    }
                  />
                </fieldset>
              ) : null;
            })}
            <p className={styles.hint}>
              {assignments.length
                ? text(
                    "提交后将一次性完成建档和所选课程分配；任一课程失败，全部不保存。",
                    "Identity and all enrollments are saved together. If any enrollment fails, nothing is saved.",
                  )
                : text(
                    "未选择课程：只建档，暂不能登录平台。",
                    "No courses selected: create identity only. Platform sign-in is unavailable.",
                  )}
            </p>
          </fieldset>
          <div className={styles.actions}>
            <Button
              type="submit"
              disabled={fieldLocked || !context?.can_create_students}
              pending={busy}
              pendingLabel={text("正在保存…", "Saving…")}
            >
              {assignments.length
                ? text("建档并加入课程", "Create and enroll")
                : text("仅建档", "Create identity")}
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => go("list")}
            >
              {text("返回名单（保留草稿）", "Back (keep draft)")}
            </Button>
          </div>
        </form>
      </div>
      <div hidden={view !== "join" || !selected || presentation === "export"}>
        <h3
          tabIndex={-1}
          ref={view === "join" && selected ? heading : undefined}
        >
          {text("加入当前课程", "Enroll in current course")}
        </h3>
        {selected ? (
          <>
            <p>
              <strong>{selected.real_name}</strong> · {selected.student_number}
            </p>
            <p>{course?.display_name}</p>
            {selectedAssociation?.state === "active" ? (
              <Notice tone="info">
                {text(
                  "该学生已在当前课程，无需重复加入。",
                  "This student is already enrolled.",
                )}
              </Notice>
            ) : (
              <form className={styles.form} onSubmit={submitJoin}>
                {selectedAssociation?.state === "inactive" ? (
                  <Notice tone="info">
                    {text(
                      "该学生曾被移出当前课程。恢复会沿用原教学班、课程资料和历史记录。",
                      "This student was removed. Restore preserves the original teaching group, profile and history.",
                    )}
                    {!selectedAssociation.teaching_group_id
                      ? text(
                          "原教学班已不可用，需要先处理教学班。",
                          "The original teaching group is unavailable and must be resolved first.",
                        )
                      : ` ${selectedAssociation.teaching_group_name}`}
                  </Notice>
                ) : course ? (
                  <fieldset disabled={fieldLocked}>
                    <legend>{text("当前课程资料", "Course profile")}</legend>
                    <CourseFields
                      course={course}
                      value={joinProfile}
                      onChange={(change) =>
                        setJoinProfile((current) => ({ ...current, ...change }))
                      }
                    />
                  </fieldset>
                ) : (
                  <p>
                    {text(
                      "当前课程不可分配，请刷新权限后重试。",
                      "Course enrollment is unavailable. Refresh and retry.",
                    )}
                  </p>
                )}
                <div className={styles.actions}>
                  <Button
                    type="submit"
                    disabled={
                      fieldLocked ||
                      !course ||
                      selected.identity_status !== "ready" ||
                      (selectedAssociation?.state === "inactive" &&
                        !selectedAssociation.teaching_group_id)
                    }
                    pending={busy}
                    pendingLabel={text("正在保存…", "Saving…")}
                  >
                    {selectedAssociation?.state === "inactive"
                      ? text("确认恢复成员", "Restore member")
                      : text("确认加入", "Confirm enrollment")}
                  </Button>
                </div>
              </form>
            )}
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                if (!pending) setSelected(undefined);
                go("list");
              }}
            >
              {text("返回名单", "Back to list")}
            </Button>
          </>
        ) : null}
      </div>
      <div hidden={view !== "detail" || presentation === "export"}>
        <h3 tabIndex={-1} ref={view === "detail" ? heading : undefined}>
          {text("学生资料", "Student details")}
        </h3>
        {loading ? (
          <p role="status">{text("正在读取资料…", "Loading details…")}</p>
        ) : selected ? (
          <>
            <dl className={styles.details}>
              <dt>{text("学号", "Student number")}</dt>
              <dd>{selected.student_number}</dd>
              <dt>{text("正式姓名", "Name")}</dt>
              <dd>{selected.real_name}</dd>
              <dt>{text("身份来源", "Identity source")}</dt>
              <dd>
                {selected.source === "school_registration"
                  ? text("学校预登记", "School preregistration")
                  : text("历史课程名单", "Legacy course roster")}
              </dd>
              <dt>{text("身份核对", "Identity check")}</dt>
              <dd>
                {selected.identity_status === "ready"
                  ? text("可匹配", "Ready to match")
                  : text(
                      "存在冲突，请核对原始资料",
                      "Conflict: check the original records",
                    )}
              </dd>
              <dt>{text("学校验证", "School verification")}</dt>
              <dd>
                {selected.school_status === "verified"
                  ? text("已验证", "Verified")
                  : selected.school_status === "unverified"
                    ? text("尚未验证", "Not yet verified")
                    : text("尚未登记", "Not registered")}
              </dd>
              <dt>{text("平台密码", "Platform password")}</dt>
              <dd>
                {selected.password_status === "unavailable"
                  ? text("无平台密码", "No platform password")
                  : selected.password_status === "change_required"
                    ? text(
                        "可用，登录后需修改",
                        "Available; change required on sign-in",
                      )
                    : text("可用", "Available")}
              </dd>
              <dt>{text("课程资格", "Eligibility")}</dt>
              <dd>
                {selected.active_course_count
                  ? text(
                      `${selected.active_course_count} 门有效课程`,
                      `${selected.active_course_count} active courses`,
                    )
                  : text(
                      "无有效课程 · 暂不能登录",
                      "No active course · sign-in unavailable",
                    )}
              </dd>
            </dl>
            <h4>
              {text("可管理课程内的资料", "Profiles in manageable courses")}
            </h4>
            {selected.courses.map((item) => (
              <section className={styles.courseProfile} key={item.course_id}>
                <h4>
                  {item.course_name} ·{" "}
                  {item.state === "active"
                    ? text("在班", "Enrolled")
                    : text("已移出", "Removed")}
                </h4>
                <p>
                  {text("教学班", "Teaching group")}：
                  {item.teaching_group_name || "—"}
                </p>
                <p>
                  {text("专业", "Major")}：{item.major || "—"} ·{" "}
                  {text("本／研", "Education level")}：
                  {item.education_level || "—"}
                </p>
                <p>
                  {text(
                    "历史分组备注（只读）",
                    "Historical group note (read only)",
                  )}
                  ：{item.project_group || "—"}
                </p>
              </section>
            ))}
            {selected.courses.length === 0 ? (
              <p>
                {text(
                  "没有可展示的课程资料。",
                  "No manageable course profiles to show.",
                )}
              </p>
            ) : null}
          </>
        ) : null}
        <Button variant="secondary" onClick={() => go("list")}>
          {text("返回名单", "Back to list")}
        </Button>
      </div>
    </div>
  );
}

function CourseFields({
  course,
  value,
  onChange,
}: {
  readonly course: StudentDirectoryContext["courses"][number];
  readonly value: {
    teaching_group_id: string;
    major: string;
    education_level: string;
  };
  readonly onChange: (change: Partial<typeof value>) => void;
}) {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  return (
    <div className={styles.fields}>
      <label>
        {zh ? "教学班（必选）" : "Teaching group (required)"}
        <select
          required
          value={value.teaching_group_id}
          onChange={(event) =>
            onChange({ teaching_group_id: event.target.value })
          }
        >
          <option value="">
            {zh ? "选择教学班" : "Select teaching group"}
          </option>
          {course.teaching_groups.map((item) => (
            <option key={item.teaching_group_id} value={item.teaching_group_id}>
              {item.display_name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {zh ? "专业（选填）" : "Major (optional)"}
        <input
          value={value.major}
          maxLength={256}
          onChange={(event) => onChange({ major: event.target.value })}
        />
      </label>
      <label>
        {zh
          ? "本／研（选填，自由填写）"
          : "Education level (optional, free text)"}
        <input
          value={value.education_level}
          maxLength={32}
          onChange={(event) =>
            onChange({ education_level: event.target.value })
          }
        />
      </label>
    </div>
  );
}
function denied(error: unknown) {
  return (
    error instanceof ApiClientError && [401, 403, 404].includes(error.status)
  );
}
function errorText(error: unknown, zh: boolean) {
  const code = error instanceof ApiClientError ? error.code : "";
  if (code === "student_identity_conflict" || code === "member_conflict")
    return zh
      ? "该身份已存在或与历史资料冲突。请在全局名单查找已有学生；身份冲突需核对后处理。"
      : "This identity exists or conflicts with history. Find the existing student and resolve conflicts first.";
  if (code === "student_restore_required" || code === "stale_version")
    return zh
      ? "名单状态已变化，请刷新后明确选择恢复成员。"
      : "The roster changed. Refresh and explicitly restore the student.";
  if (code === "student_teaching_group_required")
    return zh
      ? "请选择当前课程中有效的教学班。"
      : "Select a valid teaching group for this course.";
  if (code === "csrf_invalid")
    return zh
      ? "登录校验未通过。请刷新登录状态后再提交。"
      : "Session verification failed. Refresh your sign-in before submitting.";
  return zh
    ? "未能保存，请核对资料与课程权限后重试。"
    : "Could not save. Check the fields and course permissions, then retry.";
}
