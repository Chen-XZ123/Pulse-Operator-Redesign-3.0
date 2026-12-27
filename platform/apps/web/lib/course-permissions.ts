import type { OperatorCourseSummary } from "@classroom-tool/api-client";

type Course = OperatorCourseSummary;
type Permission = NonNullable<Course["permissions"]>[number];

/** UI projection only. Every business request is authorized again by the server. */
export function showsCoursePermission(
  course: Course,
  permission: Permission,
): boolean {
  if (course.permissions !== undefined)
    return course.permissions.includes(permission);
  // Compatibility with the pre-projection API; an explicit empty list never falls back.
  return (
    course.operator_label === "Teacher" &&
    (permission === "project_groups.manage" ||
      permission === "classroom_discussion.moderate")
  );
}
