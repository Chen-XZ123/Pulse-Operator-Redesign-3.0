import type { ClassSessionView } from "@classroom-tool/api-client";

/** The lifecycle can remain check_in_open after the intake has been closed. */
export function checkInIsOpen(
  session: Pick<ClassSessionView, "state" | "late_entry_open">,
): boolean {
  return (
    ["check_in_open", "active"].includes(session.state) &&
    session.late_entry_open
  );
}
