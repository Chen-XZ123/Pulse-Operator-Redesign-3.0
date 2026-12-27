"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import type {
  OperatorCourseSummary,
  TeachingGroup,
} from "@classroom-tool/api-client";
import { useI18n } from "../_components/i18n";
import { Button, Notice } from "../_components/ui";
import { CourseDeckSelect } from "./class-deck-binding";
import styles from "./operator.module.css";

export function ClassSessionCreateForm({
  courses,
  courseId,
  groups,
  groupsState,
  groupId,
  busy,
  formal,
  onCourse,
  onGroup,
  onRetry,
  onCreate,
  draft,
  onDraftChange,
}: {
  readonly courses: readonly OperatorCourseSummary[];
  readonly courseId: string;
  readonly groups: readonly TeachingGroup[];
  readonly groupsState: "loading" | "ready" | "error";
  readonly groupId: string;
  readonly busy: boolean;
  readonly formal: boolean;
  readonly onCourse: (courseId: string) => void;
  readonly onGroup: (groupId: string) => void;
  readonly onRetry: () => void;
  readonly onCreate: (event: FormEvent<HTMLFormElement>) => void;
  readonly draft?: { readonly week: string; readonly title: string };
  readonly onDraftChange?: (change: { week?: string; title?: string }) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  return (
    <form className={styles.createForm} onSubmit={onCreate}>
      <p>{t("operator.course.createHint")}</p>
      <label htmlFor={`${id}-course`}>Course</label>
      <select
        id={`${id}-course`}
        value={courseId}
        disabled={busy}
        onChange={(event) => onCourse(event.target.value)}
        required
      >
        {courses.map((course) => (
          <option key={course.course_id} value={course.course_id}>
            {course.display_name}
          </option>
        ))}
      </select>
      <label htmlFor={`${id}-group`}>Session</label>
      <select
        id={`${id}-group`}
        name="teaching-group"
        value={groupId}
        disabled={busy || groupsState !== "ready"}
        onChange={(event) => onGroup(event.target.value)}
        required
        aria-describedby={`${id}-group-hint`}
      >
        {!groupId ? (
          <option value="">{t("operator.course.groupLoading")}</option>
        ) : null}
        {groups.map((group) => (
          <option key={group.teaching_group_id} value={group.teaching_group_id}>
            {group.display_name}
          </option>
        ))}
      </select>
      <p id={`${id}-group-hint`}>{t("operator.course.groupHint")}</p>
      {groupsState === "error" ? (
        <Notice tone="error">
          {t("operator.course.groupFailed")}{" "}
          <Button variant="quiet" disabled={busy} onClick={onRetry}>
            {t("common.retry")}
          </Button>
        </Notice>
      ) : null}
      <label htmlFor={`${id}-week`}>Week</label>
      <input
        key={`week:${courseId}`}
        id={`${id}-week`}
        name="week"
        value={draft?.week}
        onChange={(event) => onDraftChange?.({ week: event.target.value })}
        type="number"
        inputMode="numeric"
        min={1}
        max={2147483647}
        step={1}
        required
        disabled={busy}
        aria-describedby={`${id}-week-hint`}
      />
      <p id={`${id}-week-hint`}>{t("operator.course.weekHint")}</p>
      <label htmlFor={`${id}-title`}>
        {t("operator.course.newClassTitle")}
      </label>
      <input
        key={`title:${courseId}`}
        id={`${id}-title`}
        name="session-title"
        value={draft?.title}
        onChange={(event) => onDraftChange?.({ title: event.target.value })}
        maxLength={160}
        disabled={busy}
      />
      <CourseDeckSelect courseId={courseId} disabled={busy} />
      <Button
        disabled={busy || !courseId || !groupId || groupsState !== "ready"}
        pending={busy}
        pendingLabel={t("common.working")}
        type="submit"
        prominent
      >
        {t(formal ? "operator.course.createFormal" : "operator.course.create")}
      </Button>
    </form>
  );
}

export function ClassSessionCreateDisclosure({
  children,
  formal,
}: {
  readonly children: ReactNode;
  readonly formal: boolean;
}) {
  const { t } = useI18n();
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <section className={styles.createDisclosure}>
      <Button
        variant="secondary"
        data-disclosure
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((current) => !current)}
      >
        <span aria-hidden="true">＋</span>
        {t(
          formal
            ? "operator.course.createFormalDisclosure"
            : "operator.course.createDisclosure",
        )}
      </Button>
      <div id={id} hidden={!open} className={styles.createDisclosureBody}>
        {children}
      </div>
    </section>
  );
}
