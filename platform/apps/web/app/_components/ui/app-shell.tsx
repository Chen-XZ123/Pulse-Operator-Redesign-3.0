import type { ReactNode } from "react";

import styles from "./ui.module.css";
import pulse from "./pulse.module.css";

export type AppShellRole =
  | "operator"
  | "moderator"
  | "student"
  | "display-setup"
  | "display-live";

export function AppShell({
  children,
  className,
  role,
}: {
  readonly children: ReactNode;
  readonly className?: string;
  readonly role: AppShellRole;
}) {
  return (
    <main
      className={[
        styles.shell,
        styles[role === "moderator" ? "operator" : role],
        pulse.theme,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      data-layout-role={role}
    >
      {children}
    </main>
  );
}
