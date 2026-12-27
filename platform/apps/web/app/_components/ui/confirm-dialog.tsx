"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

import { Button } from "./button";
import styles from "./ui.module.css";

export function ConfirmDialog({
  cancelLabel,
  children,
  confirmLabel,
  description,
  onCancel,
  onConfirm,
  open,
  pending = false,
  pendingLabel,
  title,
  variant = "destructive",
}: {
  readonly cancelLabel: string;
  readonly children?: ReactNode;
  readonly confirmLabel: string;
  readonly description: string;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
  readonly open: boolean;
  readonly pending?: boolean;
  readonly pendingLabel?: string;
  readonly title: string;
  readonly variant?: "primary" | "destructive";
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      returnFocusRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      dialog.showModal();
      cancelRef.current?.focus();
      return;
    }

    if (!open && dialog.open) {
      dialog.close();
      returnFocusRef.current?.focus();
      returnFocusRef.current = null;
    }
  }, [open]);

  useEffect(
    () => () => {
      returnFocusRef.current?.focus();
    },
    [],
  );

  return (
    <dialog
      aria-describedby={descriptionId}
      aria-labelledby={titleId}
      className={styles.dialog}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onCancel();
      }}
      ref={dialogRef}
    >
      <h2 id={titleId}>{title}</h2>
      <p id={descriptionId}>{description}</p>
      {children}
      <div className={styles.dialogActions}>
        <Button
          disabled={pending}
          onClick={onCancel}
          ref={cancelRef}
          variant="secondary"
        >
          {cancelLabel}
        </Button>
        <Button
          onClick={onConfirm}
          pending={pending}
          variant={variant}
          {...(pendingLabel ? { pendingLabel } : {})}
        >
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
