import styles from "./pulse.module.css";

export function PulseBrand({
  compact = false,
}: {
  readonly compact?: boolean;
}) {
  return (
    <span
      className={styles.brand}
      data-compact={compact}
      role="img"
      aria-label="PULSE Live Classroom"
    >
      <svg viewBox="0 0 84 100" aria-hidden="true">
        <path
          fill="currentColor"
          d="M0 100V10A10 10 0 0 1 10 0H59A25 25 0 0 1 84 25V31Q84 33 82 33H66Q64 33 64 31V28A8 8 0 0 0 56 20H30A8 8 0 0 0 22 28V100Z M32 60A4 4 0 0 1 36 56H60A4 4 0 0 1 64 60A17 17 0 0 1 47 77H33Q32 77 32 76Z"
        />
        <rect x="64" y="37" width="20" height="20" rx="5" fill="#ff5900" />
      </svg>
      <b>PULSE</b>
      <span>Live Classroom</span>
    </span>
  );
}
