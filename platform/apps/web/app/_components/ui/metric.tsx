import type { ReactNode } from "react";

import styles from "./ui.module.css";

export function Metric({
  detail,
  label,
  value,
}: {
  readonly detail?: ReactNode;
  readonly label: ReactNode;
  readonly value: ReactNode;
}) {
  return (
    <div className={styles.metric}>
      <span className={styles.metricLabel}>{label}</span>
      <strong className={styles.metricValue}>{value}</strong>
      {detail ? <span className={styles.metricDetail}>{detail}</span> : null}
    </div>
  );
}
