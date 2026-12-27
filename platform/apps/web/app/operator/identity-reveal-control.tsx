"use client";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import {
  ApiClientError,
  type SurveyIdentityReveal,
} from "@classroom-tool/api-client";
import { useEffect, useId, useRef, useState } from "react";

import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { useI18n } from "../_components/i18n";
import { Button, ConfirmDialog, Notice } from "../_components/ui";
import { revealSurveyIdentities } from "./operator-client";
import styles from "./operator.module.css";

export function IdentityRevealControl({
  classSessionId,
  courseId,
  expectedResultVersion,
  surveyKind,
  targetInstanceId,
}: {
  readonly classSessionId: string;
  readonly courseId: string;
  readonly expectedResultVersion: number;
  readonly surveyKind: "exit_pulse" | "live_poll";
  readonly targetInstanceId: string;
}) {
  const writeLease = useSessionWriteLease();

  const { t } = useI18n();
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingKey, setPendingKey] = useState<string>();
  const [mapping, setMapping] = useState<SurveyIdentityReveal>();
  const [failed, setFailed] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  // Result versions can advance while the operator is reading the audited
  // mapping. Only an actual activity/context change should close the dialog.
  const scope = `${courseId}:${classSessionId}:${surveyKind}:${targetInstanceId}`;

  function closeMapping() {
    setMapping(undefined);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  useEffect(() => {
    setConfirmationOpen(false);
    setBusy(false);
    setPendingKey(undefined);
    setMapping(undefined);
    setFailed(false);
  }, [scope]);

  useEffect(
    () =>
      subscribeSessionBoundary(() => {
        setConfirmationOpen(false);
        setBusy(false);
        setPendingKey(undefined);
        setMapping(undefined);
        setFailed(false);
      }),
    [],
  );

  async function reveal() {
    const key = pendingKey ?? crypto.randomUUID();
    setPendingKey(key);
    setBusy(true);
    setFailed(false);
    try {
      const result = await revealSurveyIdentities(
        writeLease,
        courseId,
        classSessionId,
        surveyKind,
        targetInstanceId,
        expectedResultVersion,
        key,
      );
      setPendingKey(undefined);
      setConfirmationOpen(false);
      setMapping(result);
    } catch (error) {
      setConfirmationOpen(false);
      setMapping(undefined);
      setFailed(true);
      if (
        error instanceof ApiClientError &&
        error.status >= 400 &&
        error.status < 500
      )
        setPendingKey(undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.identityRevealControls}>
      <Button
        disabled={busy}
        onClick={() => setConfirmationOpen(true)}
        ref={trigger}
        variant="secondary"
      >
        {t("operator.survey.viewRealNames")}
      </Button>
      {pendingKey && failed ? (
        <Button disabled={busy} onClick={() => void reveal()} prominent>
          {t("operator.survey.retryReveal")}
        </Button>
      ) : null}
      {failed ? (
        <Notice tone="error">{t("operator.survey.revealFailed")}</Notice>
      ) : null}
      <ConfirmDialog
        cancelLabel={t("common.cancel")}
        confirmLabel={t("operator.survey.confirmReveal")}
        description={t("operator.survey.revealDialogBody")}
        onCancel={() => {
          setConfirmationOpen(false);
          setPendingKey(undefined);
        }}
        onConfirm={() => void reveal()}
        open={confirmationOpen}
        pending={busy}
        pendingLabel={t("common.working")}
        title={t("operator.survey.revealDialogTitle")}
        variant="primary"
      />
      {mapping ? (
        <IdentityMappingDialog mapping={mapping} onClose={closeMapping} />
      ) : null}
    </div>
  );
}

function IdentityMappingDialog({
  mapping,
  onClose,
}: {
  readonly mapping: SurveyIdentityReveal;
  readonly onClose: () => void;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useEffect(() => {
    dialog.current?.showModal();
    closeButton.current?.focus();
  }, []);
  return (
    <dialog
      aria-labelledby={titleId}
      className={styles.identityMappingDialog}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      ref={dialog}
    >
      <h2 id={titleId}>{t("operator.survey.revealTitle")}</h2>
      <p>{t("operator.survey.revealHelp")}</p>
      <ul>
        {mapping.mappings.map((item) => (
          <li key={item.response_reference}>
            <span>{item.display_name}</span>
            <strong>{item.real_name}</strong>
          </li>
        ))}
      </ul>
      <Button onClick={onClose} ref={closeButton}>
        {t("operator.survey.closeReveal")}
      </Button>
    </dialog>
  );
}
