"use client";

import { supportedLocales, type Locale } from "./locale";
import { useI18n } from "./provider";
import styles from "./language-switcher.module.css";

export function LanguageSwitcher() {
  const { locale, setLocale, t } = useI18n();

  return (
    <label className={styles.switcher}>
      <span>{t("common.languageLabel")}</span>
      <select
        aria-label={t("common.languageLabel")}
        onChange={(event) => setLocale(event.target.value as Locale)}
        value={locale}
      >
        {supportedLocales.map((value) => (
          <option key={value} value={value}>
            {value === "zh-CN" ? t("common.chinese") : t("common.english")}
          </option>
        ))}
      </select>
    </label>
  );
}
