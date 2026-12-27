"use client";

import { useEffect, useState } from "react";

import { useI18n, type MessageKey } from "../_components/i18n";
import { Button, Notice } from "../_components/ui";

export interface StudentCourseItem {
  readonly courseId: string;
  readonly stableCourseKey: string;
  readonly displayName: string;
}

export interface StudentRosterSelfItem {
  readonly projectGroup?: string;
  readonly displayName: string;
  readonly stableRosterKey: string;
}

type StudentReadFailure =
  | "dependency_unavailable"
  | "forbidden"
  | "resource_not_found"
  | "unauthenticated";

export type StudentReadResult<Value> =
  | { readonly kind: "ok"; readonly value: Value }
  | { readonly kind: StudentReadFailure };

export interface StudentReadClient {
  listCourses(): Promise<
    StudentReadResult<{ readonly courses: readonly StudentCourseItem[] }>
  >;
  getRosterSelf(courseId: string): Promise<
    StudentReadResult<{
      readonly course: StudentCourseItem;
      readonly rosterMember: StudentRosterSelfItem;
    }>
  >;
}

export type StudentDashboardState =
  | { readonly kind: "loading" }
  | { readonly kind: StudentReadFailure }
  | {
      readonly kind: "ready";
      readonly courses: readonly StudentCourseItem[];
      readonly course: StudentCourseItem;
      readonly rosterMember: StudentRosterSelfItem;
    };

export function StudentDashboard({
  client,
}: {
  readonly client: StudentReadClient;
}) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<StudentDashboardState>({
    kind: "loading",
  });

  useEffect(() => {
    let current = true;
    setState({ kind: "loading" });
    void loadStudentDashboard(client).then((next) => {
      if (current) setState(next);
    });
    return () => {
      current = false;
    };
  }, [attempt, client]);

  return (
    <StudentDashboardView
      onRetry={() => setAttempt((value) => value + 1)}
      state={state}
    />
  );
}

export function StudentDashboardView({
  state,
  onRetry,
}: {
  readonly state: StudentDashboardState;
  readonly onRetry: () => void;
}) {
  const { t } = useI18n();
  if (state.kind === "loading") {
    return <p role="status">{t("student.context.loading")}</p>;
  }
  if (state.kind !== "ready") {
    return (
      <div>
        <Notice tone="error">
          {t(studentDashboardMessageKey(state.kind))}
        </Notice>
        {state.kind === "dependency_unavailable" ? (
          <Button onClick={onRetry} variant="secondary">
            {t("student.context.reload")}
          </Button>
        ) : null}
      </div>
    );
  }
  return (
    <div>
      <p>{t("student.context.eligible")}</p>
      <dl>
        <div>
          <dt>{t("student.context.course")}</dt>
          <dd>{state.course.displayName}</dd>
        </div>
        <div>
          <dt>{t("student.context.student")}</dt>
          <dd>{state.rosterMember.displayName}</dd>
        </div>
        <div>
          <dt>{t("student.context.projectGroup")}</dt>
          <dd>
            {state.rosterMember.projectGroup ||
              t("student.context.noProjectGroup")}
          </dd>
        </div>
      </dl>
    </div>
  );
}

export async function loadStudentDashboard(
  client: StudentReadClient,
): Promise<StudentDashboardState> {
  try {
    const listed = await client.listCourses();
    if (listed.kind !== "ok") return listed;
    const firstCourse = listed.value.courses[0];
    if (firstCourse === undefined) return { kind: "forbidden" };
    const self = await client.getRosterSelf(firstCourse.courseId);
    if (self.kind !== "ok") return self;
    return {
      kind: "ready",
      courses: listed.value.courses,
      course: self.value.course,
      rosterMember: self.value.rosterMember,
    };
  } catch {
    return { kind: "dependency_unavailable" };
  }
}

export function studentDashboardMessageKey(
  kind: StudentReadFailure,
): MessageKey {
  return {
    dependency_unavailable: "student.context.unavailable",
    forbidden: "errors.forbidden",
    resource_not_found: "errors.resourceNotFound",
    unauthenticated: "errors.unauthenticated",
  }[kind] as MessageKey;
}
