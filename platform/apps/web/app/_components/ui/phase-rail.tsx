"use client";

import { useI18n } from "../i18n";
import styles from "./ui.module.css";

export type ClassroomPhase = "checkin" | "class" | "pulse" | "complete";

const phases: readonly ClassroomPhase[] = [
  "checkin",
  "class",
  "pulse",
  "complete",
];

export function PhaseRail({ current }: { readonly current: ClassroomPhase }) {
  const { t } = useI18n();
  const labels = {
    checkin: t("status.phaseCheckin"),
    class: t("status.phaseClass"),
    pulse: t("status.phasePulse"),
    complete: t("status.phaseComplete"),
  };
  const currentIndex = phases.indexOf(current);

  return (
    <nav aria-label={t("a11y.phaseProgress")} className={styles.phaseRail}>
      <ol>
        {phases.map((phase, index) => (
          <li
            aria-current={phase === current ? "step" : undefined}
            className={index <= currentIndex ? styles.phaseReached : undefined}
            key={phase}
          >
            <span aria-hidden="true" className={styles.phaseMarker} />
            <span>{labels[phase]}</span>
          </li>
        ))}
      </ol>
    </nav>
  );
}
