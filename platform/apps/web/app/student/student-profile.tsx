"use client";
import {
  StudentProjectGroups,
  type StudentGroupSummary,
} from "../_components/project-groups/project-groups";
import { useEffect, useId, useRef, useState } from "react";
import {
  ApiClientError,
  getStudentProfile,
  saveStudentNickname,
  type StudentProfile as Profile,
} from "@classroom-tool/api-client";
import { SignedInControls } from "../_components/auth";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";
import { readSessionCsrfToken } from "../_components/auth/session-client";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { readOwnedQuiz, quizClientOptions } from "../../lib/quiz/client";
import { useI18n } from "../_components/i18n";
import { Button, Notice } from "../_components/ui";
import styles from "./student-profile.module.css";

type ProfilePanel = "nickname" | "attendance" | "groups" | "security";

export function StudentProfile({ accountId }: { accountId: string }) {
  const { locale, formatDateTime } = useI18n();
  const zh = locale === "zh-CN";
  const lease = useSessionWriteLease();
  const [panel, setPanel] = useState<ProfilePanel | null>(null);
  const [groupSummary, setGroupSummary] = useState<StudentGroupSummary>({
    kind: "loading",
  });
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const dialogId = useId();
  const titleId = useId();
  useEffect(() => {
    if (!panel) return;
    dialog.current?.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [panel]);
  const [profile, setProfile] = useState<Profile>();
  const [name, setName] = useState("");
  const [course, setCourse] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const pending = useRef<
    { key: string; display_name: string; expected_version: number } | undefined
  >(undefined);
  const alive = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    alive.current = controller;
    setProfile(undefined);
    setError("");
    setBusy(false);
    setSaved(false);
    pending.current = undefined;
    const clear = subscribeSessionBoundary(() => {
      controller.abort();
      setProfile(undefined);
      setName("");
      pending.current = undefined;
    });
    void readOwnedQuiz(accountId, controller.signal, getStudentProfile)
      .then((value) => {
        if (!controller.signal.aborted) {
          setProfile(value);
          setName(value.display_name);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError(
            zh
              ? "暂时无法读取个人中心，请重试。"
              : "Profile could not be loaded. Retry.",
          );
      });
    return () => {
      controller.abort();
      clear();
    };
  }, [accountId, reload, zh]);
  async function save() {
    if (!profile || busy || !alive.current) return;
    const signal = alive.current.signal;
    pending.current ??= {
      key: crypto.randomUUID(),
      display_name: name.trim(),
      expected_version: profile.version,
    };
    const command = pending.current;
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const csrf = readSessionCsrfToken(lease);
      const value = await readOwnedQuiz(accountId, signal, (options) =>
        saveStudentNickname(
          {
            display_name: command.display_name,
            expected_version: command.expected_version,
          },
          csrf,
          command.key,
          { ...quizClientOptions, ...options },
        ),
      );
      if (signal.aborted) return;
      setProfile({ ...profile, ...value });
      setName(value.display_name);
      pending.current = undefined;
      setSaved(true);
    } catch (error) {
      if (signal.aborted) return;
      if (
        error instanceof ApiClientError &&
        error.status >= 400 &&
        error.status < 500
      ) {
        pending.current = undefined;
        setError(
          zh
            ? "保存未成功；昵称可能已在另一设备更新，请重新读取后再试。"
            : "Not saved. Reload the latest profile and retry.",
        );
      } else
        setError(
          zh
            ? "保存结果尚未确认，请重试原操作。"
            : "Saving is unconfirmed. Retry the same change.",
        );
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  const courses = [
    ...new Map(
      profile?.attendance.map((item) => [item.course_id, item.course_name]),
    ).entries(),
  ];
  const attendance =
    profile?.attendance.filter(
      (item) => !course || item.course_id === course,
    ) ?? [];
  const entries: { panel: ProfilePanel; title: string; description: string }[] =
    [
      {
        panel: "nickname",
        title: zh ? "修改昵称" : "Edit nickname",
        description: zh
          ? "所有课程共用的课堂昵称"
          : "Your classroom nickname across courses",
      },
      {
        panel: "attendance",
        title: zh ? "课堂签到记录" : "Check-in history",
        description: zh
          ? "查看参与课堂的签到情况"
          : "Review your classroom check-ins",
      },
      {
        panel: "groups",
        title: zh ? "我的项目小组" : "My project group",
        description: zh
          ? "查看小组资料与邀请"
          : "Manage group details and invitations",
      },
      {
        panel: "security",
        title: zh ? "账户与安全" : "Account & security",
        description: zh
          ? "登录信息与账户操作"
          : "Login information and account settings",
      },
    ];
  const summary =
    groupSummary.kind === "ready"
      ? `${groupSummary.courseName} · ${groupSummary.groupName ?? (zh ? "暂未加入小组" : "No project group yet")}`
      : groupSummary.kind === "unavailable"
        ? zh
          ? "暂时无法读取小组信息，请打开我的项目小组重试。"
          : "Group information is unavailable. Open My project group to retry."
        : groupSummary.kind === "no-course"
          ? zh
            ? "暂无可用课程。"
            : "No available courses."
          : zh
            ? "正在读取小组信息…"
            : "Loading group information…";
  const readError = error ? (
    <Notice tone="error" announce>
      <p>{error}</p>
      <Button
        variant="secondary"
        disabled={busy || !!pending.current}
        onClick={() => setReload((v) => v + 1)}
      >
        {zh ? "重新读取" : "Reload"}
      </Button>
    </Notice>
  ) : null;
  return (
    <section
      className={styles.profile}
      data-student-surface="profile"
      aria-labelledby="student-profile-heading"
    >
      <header>
        <p className={styles.eyebrow}>
          {zh ? "账户与学习记录" : "ACCOUNT & LEARNING"}
        </p>
        <div className={styles.profileTop}>
          <div className={styles.avatar} aria-hidden="true">
            {Array.from(profile?.display_name ?? "")[0] || (zh ? "同" : "S")}
          </div>
          <h1 id="student-profile-heading">
            {profile
              ? zh
                ? `${profile.display_name}的个人中心`
                : `${profile.display_name}’s profile`
              : zh
                ? "个人中心"
                : "Profile"}
          </h1>
        </div>
        <p className={styles.membership} aria-live="polite">
          {summary}
        </p>
      </header>
      {panel !== "nickname" ? readError : null}
      {!profile && !error ? (
        <p role="status">{zh ? "正在读取个人信息…" : "Loading profile…"}</p>
      ) : null}
      <div className={styles.entryList}>
        {entries.map((entry) => (
          <button
            type="button"
            key={entry.panel}
            className={styles.entry}
            aria-haspopup="dialog"
            aria-controls={dialogId}
            disabled={entry.panel !== "groups" && !profile}
            onClick={(event) => {
              trigger.current = event.currentTarget;
              setPanel(entry.panel);
            }}
          >
            <span className={styles.icon}>
              <ProfileIcon panel={entry.panel} />
            </span>
            <span className={styles.entryText}>
              <strong>{entry.title}</strong>
              <small>{entry.description}</small>
            </span>
            <span className={styles.chevron} aria-hidden="true" />
          </button>
        ))}
      </div>
      <a className={styles.help} href="/help">
        {zh ? "学生使用帮助 →" : "Student help →"}
      </a>
      <dialog
        ref={dialog}
        id={dialogId}
        className={styles.dialog}
        aria-labelledby={titleId}
        onClose={(event) => {
          if (event.target !== event.currentTarget) return;
          setPanel(null);
          trigger.current?.focus();
        }}
      >
        <div className={styles.dialogHeader}>
          <h2 id={titleId}>
            {entries.find((entry) => entry.panel === panel)?.title}
          </h2>
          <button
            type="button"
            className={styles.close}
            aria-label={zh ? "关闭弹窗" : "Close dialog"}
            onClick={() => dialog.current?.close()}
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            >
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <div className={styles.dialogContent}>
          <section className={styles.dialogPanel} hidden={panel !== "nickname"}>
            <div className={styles.editAvatar} aria-hidden="true">
              {Array.from(profile?.display_name ?? "")[0] || (zh ? "同" : "S")}
            </div>
            <p className={styles.muted}>
              {zh
                ? "所有课程共用，修改后用于新的回答，历史回答保持原名。匿名问卷不会显示昵称。"
                : "Used for new answers across all courses. Past answers keep their original name; anonymous answers never show it."}
            </p>
            {readError}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
              className={styles.nicknameForm}
            >
              <label htmlFor="global-nickname">
                {zh ? "昵称" : "Nickname"}
              </label>
              <div className={styles.nicknameField}>
                <input
                  id="global-nickname"
                  value={name}
                  maxLength={48}
                  aria-describedby="nickname-length-hint"
                  disabled={busy || !!pending.current}
                  onChange={(event) => {
                    setName(event.target.value);
                    setSaved(false);
                  }}
                  required
                />
                <Button
                  type="submit"
                  disabled={
                    busy ||
                    !profile ||
                    Array.from(name.trim()).length < 1 ||
                    Array.from(name.trim()).length > 24
                  }
                >
                  {busy
                    ? zh
                      ? "保存中…"
                      : "Saving…"
                    : pending.current
                      ? zh
                        ? "重试保存"
                        : "Retry save"
                      : zh
                        ? "保存昵称"
                        : "Save nickname"}
                </Button>
              </div>
              <p id="nickname-length-hint" className={styles.hint}>
                {zh ? "1–24 个字符" : "1–24 characters"}
              </p>
            </form>
            {saved ? (
              <p role="status" className={styles.success}>
                {zh ? "昵称已更新。" : "Nickname updated."}
              </p>
            ) : null}
          </section>
          <section
            className={styles.dialogPanel}
            hidden={panel !== "attendance"}
          >
            <div className={styles.attendanceHeading}>
              <h3>{zh ? "我的签到" : "My check-ins"}</h3>
              <label>
                {zh ? "课程" : "Course"}
                <select
                  value={course}
                  onChange={(event) => setCourse(event.target.value)}
                >
                  <option value="">{zh ? "全部课程" : "All courses"}</option>
                  {courses.map(([id, title]) => (
                    <option key={id} value={id}>
                      {title}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {attendance.length ? (
              <ul className={styles.attendanceList}>
                {attendance.map((item) => (
                  <li key={item.class_session_id}>
                    <div>
                      <strong>{item.title}</strong>
                      <p>
                        {item.course_name} ·{" "}
                        {formatDateTime(item.recorded_at, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </p>
                    </div>
                    <span
                      className={
                        item.status === "late" ? styles.late : styles.checkedIn
                      }
                    >
                      {item.status === "late"
                        ? zh
                          ? "迟到签到"
                          : "Late"
                        : zh
                          ? "已签到"
                          : "Checked in"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.muted}>
                {zh ? "暂无签到记录。" : "No check-ins yet."}
              </p>
            )}
          </section>
          <section
            className={`${styles.dialogPanel} ${styles.groupsPanel}`}
            hidden={panel !== "groups"}
          >
            <StudentProjectGroups
              accountId={accountId}
              onSummaryChange={setGroupSummary}
            />
          </section>
          <section className={styles.dialogPanel} hidden={panel !== "security"}>
            <div className={styles.securityLine}>
              <span>{zh ? "登录账号" : "Login account"}</span>
              <strong>
                {profile?.login_id ?? (zh ? "演示账号" : "Demo account")}
              </strong>
            </div>
            <SignedInControls showSignOut={false} />
          </section>
        </div>
      </dialog>
    </section>
  );
}

function ProfileIcon({ panel }: { panel: ProfilePanel }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {panel === "nickname" ? (
        <path d="M4 4h12l4 4v12H4zM15 4v5h5M8 13h8M8 16h5" />
      ) : null}
      {panel === "attendance" ? (
        <>
          <rect x="4" y="5" width="16" height="16" rx="2" />
          <path d="M8 3v4M16 3v4M4 10h16m-12 5 3 3 5-5" />
        </>
      ) : null}
      {panel === "groups" ? (
        <>
          <circle cx="9" cy="7" r="3" />
          <path d="M3 20v-2a6 6 0 0 1 12 0v2M16 4a3 3 0 0 1 0 6M18 13a5 5 0 0 1 3 5v2" />
        </>
      ) : null}
      {panel === "security" ? (
        <>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 9h18M9 9v11" />
        </>
      ) : null}
    </svg>
  );
}
