"use client";

import {
  createContext,
  useContext,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useI18n } from "../i18n";
import styles from "./teacher-panel.module.css";

type Panel =
  | "preview"
  | "hands"
  | "discussion"
  | "notes"
  | "summary"
  | "resources";
type Group = "interaction" | "reference";
const Panels = createContext<{
  open: Readonly<Record<Group, Panel | null>>;
  toggle: (panel: Panel, group: Group) => void;
} | null>(null);

/** Children stay mounted: closing a panel must not discard a draft or an original request. */
export function TeacherPanels({ children }: { readonly children: ReactNode }) {
  const [open, setOpen] = useState<Record<Group, Panel | null>>({
    interaction: null,
    reference: null,
  });
  return (
    <Panels.Provider
      value={{
        open,
        toggle: (panel, group) =>
          setOpen((previous) => ({
            ...previous,
            [group]: previous[group] === panel ? null : panel,
          })),
      }}
    >
      {children}
    </Panels.Provider>
  );
}

export function useTeacherPanelOpen(panel: Panel) {
  const context = useContext(Panels);
  const group = ["notes", "summary", "resources"].includes(panel)
    ? "reference"
    : "interaction";
  return context?.open[group] === panel;
}

export function TeacherPanel({
  panel,
  title,
  summary,
  positive,
  count,
  attention = false,
  children,
  className = "",
  headingId,
}: {
  readonly panel: Panel;
  readonly title: string;
  readonly summary?: ReactNode;
  readonly positive?: boolean;
  readonly count?: number | undefined;
  readonly attention?: boolean;
  readonly children: ReactNode;
  readonly className?: string;
  readonly headingId?: string;
}) {
  const context = useContext(Panels);
  const [localOpen, setLocalOpen] = useState(false);
  const { locale } = useI18n();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const group = ["notes", "summary", "resources"].includes(panel)
    ? "reference"
    : "interaction";
  const open = context ? context.open[group] === panel : localOpen;
  const toggle = () =>
    context ? context.toggle(panel, group) : setLocalOpen((value) => !value);
  return (
    <section
      className={`${styles.card} ${className}`}
      data-teacher-panel={panel}
      data-open={open}
      onKeyDown={(event) => {
        if (
          event.key !== "Escape" ||
          event.defaultPrevented ||
          !open ||
          (event.target instanceof Element && event.target.closest("dialog"))
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        toggle();
        trigger.current?.focus();
      }}
    >
      <h3
        id={headingId}
        tabIndex={headingId ? -1 : undefined}
        className={styles.heading}
      >
        <button
          ref={trigger}
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-body`}
          onClick={toggle}
          data-hand-raise-disclosure={panel === "hands" ? true : undefined}
        >
          <span className={styles.label}>
            {title}
            {count !== undefined ? (
              <span className={styles.count}>{count}</span>
            ) : null}
            {attention ? (
              <span
                className={styles.dot}
                role="img"
                aria-label={locale === "zh-CN" ? "有新消息" : "New messages"}
              />
            ) : null}
          </span>
          <span className={styles.disclosure} aria-hidden="true">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor"
              strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d={open ? "m7 14 5-5 5 5" : "m7 10 5 5 5-5"} />
            </svg>
          </span>
          {summary ? <span data-positive={positive} className={styles.summary}>{summary}</span> : null}
        </button>
      </h3>
      <div
        id={`${id}-body`}
        className={styles.body}
        data-teacher-panel-body
        hidden={!open}
      >
        {children}
      </div>
    </section>
  );
}
