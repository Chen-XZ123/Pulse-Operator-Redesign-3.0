"use client";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import {
  ApiClientError,
  createRosterReportExport,
  listRosterReportExports,
  listRosterReports,
  queryRosterReport,
  type RosterReportSummary,
  type RosterReportPage,
  type RosterReportExportAttempt,
} from "@classroom-tool/api-client";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { readSessionCsrfToken } from "../_components/auth/session-client";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { useI18n, type MessageKey } from "../_components/i18n";
import { Button, Notice, StatusBadge } from "../_components/ui";
import { clientOptions, downloadExitPulseExport } from "./operator-client";
import styles from "./roster-reports.module.css";

const pageSize = 50;
const dateTimeOptions: Intl.DateTimeFormatOptions = {
  dateStyle: "short",
  timeStyle: "medium",
};

export function RosterReportsPanel({
  courseId,
}: {
  readonly courseId: string;
}) {
  const writeLease = useSessionWriteLease();

  const { t, locale, formatDateTime, formatNumber } = useI18n();
  const zh = locale === "zh-CN";
  const [reportSessionId, setReportSessionId] = useState("");
  const [reportKind, setReportKind] =
    useState<RosterReportSummary["report_kind"]>("attendance");
  const [reports, setReports] = useState<readonly RosterReportSummary[]>([]);
  const [reportId, setReportId] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [studentNumber, setStudentNumber] = useState("");
  const [queriedNumber, setQueriedNumber] = useState("");
  const [page, setPage] = useState<RosterReportPage>();
  const [attempts, setAttempts] = useState<
    readonly RosterReportExportAttempt[]
  >([]);
  const [format, setFormat] = useState<"csv" | "xlsx">("xlsx");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ key: MessageKey; error: boolean }>();
  const mounted = useRef(true);
  const epoch = useRef(0);
  const locked = useRef(false);
  const pendingExport = useRef<
    { fingerprint: string; key: string } | undefined
  >(undefined);
  const id = useId();
  const currentReport = reports.find((report) => report.report_id === reportId);
  const reportSessions = [
    ...new Map(
      reports.map((report) => [report.class_session_id, report.session_title]),
    ).entries(),
  ];
  const filteredReports = reports.filter(
    (report) =>
      report.class_session_id === reportSessionId &&
      report.report_kind === reportKind,
  );
  useEffect(() => {
    if (currentReport) {
      setReportSessionId(currentReport.class_session_id);
      setReportKind(currentReport.report_kind);
    }
  }, [currentReport]);

  const clearAccess = useCallback(() => {
    epoch.current++;
    setReports([]);
    setReportSessionId("");
    setReportKind("attendance");
    setReportId("");
    setLoaded(false);
    setPage(undefined);
    setAttempts([]);
    setConfirmed(false);
    setStudentNumber("");
    setQueriedNumber("");
    setMessage(undefined);
    setBusy(false);
    locked.current = false;
    pendingExport.current = undefined;
  }, []);
  const rejectAccess = useCallback(
    (error: unknown) => {
      if (
        error instanceof ApiClientError &&
        (error.status === 401 || error.status === 403)
      ) {
        clearAccess();
        return true;
      }
      return false;
    },
    [clearAccess],
  );
  const refresh = useCallback(async () => {
    const revision = epoch.current;
    try {
      const list = await listRosterReports(courseId, clientOptions);
      if (!mounted.current || revision !== epoch.current) return;
      setReports(list.reports);
      setReportId((current) =>
        list.reports.some((report) => report.report_id === current)
          ? current
          : (list.reports[0]?.report_id ?? ""),
      );
      setLoaded(true);
    } catch (error) {
      if (!mounted.current || revision !== epoch.current) return;
      rejectAccess(error);
      setMessage({ key: "operator.reports.loadFailed", error: true });
    }
  }, [courseId, rejectAccess]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const unsubscribe = subscribeSessionBoundary(clearAccess);
    return () => {
      mounted.current = false;
      epoch.current += 1;
      unsubscribe();
    };
  }, [refresh, clearAccess]);

  const refreshAttempts = useCallback(async () => {
    if (!reportId) return;
    const revision = epoch.current;
    try {
      const result = await listRosterReportExports(
        courseId,
        reportId,
        clientOptions,
      );
      if (mounted.current && revision === epoch.current)
        setAttempts(result.attempts);
    } catch (error) {
      if (!mounted.current || revision !== epoch.current) return;
      rejectAccess(error);
      setMessage({ key: "operator.reports.loadFailed", error: true });
    }
  }, [courseId, reportId, rejectAccess]);

  useEffect(() => {
    void refreshAttempts();
  }, [refreshAttempts]);
  const hasPending = attempts.some((attempt) => attempt.status === "pending");
  useEffect(() => {
    if (!hasPending) return;
    // A bounded refresh window; the refresh button remains available afterwards.
    let remaining = 30;
    const timer = window.setInterval(() => {
      if (remaining-- <= 0) {
        window.clearInterval(timer);
        return;
      }
      void refreshAttempts();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [hasPending, refreshAttempts]);

  function chooseReport(value: string) {
    epoch.current += 1;
    setReportId(value);
    setPage(undefined);
    setAttempts([]);
    setMessage(undefined);
    setStudentNumber("");
    setQueriedNumber("");
    setConfirmed(false);
    pendingExport.current = undefined;
  }

  async function query(offset: number, number: string) {
    if (!reportId || !confirmed || locked.current) return;
    locked.current = true;
    setBusy(true);
    setMessage(undefined);
    const revision = epoch.current;
    try {
      const csrf = readSessionCsrfToken(writeLease);
      if (!csrf) throw new Error("session unavailable");
      const result = await queryRosterReport(
        courseId,
        reportId,
        {
          confirmed_real_name_access: true,
          offset,
          limit: pageSize,
          ...(number.trim() ? { student_number: number.trim() } : {}),
        },
        csrf,
        crypto.randomUUID(),
        clientOptions,
      );
      if (!mounted.current || revision !== epoch.current) return;
      setPage(result);
      setQueriedNumber(number);
      requestAnimationFrame(() =>
        document.getElementById(`${id}-table`)?.focus(),
      );
    } catch (error) {
      if (mounted.current && revision === epoch.current) {
        rejectAccess(error);
        setPage(undefined);
        setMessage({ key: "operator.reports.queryFailed", error: true });
      }
    } finally {
      if (mounted.current && revision === epoch.current) {
        setBusy(false);
        locked.current = false;
      }
    }
  }

  async function exportReport() {
    if (!reportId || !confirmed || locked.current) return;
    locked.current = true;
    setBusy(true);
    setMessage(undefined);
    const revision = epoch.current;
    const fingerprint = `${reportId}:${format}`;
    if (pendingExport.current?.fingerprint !== fingerprint)
      pendingExport.current = { fingerprint, key: crypto.randomUUID() };
    try {
      const csrf = readSessionCsrfToken(writeLease);
      if (!csrf) throw new Error("session unavailable");
      await createRosterReportExport(
        courseId,
        reportId,
        {
          confirmed_real_name_access: true,
          format,
        },
        csrf,
        pendingExport.current.key,
        clientOptions,
      );
      if (!mounted.current || revision !== epoch.current) return;
      pendingExport.current = undefined;
      setMessage({ key: "operator.export.requested", error: false });
      await refreshAttempts();
    } catch (error) {
      if (mounted.current && revision === epoch.current) {
        rejectAccess(error);
        if (
          error instanceof ApiClientError &&
          error.status >= 400 &&
          error.status < 500
        )
          pendingExport.current = undefined;
        setMessage({ key: "operator.reports.exportFailed", error: true });
      }
    } finally {
      if (mounted.current && revision === epoch.current) {
        setBusy(false);
        locked.current = false;
      }
    }
  }

  async function download(artifactId: string) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setMessage(undefined);
    const revision = epoch.current;
    try {
      const response = await downloadExitPulseExport(
        writeLease,
        courseId,
        artifactId,
      );
      const filename = response.headers
        .get("content-disposition")
        ?.match(
          /^attachment; filename="(classroom-(?:attendance|exit_pulse|live_poll|learning_signal)-(?:attendance|survey_completion|survey_answers)-r[0-9]+\.(?:csv|xlsx))"$/u,
        )?.[1];
      if (!filename) throw new Error("server filename unavailable");
      const blob = await response.blob();
      if (!mounted.current || revision !== epoch.current) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      setMessage({ key: "operator.export.downloadStarted", error: false });
    } catch (error) {
      if (!mounted.current || revision !== epoch.current) return;
      rejectAccess(error);
      setMessage({ key: "operator.export.downloadFailure", error: true });
    } finally {
      if (mounted.current && revision === epoch.current) {
        setBusy(false);
        locked.current = false;
      }
    }
  }

  function search(event: FormEvent) {
    event.preventDefault();
    void query(0, studentNumber);
  }

  return (
    <section className={styles.panel} aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className={styles.srOnly}>
        {t("operator.reports.title")}
      </h2>
      <div className={styles.intro}>
        <p>{t("operator.reports.intro")}</p>
        <Button
          disabled={busy}
          onClick={() => {
            void refresh();
            void refreshAttempts();
          }}
          variant="secondary"
        >
          {t("common.refresh")}
        </Button>
      </div>
      {message ? (
        <Notice transient announce tone={message.error ? "error" : "success"}>
          {t(message.key)}
        </Notice>
      ) : null}
      {!loaded && !message?.error ? (
        <p role="status" className={styles.loadState}>
          {t("common.working")}
        </p>
      ) : loaded && reports.length === 0 ? (
        <p className={styles.loadState}>{t("operator.reports.empty")}</p>
      ) : null}
      <div className={styles.recordHeader}>
        <label htmlFor={`${id}-classroom`}>
          {zh ? "选择课堂" : "Choose classroom"}
          <select
            id={`${id}-classroom`}
            value={reportSessionId}
            disabled={busy || !loaded || !reportSessions.length}
            onChange={(e) => {
              const next = e.target.value;
              setReportSessionId(next);
              chooseReport(
                reports.find(
                  (report) =>
                    report.class_session_id === next &&
                    report.report_kind === reportKind,
                )?.report_id ?? "",
              );
            }}
          >
            {!reportSessions.length ? (
              <option value="">
                {!loaded
                  ? message?.error
                    ? zh
                      ? "报表暂不可用，请刷新重试"
                      : "Reports unavailable; refresh to retry"
                    : t("common.working")
                  : zh
                    ? "暂无已生成记录的课堂"
                    : "No classrooms with generated records"}
              </option>
            ) : null}
            {reportSessions.map(([sessionId, title]) => (
              <option key={sessionId} value={sessionId}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor={`${id}-format`}>
          {t("operator.export.format")}
          <select
            id={`${id}-format`}
            value={format}
            disabled={busy || !currentReport}
            onChange={(event) =>
              setFormat(event.target.value as "csv" | "xlsx")
            }
          >
            <option value="xlsx">XLSX</option>
            <option value="csv">CSV</option>
          </select>
        </label>
        <Button
          disabled={busy || !confirmed || !currentReport}
          onClick={() => void exportReport()}
        >
          {t("operator.reports.export")}
        </Button>
      </div>
      <nav
        className={styles.recordTabs}
        aria-label={zh ? "课后记录类型" : "Class record category"}
      >
        {(
          [
            ["attendance", zh ? "签到明细" : "Attendance"],
            ["survey_completion", zh ? "活动完成情况" : "Activity completion"],
            ["survey_answers", zh ? "回答明细" : "Answers"],
          ] as const
        ).map(([kind, label]) => (
          <button
            key={kind}
            type="button"
            disabled={busy || !loaded || !reports.length}
            aria-current={reportKind === kind ? "page" : undefined}
            onClick={() => {
              setReportKind(kind);
              chooseReport(
                reports.find(
                  (report) =>
                    report.class_session_id === reportSessionId &&
                    report.report_kind === kind,
                )?.report_id ?? "",
              );
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      <div className={styles.controls}>
        <label htmlFor={`${id}-report`}>{t("operator.reports.report")}</label>
        <select
          id={`${id}-report`}
          value={reportId}
          disabled={busy || !currentReport}
          onChange={(event) => chooseReport(event.target.value)}
        >
          {!filteredReports.length ? (
            <option value="">
              {!reports.length
                ? zh
                  ? "暂无报表，请先完成一次课堂"
                  : "No reports; complete a classroom first"
                : zh
                  ? "该课堂暂无此类记录"
                  : "No records in this category"}
            </option>
          ) : null}
          {filteredReports.map((report) => (
            <option key={report.report_id} value={report.report_id}>
              {report.title} ·{" "}
              {formatDateTime(report.opens_at, dateTimeOptions)}
            </option>
          ))}
        </select>
        <small className={styles.recordDate}>
          {t("operator.reports.frozen", {
            time: currentReport
              ? formatDateTime(currentReport.frozen_at, dateTimeOptions)
              : "—",
          })}
        </small>
        <label className={styles.confirmation}>
          <input
            type="checkbox"
            checked={confirmed}
            disabled={busy || !currentReport}
            onChange={(event) => {
              setConfirmed(event.target.checked);
              if (!event.target.checked) setPage(undefined);
            }}
          />
          <span>{t("operator.reports.confirm")}</span>
        </label>
      </div>
      <form className={styles.query} onSubmit={search}>
        <label htmlFor={`${id}-student`}>
          {t("operator.reports.studentNumber")}
          <input
            id={`${id}-student`}
            value={studentNumber}
            onChange={(event) => setStudentNumber(event.target.value)}
            maxLength={128}
            autoComplete="off"
            disabled={busy || !currentReport}
          />
        </label>
        <Button type="submit" disabled={busy || !confirmed || !currentReport}>
          {t("operator.reports.query")}
        </Button>
      </form>
      {page ? (
        <>
          <div
            id={`${id}-table`}
            className={styles.tableRegion}
            role="region"
            aria-label={t("operator.reports.table")}
            tabIndex={0}
          >
            {page.rows.length ? (
              <table>
                <caption>
                  {t("operator.reports.rowCount", {
                    count: formatNumber(page.total_rows),
                  })}
                </caption>
                <thead>
                  <tr>
                    {page.columns.map((column) => (
                      <th scope="col" key={column}>
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {page.rows.map((row, rowIndex) => (
                    <tr key={`${page.offset + rowIndex}`}>
                      {row.map((cell, columnIndex) =>
                        columnIndex === 0 ? (
                          <th scope="row" key={columnIndex}>
                            {cell}
                          </th>
                        ) : (
                          <td key={columnIndex}>{cell}</td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p>{t("operator.reports.noRows")}</p>
            )}
          </div>
          <div className={styles.pagination}>
            <Button
              disabled={busy || page.offset === 0}
              onClick={() =>
                void query(Math.max(0, page.offset - pageSize), queriedNumber)
              }
              variant="secondary"
            >
              {t("operator.reports.previous")}
            </Button>
            <span>
              {t("operator.reports.page", {
                page: formatNumber(Math.floor(page.offset / pageSize) + 1),
                count: formatNumber(
                  Math.max(1, Math.ceil(page.total_rows / pageSize)),
                ),
              })}
            </span>
            <Button
              disabled={busy || page.offset + pageSize >= page.total_rows}
              onClick={() => void query(page.offset + pageSize, queriedNumber)}
              variant="secondary"
            >
              {t("operator.reports.next")}
            </Button>
          </div>
        </>
      ) : null}
      <section className={styles.exports} aria-labelledby={`${id}-exports`}>
        <h3 id={`${id}-exports`}>{t("operator.export.files")}</h3>
        <p>{t("operator.reports.exportAll")}</p>

        {attempts.length === 0 ? (
          <p className={styles.noFiles}>
            {zh ? "暂无生成文件" : "No generated files"}
          </p>
        ) : (
          <ul className={styles.files}>
            {attempts.map((attempt) => (
              <li key={attempt.export_attempt_id}>
                <span>
                  {attempt.format.toUpperCase()} ·{" "}
                  {formatDateTime(attempt.created_at, dateTimeOptions)}
                </span>
                <StatusBadge
                  tone={
                    attempt.status === "ready"
                      ? "success"
                      : attempt.status === "failed"
                        ? "danger"
                        : "info"
                  }
                >
                  {t(exportStatusKey(attempt.status))}
                </StatusBadge>
                {attempt.status === "ready" && attempt.export_artifact_id ? (
                  <Button
                    disabled={busy}
                    onClick={() => void download(attempt.export_artifact_id!)}
                    variant="secondary"
                  >
                    {t("operator.export.download", {
                      format: attempt.format.toUpperCase(),
                    })}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}

function reportKindKey(kind: RosterReportSummary["report_kind"]): MessageKey {
  return {
    attendance: "operator.reports.attendance",
    survey_completion: "operator.reports.completion",
    survey_answers: "operator.reports.answers",
  }[kind] as MessageKey;
}
function exportStatusKey(
  status: RosterReportExportAttempt["status"],
): MessageKey {
  return {
    failed: "operator.export.statusFailed",
    pending: "operator.export.statusPending",
    ready: "operator.export.statusReady",
  }[status] as MessageKey;
}
