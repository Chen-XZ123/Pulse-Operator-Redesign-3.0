"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import styles from "./ui.module.css";

export type NoticeTone = "info" | "success" | "warning" | "error";

export function Notice({
  announce = false,
  transient = false,
  announcement,
  children,
  tone = "info",
}: {
  readonly announce?: boolean;
  readonly transient?: boolean;
  readonly announcement?: ReactNode;
  readonly children: ReactNode;
  readonly tone?: NoticeTone;
}) {
  const [visible, setVisible] = useState(true);
  const toast = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setVisible(true);
    if (!transient || tone !== "success") return;
    const timer = setTimeout(() => setVisible(false), 2000);
    return () => clearTimeout(timer);
  }, [transient, tone, children]);
  useEffect(() => {
    const element = toast.current;
    if (!element) return;
    if (visible) element.showPopover();
    else element.hidePopover();
    return () => {
      if (element.isConnected) element.hidePopover();
    };
  }, [visible, transient, tone]);
  if (transient && tone === "success")
    return (
      <div ref={toast} popover="manual" className={styles.toast} role="status">
        <p className={styles.notice} data-tone={tone}>
          {children}
        </p>
      </div>
    );
  if (announce && announcement) {
    return (
      <>
        <p className={styles.notice} data-tone={tone}>
          {children}
        </p>
        <span
          className={styles.srOnly}
          role={tone === "error" ? "alert" : "status"}
        >
          {announcement}
        </span>
      </>
    );
  }

  return (
    <p
      className={styles.notice}
      data-tone={tone}
      role={announce ? (tone === "error" ? "alert" : "status") : undefined}
    >
      {children}
    </p>
  );
}
