"use client";

import { useEffect, useId, useRef, type FormEvent } from "react";
import type { ManagedRosterMember } from "@classroom-tool/api-client";
import { useI18n, type MessageKey } from "../_components/i18n";
import { Button, Notice } from "../_components/ui";
import { TemporaryPasswordField } from "./temporary-password-field";
import styles from "./member-management.module.css";

export function MemberPasswordDialog({
  member,
  busy,
  unknown,
  error,
  onCancel,
  onRetry,
  onSave,
}: {
  readonly member: ManagedRosterMember;
  readonly busy: boolean;
  readonly unknown: boolean;
  readonly error: MessageKey | undefined;
  readonly onCancel: () => void;
  readonly onRetry: () => void;
  readonly onSave: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const { t, locale } = useI18n();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    const element = dialog.current;
    element?.showModal();
    cancel.current?.focus();
    return () => {
      element?.close();
      requestAnimationFrame(() => {
        if (previous instanceof HTMLElement && previous.isConnected)
          previous.focus();
      });
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-hint`}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <h2 id={`${id}-title`}>{t("operator.members.reset")}</h2>
      <p id={`${id}-hint`}>
        {t("operator.members.confirm_reset", {
          name: member.real_name,
          number: member.student_number,
        })}
      </p>
      {error ? <Notice tone="error">{t(error)}</Notice> : null}
      {unknown ? (
        <Notice tone="error">
          <p>
            {locale === "zh-CN"
              ? "提交结果尚未确认。已保留原密码和请求，可安全重试；关闭窗口也会保留待确认操作。"
              : "The result is unknown. The original password and request are retained for safe retry, including after closing this window."}
          </p>
          <Button disabled={busy} onClick={onRetry}>
            {locale === "zh-CN" ? "核对并重试" : "Check and retry"}
          </Button>
        </Notice>
      ) : null}
      <form className={styles.form} onSubmit={onSave}>
        <TemporaryPasswordField busy={busy || unknown} />
        <div className={styles.actions}>
          <Button
            ref={cancel}
            disabled={busy}
            onClick={onCancel}
            variant="secondary"
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            disabled={unknown}
            pending={busy}
            pendingLabel={t("common.working")}
            variant="destructive"
          >
            {t("operator.members.reset")}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
