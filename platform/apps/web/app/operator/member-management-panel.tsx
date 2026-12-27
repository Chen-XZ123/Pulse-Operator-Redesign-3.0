"use client";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";
import { useAuthenticationMethod } from "../_components/auth/session-panel";

import {
  ApiClientError,
  exportManagedRoster,
  listManagedMembers,
  importManagedProjectGroups,
  listMemberAudit,
  resetManagedMemberPassword,
  setManagedMemberState,
  updateManagedMember,
  type ManagedRosterMember,
  type MemberAuditList,
  type ManagedMemberCreateRequest,
} from "@classroom-tool/api-client";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useI18n, type MessageKey } from "../_components/i18n";
import { readSessionCsrfToken } from "../_components/auth/session-client";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { Button, Notice, StatusBadge, TaskCard } from "../_components/ui";
import { clientOptions } from "./operator-client";
import styles from "./member-management.module.css";
import { MemberPasswordDialog } from "./member-password-dialog";
import { canResetMemberPassword } from "./member-authentication";

import {
  previewProjectGroups,
  ProjectGroupFileError,
  type ProjectGroupPreviewRow,
} from "./project-group-import";

type Confirmation = {
  readonly member: ManagedRosterMember;
  readonly action: "remove" | "restore";
};
export function MemberManagementPanel({
  courseId,
  presentation,
  refreshToken,
  onJoinStudent,
  onCreateStudent,
}: {
  readonly courseId: string;
  readonly refreshToken?: number;
  readonly onJoinStudent?: (() => void) | undefined;
  readonly onCreateStudent?: (() => void) | undefined;
  readonly presentation?: "management" | "export";
}) {
  const writeLease = useSessionWriteLease();
  const authenticationMethod = useAuthenticationMethod();
  const schoolAuthentication =
    authenticationMethod === "iaaa" || authenticationMethod === "dual";

  const { t, locale, formatDateTime } = useI18n();
  const [members, setMembers] = useState<readonly ManagedRosterMember[]>([]);
  const [audit, setAudit] = useState<MemberAuditList["entries"]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("active");
  const [projectGroup, setProjectGroup] = useState("");
  const [exportConfirmed, setExportConfirmed] = useState(false);
  const [groupPreview, setGroupPreview] = useState<ProjectGroupPreviewRow[]>();
  const [message, setMessage] = useState<{ key: MessageKey; error: boolean }>();
  const [editor, setEditor] = useState<ManagedRosterMember>();
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const [passwordTarget, setPasswordTarget] = useState<ManagedRosterMember>();
  const epoch = useRef(0);
  const mounted = useRef(true);
  const pending = useRef<{ fingerprint: string; key: string } | undefined>(
    undefined,
  );
  const id = useId();
  const [unknown, setUnknown] = useState(false);
  const retry = useRef<(() => void) | undefined>(undefined);
  const opener = useRef<HTMLElement | null>(null);
  const blocked = busy || unknown;
  function returnFocus() {
    requestAnimationFrame(() => {
      const previous = opener.current;
      if (previous?.isConnected && previous.getClientRects().length)
        previous.focus();
      else document.getElementById(`${id}-members-search`)?.focus();
    });
  }

  const clearAccess = useCallback(() => {
    epoch.current++;
    setMembers([]);
    setAudit([]);
    setLoaded(false);
    setBusy(false);
    setQuery("");
    setFilter("active");
    setProjectGroup("");
    setExportConfirmed(false);
    setGroupPreview(undefined);
    setEditor(undefined);
    setConfirmation(undefined);
    setPasswordTarget(undefined);
    setMessage(undefined);
    pending.current = undefined;
    retry.current = undefined;
    setUnknown(false);
  }, []);
  const rejectAccess = useCallback(
    (error: unknown) => {
      if (
        error instanceof ApiClientError &&
        [401, 403, 404].includes(error.status)
      ) {
        clearAccess();
        return true;
      }
      return false;
    },
    [clearAccess],
  );
  const refresh = useCallback(async () => {
    const revision = ++epoch.current;
    try {
      const results = await Promise.allSettled([
        listManagedMembers(courseId, clientOptions),
        listMemberAudit(courseId, clientOptions),
      ]);
      if (revision !== epoch.current || !mounted.current) return;
      // A faster dependency error must not hide the other read's denial.
      for (const result of results) {
        if (
          result.status === "rejected" &&
          result.reason instanceof ApiClientError &&
          [401, 403, 404].includes(result.reason.status)
        )
          throw result.reason;
      }
      const [list, history] = results;
      if (list.status === "rejected") throw list.reason;
      if (history.status === "rejected") throw history.reason;
      setGroupPreview(undefined);
      setMembers(list.value.members);
      setAudit(history.value.entries);
      setLoaded(true);
    } catch (error) {
      if (revision !== epoch.current || !mounted.current) return;
      rejectAccess(error);
      setMessage({ key: "operator.members.loadFailed", error: true });
    }
  }, [courseId, rejectAccess]);
  useEffect(() => {
    mounted.current = true;
    void refresh();
    const unsubscribe = subscribeSessionBoundary(clearAccess);
    return () => {
      mounted.current = false;
      epoch.current++;
      unsubscribe();
    };
  }, [refresh, clearAccess]);

  const appliedRefreshToken = useRef(0);
  useEffect(() => {
    // A sibling enrollment must not invalidate an in-flight member command's
    // response epoch or discard its unknown-result recovery state.
    if (
      refreshToken !== undefined &&
      refreshToken !== appliedRefreshToken.current &&
      !busy &&
      !unknown
    ) {
      appliedRefreshToken.current = refreshToken;
      void refresh();
    }
  }, [refreshToken, refresh, busy, unknown]);

  async function exportRoster(format: "csv" | "xlsx") {
    if (busy || !exportConfirmed) return;
    const revision = epoch.current;
    const fingerprint = `roster-export:${format}`;
    if (pending.current?.fingerprint !== fingerprint)
      pending.current = { fingerprint, key: crypto.randomUUID() };
    setBusy(true);
    setMessage(undefined);
    try {
      const blob = await exportManagedRoster(
        courseId,
        format,
        readSessionCsrfToken(writeLease),
        pending.current.key,
        clientOptions,
      );
      if (!mounted.current || revision !== epoch.current) return;
      pending.current = undefined;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `classroom-roster.${format}`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      if (!mounted.current || revision !== epoch.current) return;
      rejectAccess(error);
      setMessage({ key: "operator.members.failed", error: true });
    } finally {
      if (mounted.current && revision === epoch.current) setBusy(false);
    }
  }
  async function command(
    fingerprint: string,
    run: (csrf: string, key: string) => Promise<unknown>,
  ) {
    if (busy || (unknown && pending.current?.fingerprint !== fingerprint))
      return;
    const revision = epoch.current;
    if (pending.current?.fingerprint !== fingerprint)
      pending.current = { fingerprint, key: crypto.randomUUID() };
    retry.current = () => {
      void command(fingerprint, run);
    };
    let sent = false;
    setBusy(true);
    setMessage(undefined);
    try {
      const csrf = readSessionCsrfToken(writeLease);
      sent = true;
      await run(csrf, pending.current.key);
      if (!mounted.current || revision !== epoch.current) return;
      pending.current = undefined;
      retry.current = undefined;
      setUnknown(false);
      returnFocus();
      setEditor(undefined);
      setConfirmation(undefined);
      setPasswordTarget(undefined);
      setMessage({ key: "operator.members.saved", error: false });
      setBusy(false);
      await refresh();
      returnFocus();
    } catch (error) {
      if (!mounted.current || revision !== epoch.current) return;
      if (rejectAccess(error)) {
        setMessage({ key: "operator.members.failed", error: true });
        return;
      }
      const uncertain =
        sent && (!(error instanceof ApiClientError) || error.status >= 500);
      setUnknown(uncertain);
      if (!uncertain) {
        pending.current = undefined;
        retry.current = undefined;
      }
      const code = error instanceof ApiClientError ? error.code : undefined;
      setMessage({
        key:
          code === "member_conflict"
            ? schoolAuthentication
              ? "operator.members.schoolConflict"
              : "operator.members.conflict"
            : code === "stale_version"
              ? "operator.members.stale"
              : "operator.members.failed",
        error: true,
      });
      if (code === "stale_version") {
        pending.current = undefined;
        setEditor(undefined);
        setConfirmation(undefined);
        setPasswordTarget(undefined);
        setBusy(false);
        await refresh();
      }
    } finally {
      if (mounted.current && revision === epoch.current) setBusy(false);
    }
  }
  async function loadProjectGroups(file: File | undefined) {
    if (!file || busy || !loaded) return;
    const revision = epoch.current;
    setBusy(true);
    setGroupPreview(undefined);
    setMessage(undefined);
    try {
      if (file.size > 1_048_576) throw new ProjectGroupFileError("size");
      const text = await file.text();
      if (!mounted.current || revision !== epoch.current) return;
      setGroupPreview(previewProjectGroups(text, members));
    } catch (error) {
      if (!mounted.current || revision !== epoch.current) return;
      const reason =
        error instanceof ProjectGroupFileError ? error.reason : "format";
      setMessage({ key: `operator.members.import_${reason}`, error: true });
    } finally {
      if (mounted.current && revision === epoch.current) setBusy(false);
    }
  }
  function saveProjectGroups() {
    if (!groupPreview) return;
    const body = {
      rows: groupPreview.map(({ student_number, project_group, version }) => ({
        student_number,
        project_group,
        version,
      })),
    };
    void command(`groups:${JSON.stringify(body)}`, (csrf, key) =>
      importManagedProjectGroups(courseId, body, csrf, key, clientOptions),
    );
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const profile: ManagedMemberCreateRequest = {
      student_number: String(data.get("student_number") ?? "").trim(),
      real_name: String(data.get("real_name") ?? "").trim(),
      major: String(data.get("major") ?? "").trim(),
      education_level: String(data.get("education_level") ?? "").trim(),
    };
    if (editor) {
      const { student_number: _studentNumber, ...fields } = profile;
      const body = { ...fields, version: editor.version };
      void command(
        `update:${editor.roster_member_id}:${JSON.stringify(body)}`,
        (csrf, key) =>
          updateManagedMember(
            courseId,
            editor.roster_member_id,
            body,
            csrf,
            key,
            clientOptions,
          ),
      );
    }
  }
  function confirm() {
    if (!confirmation) return;
    const { member, action } = confirmation;
    void command(
      `${action}:${member.roster_member_id}:${member.version}`,
      (csrf, key) =>
        setManagedMemberState(
          courseId,
          member.roster_member_id,
          {
            version: member.version,
            state: action === "restore" ? "active" : "inactive",
          },
          csrf,
          key,
          clientOptions,
        ),
    );
  }
  function saveTemporaryPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !passwordTarget ||
      !canResetMemberPassword(authenticationMethod, passwordTarget)
    )
      return;
    const member = passwordTarget;
    const body = {
      version: member.version,
      temporary_password: String(
        new FormData(event.currentTarget).get("temporary_password") ?? "",
      ),
    };
    void command(
      `reset:${member.roster_member_id}:${JSON.stringify(body)}`,
      (csrf, key) =>
        resetManagedMemberPassword(
          courseId,
          member.roster_member_id,
          body,
          csrf,
          key,
          clientOptions,
        ),
    );
  }
  const shown = members.filter((member) => {
    if (projectGroup && member.project_group !== projectGroup) return false;
    const matches = [
      member.student_number,
      member.real_name,
      member.major,
      member.project_group,
    ]
      .join(" ")
      .toLocaleLowerCase()
      .includes(query.trim().toLocaleLowerCase());
    return (
      matches &&
      (filter === "all" ||
        filter === member.state ||
        (filter === "not_activated" &&
          member.activation_status === "not_activated"))
    );
  });
  return (
    <div className={styles.panel} data-presentation={presentation}>
      <TaskCard
        title={
          presentation === "export"
            ? locale === "zh-CN"
              ? "班级名单导出"
              : "Export class roster"
            : t("operator.members.title")
        }
      >
        <div
          hidden={Boolean(editor || confirmation) || presentation === "export"}
        >
          <p>
            {t(
              authenticationMethod === "dual"
                ? "operator.members.dualHint"
                : schoolAuthentication
                  ? "operator.members.schoolHint"
                  : "operator.members.hint",
            )}
          </p>
          <div className={styles.toolbar}>
            <label>
              {t("operator.members.search")}
              <input
                id={`${id}-members-search`}
                onChange={(event) => setQuery(event.target.value)}
                type="search"
                value={query}
              />
            </label>
            <label>
              {t("operator.members.filter")}
              <select
                onChange={(event) => setFilter(event.target.value)}
                value={filter}
              >
                {(["all", "active", "inactive", "not_activated"] as const).map(
                  (value) => (
                    <option key={value} value={value}>
                      {t(
                        authenticationMethod === "iaaa" &&
                          value === "not_activated"
                          ? "operator.members.schoolNotActivated"
                          : `operator.members.${value}`,
                      )}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label>
              {t("operator.members.projectGroup")}
              <select
                value={projectGroup}
                onChange={(event) => setProjectGroup(event.target.value)}
              >
                <option value="">{t("operator.members.allClasses")}</option>
                {[
                  ...new Set(
                    members
                      .map((member) => member.project_group)
                      .filter(Boolean),
                  ),
                ]
                  .sort()
                  .map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
              </select>
            </label>
            {onJoinStudent ? (
              <Button disabled={blocked || !loaded} onClick={onJoinStudent}>
                {locale === "zh-CN" ? "补选加入" : "Add existing student"}
              </Button>
            ) : null}
            {onCreateStudent ? (
              <Button
                disabled={blocked || !loaded}
                variant="secondary"
                onClick={onCreateStudent}
              >
                {locale === "zh-CN" ? "新建学生" : "New student"}
              </Button>
            ) : null}
            <Button
              disabled={blocked}
              onClick={() => void refresh()}
              variant="secondary"
            >
              {t("common.refresh")}
            </Button>
          </div>
        </div>
        <div
          hidden={
            Boolean(editor || confirmation) || presentation === "management"
          }
        >
          <div className={styles.toolbar}>
            <label>
              <input
                type="checkbox"
                checked={exportConfirmed}
                onChange={(event) => setExportConfirmed(event.target.checked)}
              />
              {t("operator.members.exportConfirm")}
            </label>
            <Button
              disabled={blocked || !loaded || !exportConfirmed}
              onClick={() => void exportRoster("csv")}
              variant="secondary"
            >
              {t("operator.members.exportCsv")}
            </Button>
            <Button
              disabled={blocked || !loaded || !exportConfirmed}
              onClick={() => void exportRoster("xlsx")}
              variant="secondary"
            >
              {t("operator.members.exportXlsx")}
            </Button>
          </div>
          <p>{t("operator.members.exportHint")}</p>
          {presentation === "export" ? (
            <Button
              disabled={blocked}
              onClick={() => void refresh()}
              variant="secondary"
            >
              {t("common.refresh")}
            </Button>
          ) : null}
        </div>
        <details
          hidden={Boolean(editor || confirmation) || presentation === "export"}
        >
          <summary>{t("operator.members.importTitle")}</summary>
          <p>{t("operator.members.importHint")}</p>
          <p>
            <a
              download="project-groups.csv"
              href="data:text/csv;charset=utf-8,%EF%BB%BF%E5%AD%A6%E5%8F%B7%2CProject%20group%0D%0A"
            >
              {t("operator.members.importTemplate")}
            </a>
          </p>
          <label>
            {t("operator.members.importFile")}
            <input
              type="file"
              accept=".csv,text/csv"
              disabled={blocked || !loaded}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                void loadProjectGroups(file);
              }}
            />
          </label>
          {groupPreview ? (
            <>
              <p role="status">
                {t("operator.members.importPreview", {
                  count: groupPreview.length,
                })}
              </p>
              <div
                className={styles.tableRegion}
                tabIndex={0}
                role="region"
                aria-label={t("operator.members.importTitle")}
              >
                <table>
                  <caption>{t("operator.members.importTitle")}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t("operator.members.studentNumber")}</th>
                      <th scope="col">{t("operator.members.realName")}</th>
                      <th scope="col">{t("operator.members.importBefore")}</th>
                      <th scope="col">{t("operator.members.importAfter")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groupPreview.map((row) => (
                      <tr key={row.student_number}>
                        <th scope="row">{row.student_number}</th>
                        <td>{row.realName}</td>
                        <td>{row.previousGroup || "—"}</td>
                        <td>
                          {row.project_group ||
                            t("operator.members.importClear")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className={styles.actions}>
                <Button
                  disabled={blocked}
                  onClick={() => setGroupPreview(undefined)}
                  variant="secondary"
                >
                  {t("common.cancel")}
                </Button>
                <Button
                  pending={busy}
                  pendingLabel={t("common.working")}
                  onClick={saveProjectGroups}
                >
                  {t("operator.members.importConfirm")}
                </Button>
              </div>
            </>
          ) : null}
        </details>
        {message ? (
          <Notice transient tone={message.error ? "error" : "success"}>
            {t(message.key)}
          </Notice>
        ) : null}
        {unknown ? (
          <Notice tone="error">
            {locale === "zh-CN"
              ? "提交结果尚未确认。已保留原操作，请核对并重试。"
              : "The result is unknown. The original command is retained."}
            <Button disabled={busy} onClick={() => retry.current?.()}>
              {locale === "zh-CN" ? "核对并重试" : "Check and retry"}
            </Button>
          </Notice>
        ) : null}
        {!loaded ? (
          <p role="status">{t("operator.members.loading")}</p>
        ) : (
          <div
            hidden={
              Boolean(editor || confirmation) || presentation === "export"
            }
          >
            <p role="status">
              {t("operator.members.count", {
                shown: shown.length,
                total: members.length,
                active: members.filter((member) => member.state === "active")
                  .length,
              })}
            </p>
            <div
              className={styles.tableRegion}
              tabIndex={0}
              role="region"
              aria-label={t("operator.members.title")}
            >
              <table>
                <caption className={styles.caption}>
                  {t("operator.members.title")}
                </caption>
                <thead>
                  <tr>
                    {(
                      [
                        "studentNumber",
                        "realName",
                        "major",
                        "projectGroup",
                        "teachingGroup",
                        "activation",
                        "state",
                        "lastLogin",
                        "actions",
                      ] as const
                    ).map((key) => (
                      <th key={key} scope="col">
                        {key === "teachingGroup"
                          ? locale === "zh-CN"
                            ? "教学班"
                            : "Teaching group"
                          : t(
                              authenticationMethod === "iaaa" &&
                                key === "activation"
                                ? "operator.members.schoolActivation"
                                : `operator.members.${key}`,
                            )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((member) => (
                    <tr key={member.roster_member_id}>
                      <th
                        scope="row"
                        data-label={t("operator.members.studentNumber")}
                      >
                        {member.student_number}
                      </th>
                      <td data-label={t("operator.members.realName")}>
                        {member.real_name}
                      </td>
                      <td
                        data-label={
                          locale === "zh-CN"
                            ? "专业 · 本／研"
                            : "Major · education"
                        }
                      >
                        {member.major || "—"}
                        <div className={styles.secondary}>
                          {member.education_level || "—"}
                        </div>
                      </td>
                      <td
                        data-label={
                          locale === "zh-CN"
                            ? "历史分组备注"
                            : "Historical group note"
                        }
                      >
                        {member.project_group || "—"}
                      </td>
                      <td
                        data-label={
                          locale === "zh-CN" ? "教学班" : "Teaching group"
                        }
                      >
                        {member.teaching_group_name || "—"}
                      </td>
                      <td
                        data-label={
                          locale === "zh-CN" ? "账号状态" : "Account status"
                        }
                      >
                        {authenticationMethod === "dual" ? (
                          <>
                            <div>
                              {t("operator.members.platformPassword")}:{" "}
                              {t(
                                `operator.members.password_${member.password_status ?? "unavailable"}`,
                              )}
                            </div>
                            <div>
                              {t("operator.members.schoolActivation")}:{" "}
                              {t(
                                `operator.members.school_${member.school_status ?? "unregistered"}`,
                              )}
                            </div>
                          </>
                        ) : (
                          t(
                            schoolAuthentication
                              ? member.activation_status === "active"
                                ? "operator.members.schoolActivated"
                                : "operator.members.schoolNotActivated"
                              : `operator.members.activation_${member.activation_status}`,
                          )
                        )}
                      </td>
                      <td data-label={t("operator.members.state")}>
                        <StatusBadge
                          tone={member.state === "active" ? "success" : "info"}
                        >
                          {t(`operator.members.${member.state}`)}
                        </StatusBadge>
                      </td>
                      <td data-label={t("operator.members.lastLogin")}>
                        {member.last_login_at
                          ? formatDateTime(member.last_login_at)
                          : t("operator.members.neverLogin")}
                      </td>
                      <td data-label={t("operator.members.actions")}>
                        <div className={styles.actions}>
                          <Button
                            aria-label={t("operator.members.editPerson", {
                              name: member.real_name,
                            })}
                            disabled={blocked}
                            onClick={(event) => {
                              opener.current = event.currentTarget;
                              setEditor(member);
                            }}
                            variant="quiet"
                          >
                            {t("operator.members.edit")}
                          </Button>
                          <Button
                            aria-label={t("operator.members.statePerson", {
                              name: member.real_name,
                            })}
                            disabled={blocked}
                            onClick={(event) => {
                              opener.current = event.currentTarget;
                              setConfirmation({
                                member,
                                action:
                                  member.state === "active"
                                    ? "remove"
                                    : "restore",
                              });
                            }}
                            variant="quiet"
                          >
                            {t(
                              member.state === "active"
                                ? "operator.members.remove"
                                : "operator.members.restore",
                            )}
                          </Button>
                          {canResetMemberPassword(
                            authenticationMethod,
                            member,
                          ) ? (
                            <Button
                              aria-label={t("operator.members.resetPerson", {
                                name: member.real_name,
                              })}
                              disabled={blocked}
                              onClick={() => setPasswordTarget(member)}
                              variant="quiet"
                            >
                              {t("operator.members.reset")}
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {shown.length === 0 ? <p>{t("operator.members.empty")}</p> : null}
          </div>
        )}
        <details
          hidden={Boolean(editor || confirmation) || presentation === "export"}
        >
          <summary>{t("operator.members.audit")}</summary>
          <p>{t("operator.members.auditHint")}</p>
          <ol className={styles.audit}>
            {audit.map((entry) => (
              <li key={entry.audit_id}>
                <time dateTime={entry.created_at}>
                  {formatDateTime(entry.created_at)}
                </time>{" "}
                · {t(`operator.members.audit_${entry.action}`)} ·{" "}
                {entry.student_number} {entry.real_name}
              </li>
            ))}
          </ol>
        </details>
        {editor ? (
          <MemberEditor
            key={`${editor.roster_member_id}:${editor.version}`}
            id={id}
            editor={editor}
            message={message?.error ? message.key : undefined}
            busy={blocked}
            onCancel={() => {
              setEditor(undefined);
              pending.current = undefined;
              returnFocus();
            }}
            onSave={save}
          />
        ) : null}
        {passwordTarget &&
        canResetMemberPassword(authenticationMethod, passwordTarget) ? (
          <MemberPasswordDialog
            key={`${passwordTarget.roster_member_id}:${passwordTarget.version}`}
            member={passwordTarget}
            busy={busy}
            unknown={unknown}
            error={message?.error ? message.key : undefined}
            onCancel={() => {
              setPasswordTarget(undefined);
              if (!unknown) {
                pending.current = undefined;
                retry.current = undefined;
              }
            }}
            onRetry={() => retry.current?.()}
            onSave={saveTemporaryPassword}
          />
        ) : null}
        {confirmation ? (
          <section
            className={styles.form}
            aria-labelledby={`${id}-confirm-title`}
          >
            <h3
              id={`${id}-confirm-title`}
              tabIndex={-1}
              ref={(element) => {
                element?.focus();
              }}
            >
              {t("operator.members.confirmTitle")}
            </h3>
            <p>
              {t(`operator.members.confirm_${confirmation.action}`, {
                name: confirmation.member.real_name,
                number: confirmation.member.student_number,
              })}
            </p>
            <p>
              {locale === "zh-CN"
                ? confirmation.action === "restore"
                  ? "恢复会沿用原课程资料、教学班和历史记录。"
                  : (confirmation.member.active_course_count ?? 1) <= 1
                    ? "这是该学生最后一门有效课程。移出后将暂不能通过平台密码或学校认证登录，账号和教学历史保留。"
                    : "仅移出当前课程，其他有效课程与登录资格保留，账号和教学历史保留。"
                : "Course removal preserves the account and history. Sign-in requires another active course. Restore keeps the original profile and teaching group."}
            </p>
            <div className={styles.actions}>
              <Button
                disabled={blocked}
                variant="secondary"
                onClick={() => {
                  setConfirmation(undefined);
                  returnFocus();
                }}
              >
                {t("common.cancel")}
              </Button>
              <Button
                disabled={unknown}
                pending={busy}
                pendingLabel={t("common.working")}
                onClick={confirm}
                variant={
                  confirmation.action === "remove" ? "destructive" : "primary"
                }
              >
                {t(
                  confirmation.action === "restore"
                    ? "operator.members.restore"
                    : "operator.members.remove",
                )}
              </Button>
            </div>
          </section>
        ) : null}
      </TaskCard>
    </div>
  );
}

function MemberEditor({
  id,
  editor,
  message,
  busy,
  onCancel,
  onSave,
}: {
  readonly id: string;
  readonly editor: ManagedRosterMember;
  readonly message: MessageKey | undefined;
  readonly busy: boolean;
  readonly onCancel: () => void;
  readonly onSave: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const { t, locale } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <section aria-labelledby={`${id}-editor-title`}>
      <h3 ref={heading} tabIndex={-1} id={`${id}-editor-title`}>
        {t("operator.members.edit")}
      </h3>
      <p>
        {locale === "zh-CN"
          ? "正式姓名、学号与历史分组备注只读；专业和本／研只修改当前课程。"
          : "Name, student number and historical group note are read only. Profile changes apply to this course."}
      </p>
      {message ? <Notice tone="error">{t(message)}</Notice> : null}
      <form onSubmit={onSave} className={styles.form}>
        <fieldset disabled={busy} className={styles.form}>
          <legend>
            {locale === "zh-CN" ? "当前课程资料" : "Course profile"}
          </legend>
          {(
            [
              ["student_number", "studentNumber"],
              ["real_name", "realName"],
              ["major", "major"],
              ["education_level", "educationLevel"],
              ["project_group", "projectGroup"],
            ] as const
          ).map(([field, label]) => (
            <label key={field} htmlFor={`${id}-${field}`}>
              {t(`operator.members.${label}`)}
              <input
                id={`${id}-${field}`}
                name={field}
                defaultValue={editor[field]}
                autoComplete="off"
                readOnly={
                  field === "student_number" ||
                  field === "real_name" ||
                  field === "project_group"
                }
                maxLength={
                  field === "student_number"
                    ? 128
                    : field === "education_level"
                      ? 32
                      : 256
                }
              />
            </label>
          ))}
        </fieldset>
        <div className={styles.actions}>
          <Button disabled={busy} onClick={onCancel} variant="secondary">
            {t("common.cancel")}
          </Button>
          <Button disabled={busy} type="submit">
            {t("operator.members.save")}
          </Button>
        </div>
      </form>
    </section>
  );
}
