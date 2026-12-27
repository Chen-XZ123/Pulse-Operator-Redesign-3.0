"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { LanguageSwitcher, useI18n } from "../i18n";
import type { MessageKey } from "../i18n/messages";
import type { AppShellRole } from "./app-shell";
import styles from "./ui.module.css";
import { PulseBrand } from "./pulse-brand";

type HeaderRole =
  | Exclude<AppShellRole, "display-setup" | "display-live">
  | "display";

export function RoleHeader({
  accountMenuLabel,
  actions,
  connection,
  context,
  compact = false,
  showAccountMenu = true,
  role,
  summary,
  summaryKey,
  title,
  titleKey,
}: {
  readonly accountMenuLabel?: string;
  readonly actions?: ReactNode;
  readonly connection?: ReactNode;
  readonly context?: ReactNode;
  readonly compact?: boolean;
  readonly showAccountMenu?: boolean;
  readonly role: HeaderRole;
  readonly summary?: ReactNode;
  readonly summaryKey?: MessageKey;
  readonly title?: string;
  readonly titleKey?: MessageKey;
}) {
  const { t } = useI18n();
  const accountMenu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (!showAccountMenu && accountMenu.current)
      accountMenu.current.open = false;
  }, [showAccountMenu]);
  useEffect(() => {
    if (!compact) return;
    const closeOutside = (event: PointerEvent) => {
      const menu = accountMenu.current;
      if (
        menu?.open &&
        event.target instanceof Node &&
        !menu.contains(event.target)
      )
        menu.open = false;
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [compact]);
  const roleLabel =
    role === "moderator"
      ? "Moderator"
      : role === "operator"
        ? t("role.operator")
        : role === "student"
          ? t("role.student")
          : t("role.display");

  return (
    <header
      className={`${styles.roleHeader} ${compact ? styles.compactHeader : ""}`}
    >
      <div className={styles.identity}>
        <PulseBrand />
        <p className={styles.roleLabel}>{roleLabel}</p>
      </div>
      <div className={styles.headingGroup}>
        <h1>{titleKey ? t(titleKey) : title}</h1>
        {summaryKey || summary ? (
          <p className={styles.headerSummary}>
            {summaryKey ? t(summaryKey) : summary}
          </p>
        ) : null}
      </div>
      {context ? <div className={styles.headerContext}>{context}</div> : null}
      {compact ? (
        <details
          hidden={!showAccountMenu}
          ref={accountMenu}
          className={styles.accountMenu}
          onKeyDown={(event) => {
            if (
              event.key === "Escape" &&
              !(
                event.target instanceof Element &&
                event.target.closest("dialog")
              )
            ) {
              event.currentTarget.open = false;
              event.currentTarget.querySelector("summary")?.focus();
            }
          }}
        >
          <summary>{accountMenuLabel ?? t("common.accountSettings")}</summary>
          <div className={styles.accountMenuBody}>
            <LanguageSwitcher />
            {actions}
          </div>
        </details>
      ) : (
        <div className={styles.headerTools}>
          {connection ? (
            <div className={styles.connection}>{connection}</div>
          ) : null}
          <LanguageSwitcher />
          {actions}
        </div>
      )}
    </header>
  );
}
