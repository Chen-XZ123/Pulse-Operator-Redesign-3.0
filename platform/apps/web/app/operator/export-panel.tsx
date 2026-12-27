"use client";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import {
  ApiClientError,
  type ClassSessionView,
  type ExitPulseExportAttempt,
} from "@classroom-tool/api-client";
import { useCallback, useEffect, useRef, useState } from "react";

import { useI18n, type MessageKey } from "../_components/i18n";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import {
  Button,
  ConfirmDialog,
  Notice,
  StatusBadge,
  TaskCard,
} from "../_components/ui";
import {
  downloadExitPulseExport,
  loadExitPulseExportAttempts,
  loadExitPulseExportRevisions,
  requestExitPulseExport,
  requestRealNameExitPulseExport,
} from "./operator-client";
import styles from "./operator.module.css";

export function ExportPanel({
  courseId,
  session,
}: {
  readonly courseId: string;
  readonly session: ClassSessionView;
}) {
  const writeLease = useSessionWriteLease();

  const { formatDateTime, formatNumber, t } = useI18n();
  const [revisions, setRevisions] = useState<
    readonly {
      frozen_result_revision_id: string;
      class_session_id: string;
      revision: number;
      created_at: string;
    }[]
  >([]);
  const [attempts, setAttempts] = useState<readonly ExitPulseExportAttempt[]>(
    [],
  );
  const [revision, setRevision] = useState("");
  const [format, setFormat] = useState<"csv" | "xlsx">("csv");
  const [messageKey, setMessageKey] = useState<MessageKey>();
  const [messageTone, setMessageTone] = useState<"info" | "success" | "error">(
    "info",
  );
  const [busy, setBusy] = useState(false);
  const [includeRealNames, setIncludeRealNames] = useState(false);
  const [realNameConfirmationOpen, setRealNameConfirmationOpen] =
    useState(false);
  const [pendingRealNameRequest, setPendingRealNameRequest] = useState<{
    readonly format: "csv" | "xlsx";
    readonly idempotencyKey: string;
    readonly revision: string;
  }>();
  const refreshEpoch = useRef(0);

  const refresh = useCallback(async () => {
    const epoch = ++refreshEpoch.current;
    try {
      const [nextRevisions, nextAttempts] = await Promise.all([
        loadExitPulseExportRevisions(courseId),
        loadExitPulseExportAttempts(courseId),
      ]);
      const matching = nextRevisions.revisions.filter(
        (item) => item.class_session_id === session.class_session_id,
      );
      if (epoch !== refreshEpoch.current) return;
      setRevisions(matching);
      setRevision((current) =>
        matching.some((item) => item.frozen_result_revision_id === current)
          ? current
          : matching[0]?.frozen_result_revision_id || "",
      );
      setAttempts(
        nextAttempts.attempts.filter(
          (item) =>
            item.frozen_result_revision_id &&
            matching.some(
              (candidate) =>
                candidate.frozen_result_revision_id ===
                item.frozen_result_revision_id,
            ),
        ),
      );
    } catch {
      if (epoch !== refreshEpoch.current) return;
      setMessageKey("operator.export.refreshFailure");
      setMessageTone("error");
    }
  }, [courseId, session.class_session_id]);

  useEffect(() => {
    setRevisions([]);
    setAttempts([]);
    setRevision("");
    setMessageKey(undefined);
    setBusy(false);
    clearRealNameRequest();
    if (session.state === "completed") void refresh();
    return () => {
      refreshEpoch.current += 1;
    };
  }, [refresh, session.state]);

  useEffect(
    () =>
      subscribeSessionBoundary(() => {
        setRevisions([]);
        setAttempts([]);
        setRevision("");
        setMessageKey(undefined);
        setBusy(false);
        clearRealNameRequest();
      }),
    [],
  );

  if (session.state !== "completed") {
    return (
      <TaskCard
        headingId="operator-export-task-heading"
        headingTabIndex={-1}
        title={t("operator.export.section")}
      >
        <Notice>{t("operator.export.completeClassFirst")}</Notice>
      </TaskCard>
    );
  }

  async function request() {
    if (!revision) return;
    if (includeRealNames) {
      setPendingRealNameRequest({
        format,
        idempotencyKey: crypto.randomUUID(),
        revision,
      });
      setRealNameConfirmationOpen(true);
      return;
    }
    setBusy(true);
    setMessageKey(undefined);
    try {
      await requestExitPulseExport(writeLease, courseId, revision, format);
      await refresh();
      setMessageKey("operator.export.requested");
      setMessageTone("success");
      focusExportTask();
    } catch {
      setMessageKey("operator.export.requestUnknown");
      setMessageTone("error");
    } finally {
      setBusy(false);
    }
  }

  async function requestRealNames() {
    const pending = pendingRealNameRequest;
    if (!pending) return;
    setBusy(true);
    setMessageKey(undefined);
    try {
      await requestRealNameExitPulseExport(
        writeLease,
        courseId,
        pending.revision,
        pending.format,
        pending.idempotencyKey,
      );
      clearRealNameRequest();
      await refresh();
      setMessageKey("operator.export.realNamesRequested");
      setMessageTone("success");
      focusExportTask();
    } catch (error) {
      setRealNameConfirmationOpen(false);
      setMessageKey("operator.export.realNamesUnknown");
      setMessageTone("error");
      if (
        error instanceof ApiClientError &&
        error.status >= 400 &&
        error.status < 500
      ) {
        clearRealNameRequest();
        setMessageKey("operator.export.realNamesRejected");
      }
    } finally {
      setBusy(false);
    }
  }

  function clearRealNameRequest() {
    setIncludeRealNames(false);
    setRealNameConfirmationOpen(false);
    setPendingRealNameRequest(undefined);
  }

  async function download(artifactId: string) {
    setBusy(true);
    setMessageKey(undefined);
    try {
      const response = await downloadExitPulseExport(
        writeLease,
        courseId,
        artifactId,
      );
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      const filename = response.headers
        .get("content-disposition")
        ?.match(
          /^attachment; filename="(exit-pulse-r[0-9]+-(?:identified|pseudonymous)\.(?:csv|xlsx))"$/u,
        )?.[1];
      if (!filename) throw new Error("server filename was unavailable");
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      setMessageKey("operator.export.downloadStarted");
      setMessageTone("success");
      focusExportTask();
    } catch {
      setMessageKey("operator.export.downloadFailure");
      setMessageTone("error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <TaskCard
      headingId="operator-export-task-heading"
      headingTabIndex={-1}
      state={
        busy
          ? "pending"
          : attempts.some((item) => item.status === "ready")
            ? "confirmed"
            : "default"
      }
      title={t("operator.export.section")}
    >
      <p>{t("operator.export.intro")}</p>
      {revisions.length === 0 ? (
        <Notice>{t("operator.export.empty")}</Notice>
      ) : (
        <div className={styles.exportControls}>
          <label htmlFor="export-revision">{t("operator.export.survey")}</label>
          <select
            id="export-revision"
            onChange={(event) => setRevision(event.target.value)}
            value={revision}
          >
            {revisions.map((item) => (
              <option
                key={item.frozen_result_revision_id}
                value={item.frozen_result_revision_id}
              >
                {t("operator.export.surveyOption", {
                  revision: formatNumber(item.revision),
                })}
              </option>
            ))}
          </select>
          <label htmlFor="export-format">{t("operator.export.format")}</label>
          <select
            id="export-format"
            onChange={(event) =>
              setFormat(event.target.value as "csv" | "xlsx")
            }
            value={format}
          >
            <option value="csv">CSV</option>
            <option value="xlsx">XLSX</option>
          </select>
          <label className={styles.exportIdentityChoice}>
            <input
              checked={includeRealNames}
              onChange={(event) => {
                setIncludeRealNames(event.target.checked);
                setPendingRealNameRequest(undefined);
                setRealNameConfirmationOpen(false);
              }}
              type="checkbox"
            />
            <span>{t("operator.export.includeRealNames")}</span>
          </label>
          <small>{t("operator.export.realNamesHelp")}</small>
          <Button
            disabled={busy || !revision}
            onClick={() => void request()}
            pending={busy}
            pendingLabel={t("common.working")}
            prominent
          >
            {t("operator.export.request")}
          </Button>
          {pendingRealNameRequest && !realNameConfirmationOpen ? (
            <Button
              disabled={busy}
              onClick={() => void requestRealNames()}
              prominent
            >
              {t("operator.export.retryRealNames")}
            </Button>
          ) : null}
          <Button
            disabled={busy}
            onClick={() => void refresh()}
            variant="secondary"
          >
            {t("operator.export.refresh")}
          </Button>
        </div>
      )}
      <ConfirmDialog
        cancelLabel={t("common.cancel")}
        confirmLabel={t("operator.export.confirmRealNames")}
        description={t("operator.export.realNamesDialogBody")}
        onCancel={clearRealNameRequest}
        onConfirm={() => void requestRealNames()}
        open={realNameConfirmationOpen}
        pending={busy}
        pendingLabel={t("common.working")}
        title={t("operator.export.realNamesDialogTitle")}
        variant="primary"
      />
      {messageKey ? (
        <Notice
          transient
          announce
          announcement={t(
            messageTone === "error"
              ? "common.actionFailed"
              : "common.statusUpdated",
          )}
          tone={messageTone}
        >
          {t(messageKey)}
        </Notice>
      ) : null}
      {attempts.length > 0 ? (
        <section aria-labelledby="operator-export-files-heading">
          <h4 id="operator-export-files-heading">
            {t("operator.export.files")}
          </h4>
          <ul className={styles.exportAttempts}>
            {attempts.map((item) => {
              const source = revisions.find(
                (candidate) =>
                  candidate.frozen_result_revision_id ===
                  item.frozen_result_revision_id,
              );
              return (
                <li key={item.export_attempt_id}>
                  <div>
                    <div className={styles.exportFileLabel}>
                      <strong>
                        {t("operator.export.surveyOption", {
                          revision: formatNumber(source?.revision ?? 1),
                        })}
                      </strong>
                      <small>
                        {t("operator.export.fileMeta", {
                          format: item.format.toUpperCase(),
                          time: formatDateTime(item.created_at),
                        })}
                      </small>
                      <small>
                        {t(
                          item.identity_presentation === "real_name"
                            ? "operator.export.realNameFile"
                            : "operator.export.pseudonymFile",
                        )}
                      </small>
                    </div>
                    <StatusBadge
                      tone={
                        item.status === "ready"
                          ? "success"
                          : item.status === "failed"
                            ? "danger"
                            : "info"
                      }
                    >
                      {t(exportStatusKey(item.status))}
                    </StatusBadge>
                  </div>
                  {item.status === "ready" && item.export_artifact_id ? (
                    <Button
                      disabled={busy}
                      onClick={() => void download(item.export_artifact_id!)}
                      variant="secondary"
                    >
                      {t("operator.export.download", {
                        format: item.format.toUpperCase(),
                      })}
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </TaskCard>
  );
}

function focusExportTask() {
  requestAnimationFrame(() =>
    document.getElementById("operator-export-task-heading")?.focus(),
  );
}

function exportStatusKey(status: ExitPulseExportAttempt["status"]): MessageKey {
  const keys: Record<ExitPulseExportAttempt["status"], MessageKey> = {
    failed: "operator.export.statusFailed",
    pending: "operator.export.statusPending",
    ready: "operator.export.statusReady",
  };
  return keys[status];
}
