"use client";
import { buildDiscussionHref } from "../../_components/after-class-discussion/routes";
import {
  SessionProvider,
  SessionPanel,
  AuthenticatedSession,
} from "../../_components/auth";
import { syntheticSignInEnabled } from "../../_components/auth/build-time-gate";
import { AppShell } from "../../_components/ui";
import { MaterialHistoryReader } from "./material-reader";
import styles from "../student.module.css";
export default function MaterialHistoryPage() {
  return (
    <AppShell role="student" className={styles.pageShell!}>
      <div className={styles.pageContent}>
        <SessionProvider syntheticSignInEnabled={syntheticSignInEnabled}>
          <SessionPanel hideWhenSignedIn />
          <AuthenticatedSession>
            <MaterialHistoryReader buildDiscussionHref={buildDiscussionHref} />
          </AuthenticatedSession>
        </SessionProvider>
      </div>
    </AppShell>
  );
}
