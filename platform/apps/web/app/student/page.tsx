import type { Metadata } from "next";

import { SessionProvider } from "../_components/auth";
import { syntheticSignInEnabled } from "../_components/auth/build-time-gate";
import { AppShell } from "../_components/ui";
import styles from "./student.module.css";
import { StudentShell } from "./student-shell";

export const metadata: Metadata = {
  title: "Student | Classroom Tool",
};

export default function StudentPage() {
  return (
    <AppShell role="student" className={styles.pageShell!}>
      <div className={styles.pageContent}>
        <SessionProvider syntheticSignInEnabled={syntheticSignInEnabled}>
          <StudentShell />
        </SessionProvider>
      </div>
    </AppShell>
  );
}
