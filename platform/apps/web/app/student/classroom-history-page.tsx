"use client";
import {
  SessionProvider,
  AuthenticatedSession,
  useSignedInSession,
} from "../_components/auth";
import { AppShell, RoleHeader } from "../_components/ui";
import { StudentEntry } from "./student-entry";
import { LearningHistory } from "./learning-history";
import { buildDiscussionHref } from "../_components/after-class-discussion/routes";
import styles from "./student.module.css";

type Props = {
  courseId: string;
  classSessionId: string;
  initialQuery: string;
  syntheticSignInEnabled: boolean;
};
function HistoryDetail({
  courseId,
  classSessionId,
  initialQuery,
}: Omit<Props, "syntheticSignInEnabled">) {
  const session = useSignedInSession();
  return session ? (
    <LearningHistory
      key={`${session.account_id}:${courseId}:${classSessionId}`}
      accountId={session.account_id}
      initialCourseId={courseId}
      classSessionId={classSessionId}
      initialQuery={initialQuery}
      buildDiscussionHref={buildDiscussionHref}
    />
  ) : null;
}
export function ClassroomHistoryPage({
  syntheticSignInEnabled,
  ...props
}: Props) {
  return (
    <AppShell role="student" className={styles.pageShell!}>
      <div className={styles.pageContent}>
        <SessionProvider syntheticSignInEnabled={syntheticSignInEnabled}>
          <RoleHeader compact role="student" titleKey="role.student" />
          <StudentEntry />
          <AuthenticatedSession>
            <HistoryDetail {...props} />
          </AuthenticatedSession>
        </SessionProvider>
      </div>
    </AppShell>
  );
}
