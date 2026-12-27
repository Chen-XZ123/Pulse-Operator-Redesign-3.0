"use client";
import { discussionMaterialSlots } from "../_components/after-class-discussion/material-integration";
import { RoleHeader } from "../_components/ui";
import { SessionStatus } from "../_components/auth";
import { useI18n } from "../_components/i18n";
import { DiscussionWorkspace } from "../_components/after-class-discussion/discussion-workspace";
import styles from "../_components/after-class-discussion/discussion.module.css";
export function ModeratorWorkspace() {
  const { locale } = useI18n();
  return (
    <>
      <RoleHeader
        role="moderator"
        title="Moderator"
        actions={<SessionStatus />}
      />
      <div className={styles.sidebar}>
        <nav aria-label="Moderator">
          <a href="/moderator">
            {locale === "zh-CN" ? "监管活动" : "Moderation activities"}
          </a>
          <a href="/student">
            {locale === "zh-CN" ? "返回学生端" : "Return to student workspace"}
          </a>
        </nav>
        <DiscussionWorkspace
          slots={discussionMaterialSlots}
          audience="moderator"
        />
      </div>
    </>
  );
}
