"use client";

import { useEffect, useState } from "react";
import { useI18n } from "../_components/i18n";
import styles from "./operator.module.css";

export function ClassroomClock() {
  const { locale } = useI18n();
  const [now, setNow] = useState<Date>();
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <time
      className={styles.classroomClock}
      aria-label={locale === "zh-CN" ? "当前时间" : "Current time"}
      aria-live="off"
      dateTime={now?.toISOString()}
    >
      {now
        ? new Intl.DateTimeFormat(locale, {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hourCycle: "h23",
          }).format(now)
        : "--:--:--"}
    </time>
  );
}
