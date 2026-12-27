"use client";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
/** Keeps classroom state in its owner while placing controls in the page header. */
export function StudentHeaderSlot({
  target,
  children,
}: {
  target: "student-header-main" | "student-account-context";
  children: ReactNode;
}) {
  const [container, setContainer] = useState<HTMLElement | null>(null);
  useEffect(() => setContainer(document.getElementById(target)), [target]);
  return container ? createPortal(children, container) : null;
}
