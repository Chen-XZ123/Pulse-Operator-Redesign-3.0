"use client";

import { useState, type ReactNode } from "react";
import { useI18n } from "../_components/i18n";
import styles from "./teacher-history-management.module.css";

export function TeacherHistoryManagement({
  visible,
  publication,
  schedule,
}: {
  readonly visible: boolean;
  readonly publication: (visible: boolean) => ReactNode;
  readonly schedule: ReactNode;
}) {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  const [pane, setPane] = useState<"publication" | "schedule">("publication");
  const [scheduleVisited, setScheduleVisited] = useState(false);

  return (
    <div className={styles.management}>
      <nav
        className={styles.panes}
        aria-label={zh ? "历史课堂管理分类" : "Class history management"}
      >
        <button
          type="button"
          aria-current={pane === "publication" ? "page" : undefined}
          onClick={() => setPane("publication")}
        >
          {zh ? "历史课堂发布" : "History publication"}
        </button>
        <button
          type="button"
          aria-current={pane === "schedule" ? "page" : undefined}
          onClick={() => {
            setScheduleVisited(true);
            setPane("schedule");
          }}
        >
          {zh ? "课堂安排记录" : "Class schedule records"}
        </button>
      </nav>
      <div className={styles.content} hidden={pane !== "publication"}>
        {publication(visible && pane === "publication")}
      </div>
      <div className={styles.content} hidden={pane !== "schedule"}>
        {scheduleVisited ? schedule : null}
      </div>
    </div>
  );
}
