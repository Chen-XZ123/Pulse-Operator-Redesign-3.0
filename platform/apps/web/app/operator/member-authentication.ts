import type {
  AuthenticationMethod,
  ManagedRosterMember,
} from "@classroom-tool/api-client";

/** Old password-only servers predate per-credential state; dual requires it. */
export function canResetMemberPassword(
  method: AuthenticationMethod["method"],
  member: ManagedRosterMember,
): boolean {
  if (member.state !== "active" || (method !== "password" && method !== "dual"))
    return false;
  return member.password_status === undefined
    ? method === "password"
    : member.password_status === "active" ||
        member.password_status === "change_required";
}
