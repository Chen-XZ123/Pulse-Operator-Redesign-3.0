"use client";

import type { ReactNode } from "react";

import { useI18n } from "../i18n";
import styles from "./ui.module.css";

export function Diagnostics({
  children,
  summary,
}: {
  readonly children: ReactNode;
  readonly summary?: string;
}) {
  const { t } = useI18n();
  return (
    <details className={styles.diagnostics}>
      <summary>{summary ?? t("common.diagnostics")}</summary>
      <div className={styles.diagnosticsBody}>{children}</div>
    </details>
  );
}
