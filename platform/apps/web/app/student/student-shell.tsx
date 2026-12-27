"use client";

import { useState } from "react";
import {
  AuthenticatedSession,
  SessionSignOutButton,
} from "../_components/auth";
import { RoleHeader } from "../_components/ui";
import { useI18n } from "../_components/i18n";
import { StudentEntry } from "./student-entry";
import { StudentWorkspace } from "./student-workspace";
import styles from "./student.module.css";

export function StudentShell() {
  const { locale } = useI18n();
  const [inClassroom, setInClassroom] = useState(false);
  return (
    <>
      <RoleHeader
        accountMenuLabel={
          locale === "zh-CN" ? "信息与语言设置" : "Info & language settings"
        }
        compact
        showAccountMenu={!inClassroom}
        context={<div id="student-header-main" className={styles.headerMain} />}
        actions={
          <>
            <div id="student-account-context" />
            <SessionSignOutButton menu />
          </>
        }
        role="student"
        titleKey="role.student"
      />
      <StudentEntry />
      <AuthenticatedSession>
        <StudentWorkspace onClassroomChange={setInClassroom} />
      </AuthenticatedSession>
    </>
  );
}
