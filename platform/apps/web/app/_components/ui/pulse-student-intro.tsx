"use client";

import { useI18n } from "../i18n";
import { PulseBrand } from "./pulse-brand";
import styles from "./pulse.module.css";

export function PulseStudentIntro() {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  return (
    <aside className={styles.studentIntro}>
      <PulseBrand />
      <div>
        <small>A CLASSROOM, CONNECTED.</small>
        <h2>
          {zh ? (
            <>
              每一次参与，
              <br />
              让课堂向前一步。
            </>
          ) : (
            <>
              Every contribution
              <br />
              moves the class forward.
            </>
          )}
        </h2>
        <p>
          {zh ? (
            <>
              签到、表达想法、认识同学。
              <br />
              跟随老师，参与此刻的课堂。
            </>
          ) : (
            <>
              Check in, share an idea, meet your classmates.
              <br />
              Follow your teacher and join the moment.
            </>
          )}
        </p>
        <div className={styles.introSteps}>
          <span>{zh ? "01 签到" : "01 Check in"}</span>
          <span>{zh ? "02 参与" : "02 Participate"}</span>
          <span>{zh ? "03 连接" : "03 Connect"}</span>
        </div>
      </div>
      <img
        src="/brand/gbu-official-lockup.png"
        width="156"
        height="48"
        alt={zh ? "大湾区大学" : "Great Bay University"}
      />
    </aside>
  );
}
