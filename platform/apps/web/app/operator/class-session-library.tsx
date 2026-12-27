"use client";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import {
  readClassroomPreparation,
  changeClassroomPreparation,
  type ClassSessionView,
} from "@classroom-tool/api-client";
import { runStoredIdempotentCommand } from "../_components/auth/session-client";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../_components/i18n";
import { Button, Notice, StatusBadge } from "../_components/ui";
import {
  clientOptions,
  archiveClassSession,
  loadArchivedClassSessions,
} from "./operator-client";
const stateKeys = {
  active: "status.active",
  check_in_open: "status.checkinOpen",
  completed: "status.completed",
  draft: "status.draft",
} as const;
import styles from "./operator.module.css";

export function ClassSessionLibrary({
  courseId,
  sessions,
  disabled,
  onSelect,
  onChanged,
}: {
  readonly courseId: string;
  readonly sessions: readonly ClassSessionView[];
  readonly disabled: boolean;
  readonly onSelect: (id: string) => void;
  readonly onChanged: () => Promise<unknown>;
}) {
  const writeLease = useSessionWriteLease();

  const { t, locale } = useI18n();
  const zh = locale === "zh-CN";
  const [group, setGroup] = useState("all");
  const [week, setWeek] = useState("all");
  const [editing, setEditing] = useState<ClassSessionView>();
  const [archived, setArchived] = useState(false);
  const [archivedSessions, setArchivedSessions] = useState<
    readonly ClassSessionView[]
  >([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const filter = useRef<HTMLSelectElement>(null);
  const [focusAfterChange, setFocusAfterChange] = useState(false);
  useEffect(() => {
    if (!focusAfterChange || busy || loading || disabled) return;
    const frame = requestAnimationFrame(() => {
      filter.current?.focus();
      setFocusAfterChange(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [focusAfterChange, busy, loading, disabled]);
  useEffect(() => {
    if (!archived) {
      setLoading(false);
      setFailed(false);
      return;
    }
    let current = true;
    setLoading(true);
    setFailed(false);
    setArchivedSessions([]);
    void loadArchivedClassSessions(courseId)
      .then((result) => {
        if (current) setArchivedSessions(result.class_sessions);
      })
      .catch(() => {
        if (current) setFailed(true);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [archived, courseId, revision]);

  async function changeArchive(session: ClassSessionView) {
    if (busy || disabled) return;
    setBusy(true);
    setFailed(false);
    try {
      await archiveClassSession(
        writeLease,
        courseId,
        session.class_session_id,
        !archived,
      );
      await onChanged();
      setRevision((value) => value + 1);
      setFocusAfterChange(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  const source = archived ? archivedSessions : sessions;
  const groups = [
    ...new Map(
      source.map((session) => [
        session.teaching_group_id,
        session.teaching_group_name,
      ]),
    ).entries(),
  ];
  const weeks = [
    ...new Set(
      source
        .filter(
          (session) => group === "all" || session.teaching_group_id === group,
        )
        .map((session) => session.week)
        .filter((value): value is number => value != null),
    ),
  ].sort((a, b) => a - b);
  const items = source.filter(
    (session) =>
      (group === "all" || session.teaching_group_id === group) &&
      (week === "all" || String(session.week) === week),
  );
  async function rename(title: string) {
    if (!editing || busy || disabled) return;
    setBusy(true);
    setFailed(false);
    try {
      const snapshot = await readClassroomPreparation(
        courseId,
        editing.class_session_id,
        clientOptions,
      );
      const body = {
        action: "rename" as const,
        expected_revision: snapshot.revision,
        title,
      };
      await runStoredIdempotentCommand(
        writeLease,
        `class-rename:${courseId}:${editing.class_session_id}:${snapshot.revision}`,
        body,
        (csrf, key) =>
          changeClassroomPreparation(
            courseId,
            editing.class_session_id,
            body,
            csrf,
            key,
            clientOptions,
          ),
        () =>
          readClassroomPreparation(
            courseId,
            editing.class_session_id,
            clientOptions,
          ),
      );
      await onChanged();
      setEditing(undefined);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div aria-busy={busy || loading}>
      <div className={styles.classFilters}>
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
            {weeks.map((value) => (
              <option key={value} value={value}>
                Week {value}
              </option>
            ))}
          </select>
        </label>
        <div>
          <label htmlFor="library-archive-class-status">
            {t("libraryArchive.classStatus")}
          </label>
          <select
            id="library-archive-class-status"
            ref={filter}
            value={archived ? "archived" : "active"}
            disabled={busy || disabled}
            onChange={(event) => setArchived(event.target.value === "archived")}
          >
            <option value="active">{t("libraryArchive.active")}</option>
            <option value="archived">{t("libraryArchive.archived")}</option>
          </select>
        </div>
      </div>
      {editing ? (
        <form
          className={styles.classEdit}
          onSubmit={(e) => {
            e.preventDefault();
            void rename(String(new FormData(e.currentTarget).get("title")));
          }}
        >
          <label>
            {zh ? "课堂名称" : "Classroom title"}
            <input
              autoFocus
              name="title"
              defaultValue={editing.title}
              required
              maxLength={256}
            />
          </label>
          <p>
            {editing.teaching_group_name} · Week {editing.week ?? "—"}
          </p>
          <Button type="submit" disabled={busy}>
            {zh ? "保存" : "Save"}
          </Button>
          <Button variant="secondary" onClick={() => setEditing(undefined)}>
            {zh ? "取消" : "Cancel"}
          </Button>
        </form>
      ) : null}
      {failed ? (
        <Notice tone="error" announce>
          {t("libraryArchive.failed")}{" "}
          <Button
            variant="quiet"
            onClick={() => setRevision((value) => value + 1)}
          >
            {t("common.retry")}
          </Button>
        </Notice>
      ) : null}
      {loading ? (
        <p role="status">{t("operator.template.loading")}</p>
      ) : items.length === 0 ? (
        <p>{t("operator.course.empty")}</p>
      ) : (
        <div className={styles.classScheduleScroll}>
          <table className={styles.classSchedule}>
            <thead>
              <tr>
                <th>{zh ? "周次" : "Week"}</th>
                <th>
                  {zh ? "课堂与教学内容" : "Classroom and teaching content"}
                </th>
                <th>{zh ? "操作" : "Actions"}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((session) => (
                <tr key={session.class_session_id}>
                  <td>
                    <strong>
                      {session.week == null
                        ? "—"
                        : String(session.week).padStart(2, "0")}
                    </strong>
                    <small>{zh ? "周次" : "Week"}</small>
                  </td>
                  <td>
                    <strong>{session.title}</strong>
                    <small>{session.teaching_group_name}</small>
                    <StatusBadge>{t(stateKeys[session.state])}</StatusBadge>
                    <div className={styles.classSummary}>
                      {session.preparation_summary?.deck_titles.join(" / ") ||
                        (zh ? "尚未导入课件" : "No deck imported")}
                    </div>
                    <div className={styles.classSummary}>
                      {session.preparation_summary?.activity_count ?? 0}{" "}
                      {zh ? "项活动" : "activities"} ·{" "}
                      {(session.preparation_summary?.activity_kinds ?? [])
                        .map(
                          (kind) =>
                            ({
                              exit_pulse: "Exit Pulse",
                              live_poll: zh ? "问卷 / 投票" : "Poll",
                              learning_signal: zh
                                ? "学习信号"
                                : "Learning signal",
                              networking: "Speed Networking",
                            })[kind],
                        )
                        .join(" · ") ||
                        (zh ? "尚未准备活动" : "No prepared activities")}
                    </div>
                  </td>
                  <td>
                    <div className={styles.classRowActions}>
                      <Button
                        variant="secondary"
                        disabled={busy || disabled}
                        aria-label={t("operator.course.selectClass", {
                          title: session.title,
                        })}
                        onClick={() => onSelect(session.class_session_id)}
                      >
                        {zh ? "去备课" : "Prepare"}
                      </Button>
                      <Button
                        variant="quiet"
                        disabled={
                          busy ||
                          disabled ||
                          archived ||
                          !["draft", "check_in_open"].includes(session.state)
                        }
                        onClick={() => setEditing(session)}
                      >
                        {zh ? "编辑" : "Edit"}
                      </Button>
                      <Button
                        variant="quiet"
                        disabled={
                          busy ||
                          disabled ||
                          (!archived &&
                            session.state !== "draft" &&
                            session.state !== "completed")
                        }
                        aria-label={t(
                          archived
                            ? "libraryArchive.restoreClass"
                            : "libraryArchive.archiveClass",
                          { title: session.title },
                        )}
                        onClick={() => void changeArchive(session)}
                      >
                        {t(
                          archived
                            ? "libraryArchive.restore"
                            : "libraryArchive.archive",
                        )}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
