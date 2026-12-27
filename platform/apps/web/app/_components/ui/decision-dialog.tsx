"use client";

import { useEffect, useId, useRef } from "react";

import { Button } from "./button";
import styles from "./ui.module.css";

export function DecisionDialog({
  cancelLabel,
  description,
  onCancel,
  onPrimary,
  onSecondary,
  open,
  pendingAction,
  pendingLabel,
  primaryLabel,
  secondaryLabel,
  title,
}: {
  readonly cancelLabel: string;
  readonly description: string;
  readonly onCancel: () => void;
  readonly onPrimary: () => void;
  readonly onSecondary: () => void;
  readonly open: boolean;
  readonly pendingAction?: "primary" | "secondary";
  readonly pendingLabel: string;
  readonly primaryLabel: string;
  readonly secondaryLabel: string;
  readonly title: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const secondaryRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();
  const pending = pendingAction !== undefined;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      returnFocusRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      dialog.showModal();
      secondaryRef.current?.focus();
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
      <div className={styles.dialogActions}>
        <Button disabled={pending} onClick={onCancel} variant="quiet">
          {cancelLabel}
        </Button>
        <Button
          disabled={pending}
          onClick={onSecondary}
          pending={pendingAction === "secondary"}
          pendingLabel={pendingLabel}
          ref={secondaryRef}
          variant="secondary"
        >
          {secondaryLabel}
        </Button>
        <Button
          disabled={pending}
          onClick={onPrimary}
          pending={pendingAction === "primary"}
          pendingLabel={pendingLabel}
        >
          {primaryLabel}
        </Button>
      </div>
    </dialog>
  );
}
