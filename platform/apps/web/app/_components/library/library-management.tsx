"use client";
import { Button } from "../ui";
import { useI18n } from "../i18n";
import styles from "./library-management.module.css";
export function LibraryArchiveTabs({
  archived,
  onChange,
  disabled = false,
  counts,
}: {
  archived: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  counts?: readonly [number, number];
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  return (
    <nav
      className={styles.tabs}
      aria-label={zh ? "归档分类" : "Archive categories"}
    >
      {[false, true].map((value, index) => (
        <Button
          key={String(value)}
          variant="secondary"
          disabled={disabled}
          aria-pressed={archived === value}
          onClick={() => onChange(value)}
        >
          {value ? (zh ? "已归档" : "Archived") : zh ? "未归档" : "Unarchived"}
          {counts ? ` · ${counts[index]}` : ""}
        </Button>
      ))}
    </nav>
  );
}
export function libraryLifecycleConfirmation(
  action: "archive" | "restore" | "delete",
  title: string,
  zh: boolean,
) {
  return window.confirm(
    zh
      ? action === "archive"
        ? `归档「${title}」？归档后不能新引用，已有课堂引用仍可读取。`
        : action === "restore"
          ? `恢复「${title}」到未归档？恢复后可再次引用。`
          : `删除「${title}」？仅已归档且没有引用的内容可删除。此操作无法撤销。`
      : action === "archive"
        ? `Archive “${title}”? Existing references remain readable; new references are disabled.`
        : action === "restore"
          ? `Restore “${title}” to unarchived?`
          : `Delete “${title}”? Only archived, unreferenced content can be deleted. This cannot be undone.`,
  );
}
