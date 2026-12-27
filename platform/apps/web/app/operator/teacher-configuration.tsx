"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { getStudentDirectoryContext } from "@classroom-tool/api-client";
import { clientOptions } from "./operator-client";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { useI18n } from "../_components/i18n";
import { ProjectGroupsPresentationContext } from "../_components/project-groups/project-groups";
import styles from "./teacher-configuration.module.css";

type Entry =
  | "create"
  | "history"
  | "directory"
  | "members"
  | "groups"
  | "moderators"
  | "export";

export function TeacherConfiguration({
  tab,
  visible,
  directoryEnabled,
  create,
  history,
  members,
  groups,
  moderators,
  exportAvailable,
  groupsAvailable,
  courseAvailable,
  feedback,
  feedbackIsError,
  historyNeedsAttention,
}: {
  readonly tab: "classes" | "members";
  readonly visible: boolean;
  readonly directoryEnabled: boolean;
  readonly create: ReactNode;
  readonly history: (visible: boolean) => ReactNode;
  readonly members: (
    presentation: "management" | "export",
    scope: "course" | "directory",
    onScopeChange: (scope: "course" | "directory") => void,
  ) => ReactNode;
  readonly groups: ReactNode;
  readonly moderators: ReactNode;
  readonly exportAvailable: boolean;
  readonly groupsAvailable: boolean;
  readonly courseAvailable: boolean;
  readonly feedback?: ReactNode;
  readonly feedbackIsError?: boolean;
  readonly historyNeedsAttention?: boolean;
}) {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  const [directoryAccess, setDirectoryAccess] = useState<boolean>();
  const [capabilityAttempt, setCapabilityAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setDirectoryAccess(undefined);
    if (directoryEnabled)
      void getStudentDirectoryContext(clientOptions)
        .then((value) => {
          if (alive) setDirectoryAccess(value.can_manage_students);
        })
        .catch(() => {
          if (alive) setDirectoryAccess(undefined);
        });
    const unsubscribe = subscribeSessionBoundary(() => {
      if (alive) setDirectoryAccess(false);
    });
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [directoryEnabled, capabilityAttempt]);
  const [active, setActive] = useState<Entry>();
  const [visited, setVisited] = useState<ReadonlySet<Entry>>(new Set());
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const labels: Record<Entry, string> = {
    create: zh ? "创建新的课堂" : "Create a new class",
    history: zh ? "编辑历史课堂" : "Edit class history",
    directory: zh ? "全局学生名单" : "Student directory",
    members: zh ? "班级成员管理" : "Class members",
    groups: zh ? "项目小组管理" : "Project groups",
    moderators: zh ? "Moderator管理" : "Moderator management",
    export: zh ? "班级名单导出" : "Export class roster",
  };

  const descriptions: Record<Entry, string> = {
    create: zh ? "按教学班安排课堂" : "Schedule a class for a teaching group",
    history: zh ? "查看与调整历史课堂" : "Review and update class history",
    members: zh
      ? "当前课程 · 补选加入、退选移出、恢复成员"
      : "Current course · join, remove and restore students",
    directory: zh
      ? "跨课程建档 · 新建时可多选课程"
      : "Create student identities and assign courses",
    groups: zh
      ? "管理当前课程的项目小组与成员"
      : "Manage project teams and members",
    moderators: zh ? "管理当前课程的 Moderator" : "Manage course moderators",
    export: zh
      ? "导出当前课程的班级名单"
      : "Download the current course roster",
  };
  useEffect(() => {
    setActive(undefined);
  }, [tab, visible]);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (active && visible) {
      if (!element.open) element.showModal();
      element.querySelector<HTMLElement>("[data-modal-heading]")?.focus();
    } else if (element.open) {
      element.close();
      const target = opener.current;
      if (target?.isConnected && target.getClientRects().length) target.focus();
    }
  }, [active, visible]);

  useEffect(() => {
    const element = dialog.current;
    if (
      !element?.open ||
      !feedbackIsError ||
      (active !== "create" && active !== "history")
    )
      return;
    element
      .querySelector<HTMLElement>("[data-config-feedback]")
      ?.focus({ preventScroll: true });
    element.scrollTop = 0;
  }, [active, visible, feedbackIsError]);

  function open(entry: Entry, button: HTMLButtonElement) {
    opener.current = button;
    setVisited((current) => new Set([...current, entry]));
    setActive(entry);
  }

  const entries: readonly Entry[] =
    tab === "classes"
      ? ["create", "history"]
      : [
          "members",
          ...(directoryAccess ? ["directory" as const] : []),
          "groups",
          "moderators",
          "export",
        ];
  return (
    <div className={styles.configuration}>
      <h2 id="teacher-configuration-heading" tabIndex={-1}>
        {tab === "classes"
          ? zh
            ? "课堂安排"
            : "Class schedule"
          : zh
            ? "学生管理"
            : "Student management"}
      </h2>
      <div className={styles.entries}>
        {entries.map((entry) => (
          <button
            className={styles.entry}
            type="button"
            key={entry}
            disabled={
              (entry !== "directory" && !courseAvailable) ||
              (entry === "export" && !exportAvailable) ||
              (entry === "groups" && !groupsAvailable)
            }
            aria-label={labels[entry]}
            aria-describedby={`teacher-entry-${entry}-description`}
            aria-haspopup="dialog"
            onClick={(event) => open(entry, event.currentTarget)}
          >
            <EntryIcon entry={entry} />
            <span className={styles.entryCopy}>
              <strong>{labels[entry]}</strong>
              <span id={`teacher-entry-${entry}-description`}>
                {descriptions[entry]}
              </span>
            </span>
            <span className={styles.chevron} aria-hidden="true">
              ›
            </span>
          </button>
        ))}
      </div>
      {tab === "members" &&
      directoryEnabled &&
      directoryAccess === undefined ? (
        <p role="status">
          {zh
            ? "全局名单权限暂未确认。"
            : "Directory permission is not confirmed."}{" "}
          <button
            type="button"
            onClick={() => setCapabilityAttempt((value) => value + 1)}
          >
            {zh ? "重试" : "Retry"}
          </button>
        </p>
      ) : null}
      {historyNeedsAttention ? (
        <p role="status">
          {zh
            ? "历史课堂有未保存或未确认的操作，可重新打开继续处理。"
            : "History classroom changes need attention. Reopen to continue."}
        </p>
      ) : null}
      <dialog
        ref={dialog}
        className={styles.dialog}
        data-compact={active === "create"}
        aria-labelledby="teacher-configuration-modal-heading"
        onCancel={(event) => {
          if (event.target !== event.currentTarget) return;
          event.preventDefault();
          setActive(undefined);
        }}
        onClose={(event) => {
          if (event.target !== event.currentTarget || event.currentTarget.open)
            return;
          setActive(undefined);
        }}
      >
        <header className={styles.header}>
          <h2
            id="teacher-configuration-modal-heading"
            tabIndex={-1}
            data-modal-heading
          >
            {active ? labels[active] : ""}
          </h2>
          <button
            className={styles.close}
            type="button"
            onClick={() => setActive(undefined)}
            aria-label={zh ? "关闭窗口" : "Close window"}
          >
            <span aria-hidden="true">×</span>
          </button>
        </header>
        <div className={styles.body}>
          <div
            data-config-feedback
            tabIndex={-1}
            hidden={active !== "create" && active !== "history"}
          >
            {feedback}
          </div>
          {/* Keep visited owners mounted so closing the layout does not discard drafts or pending commands. */}
          <div hidden={active !== "create"}>
            {visited.has("create") ? create : null}
          </div>
          <div hidden={active !== "history"}>
            {visited.has("history")
              ? history(active === "history" && visible)
              : null}
          </div>
          <div
            hidden={
              active !== "members" &&
              active !== "directory" &&
              active !== "export"
            }
          >
            {visited.has("members") ||
            visited.has("directory") ||
            visited.has("export")
              ? members(
                  active === "export" ? "export" : "management",
                  active === "directory" ? "directory" : "course",
                  (scope) => {
                    setVisited(
                      (current) =>
                        new Set([
                          ...current,
                          scope === "directory" ? "directory" : "members",
                        ]),
                    );
                    setActive(scope === "directory" ? "directory" : "members");
                  },
                )
              : null}
          </div>
          <div hidden={active !== "groups"}>
            <ProjectGroupsPresentationContext
              value={active === "groups" && visible}
            >
              {visited.has("groups") ? groups : null}
            </ProjectGroupsPresentationContext>
          </div>
          <div hidden={active !== "moderators"}>
            {visited.has("moderators") ? moderators : null}
          </div>
        </div>
      </dialog>
    </div>
  );
}

function EntryIcon({ entry }: { readonly entry: Entry }) {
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
      {entry === "create" ? (
        <path d="M12 5v14M5 12h14" />
      ) : entry === "history" ? (
        <>
          <path d="M14 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9" />
          <path d="m12 12 7-7a2.1 2.1 0 0 0-3-3l-7 7-1 4 4-1Z" />
        </>
      ) : entry === "groups" ? (
        <>
          <circle cx="9" cy="7" r="3" />
          <path d="M3 21v-3a6 6 0 0 1 12 0v3M17 4a3 3 0 0 1 0 6M21 21v-3a6 6 0 0 0-4-5" />
        </>
      ) : entry === "directory" ? (
        <>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <path d="M3 9h18M3 15h18" />
        </>
      ) : entry === "export" ? (
        <>
          <path d="M6 3h8l4 4v14H6V3ZM14 3v5h4M9 12h6M9 16h6" />
        </>
      ) : (
        <>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 9h18M9 9v11" />
        </>
      )}
    </svg>
  );
}
