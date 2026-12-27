"use client";
import { SessionPanel, useSignedInSession } from "../_components/auth";
import { PulseBrand } from "../_components/ui/pulse-brand";
import { LanguageSwitcher, useI18n } from "../_components/i18n";
import styles from "./student.module.css";

export function StudentEntry() {
  const session = useSignedInSession();
  const { locale } = useI18n();
  if (session) return null;
  const zh = locale === "zh-CN";
  return (
    <div className={styles.loginLayout}>
      <section className={styles.loginArt} aria-label="PULSE Live Classroom">
        <div className={styles.loginBrand}>
          <PulseBrand />
        </div>
        <small>VIBE CODING · {zh ? "课程实验室" : "COURSE LAB"}</small>
        <h1>
          {zh ? (
            <>
              在这里，
              <br />
              <em>让想法发生。</em>
            </>
          ) : (
            <>
              Learn together.
              <br />
              <em>Bring ideas to life.</em>
            </>
          )}
        </h1>
        <p>
          {zh
            ? "进入课堂，参与当下，也留住每一次收获。"
            : "Join the class, take part, and revisit what you learn."}
        </p>
        <img
          src="/brand/gbu-official-lockup.png"
          alt="大湾区大学 Great Bay University"
        />
      </section>
      <div className={styles.loginForm}>
        <div className={styles.loginTools}>
          <small>WELCOME BACK</small>
          <LanguageSwitcher />
        </div>
        <SessionPanel
          hideWhenSignedIn
          heading={zh ? "登录课程平台" : "Sign in to your course"}
        />
      </div>
    </div>
  );
}
