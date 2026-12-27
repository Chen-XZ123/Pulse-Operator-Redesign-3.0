import { forwardRef, useId } from "react";

import styles from "./ui.module.css";

export interface ErrorSummaryItem {
  readonly fieldId: string;
  readonly label: string;
  readonly onActivate?: () => void;
}

export const ErrorSummary = forwardRef<
  HTMLElement,
  {
    readonly heading: string;
    readonly items: readonly ErrorSummaryItem[];
  }
>(function ErrorSummary({ heading, items }, ref) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className={styles.errorSummary}
      ref={ref}
      role="alert"
      tabIndex={-1}
    >
      <h2 id={headingId}>{heading}</h2>
      <ul>
        {items.map((item) => (
          <li key={item.fieldId}>
            <a
              href={`#${item.fieldId}`}
              onClick={(event) => {
                if (!item.onActivate) return;
                event.preventDefault();
                item.onActivate();
              }}
            >
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
});
