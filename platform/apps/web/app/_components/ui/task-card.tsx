import { useId, type ReactNode } from "react";

import styles from "./ui.module.css";

export type TaskCardState =
  | "default"
  | "active"
  | "disabled"
  | "pending"
  | "error"
  | "confirmed";

export function TaskCard({
  children,
  headingLevel = 2,
  headingId: providedHeadingId,
  headingTabIndex,
  state = "default",
  title,
}: {
  readonly children: ReactNode;
  readonly headingId?: string;
  readonly headingLevel?: 2 | 3 | 4;
  readonly headingTabIndex?: -1;
  readonly state?: TaskCardState;
  readonly title: string;
}) {
  const Heading = ({ 2: "h2", 3: "h3", 4: "h4" } as const)[headingLevel];
  const generatedHeadingId = useId();
  const headingId = providedHeadingId ?? generatedHeadingId;

  return (
    <section
      aria-busy={state === "pending"}
      aria-labelledby={headingId}
      className={styles.taskCard}
      data-state={state}
    >
      <Heading id={headingId} tabIndex={headingTabIndex}>
        {title}
      </Heading>
      {children}
    </section>
  );
}
