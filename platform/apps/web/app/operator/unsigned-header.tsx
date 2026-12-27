"use client";
import { useSignedInSession } from "../_components/auth";
import { RoleHeader } from "../_components/ui";
export function UnsignedOperatorHeader() {
  const session = useSignedInSession();
  return session ? null : (
    <RoleHeader compact role="operator" titleKey="operator.course.pageTitle" />
  );
}
