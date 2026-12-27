import type { ReactNode } from "react";

import styles from "./ui.module.css";

export type StatusTone = "info" | "success" | "warning" | "danger" | "accent";

export function StatusBadge({
  children,
  tone = "info",
}: {
  readonly children: ReactNode;
  readonly tone?: StatusTone;
}) {
  return (
    <span className={styles.statusBadge} data-tone={tone}>
      <span aria-hidden="true" className={styles.statusMark} />
      {children}
    </span>
  );
}
