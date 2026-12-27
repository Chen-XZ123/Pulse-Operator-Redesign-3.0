"use client";

import {
  listTeachingGroups,
  type TeachingGroup,
} from "@classroom-tool/api-client";
import { useEffect, useState } from "react";
import { clientOptions } from "./operator-client";
import { useI18n } from "../_components/i18n";
import { Button, Notice } from "../_components/ui";

/** Same Course/Session authority as ClassSessionCreateForm. No new taxonomy. */
export function useLibraryArchiveGroups(courseId: string) {
  const [groups, setGroups] = useState<readonly TeachingGroup[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let current = true;
    setGroups([]);
    setState("loading");
    void listTeachingGroups(courseId, clientOptions)
      .then((result) => {
        if (!current) return;
        setGroups(result.teaching_groups);
        setState("ready");
      })
      .catch(() => {
        if (current) setState("error");
      });
    return () => {
      current = false;
    };
  }, [courseId, revision]);
  return { groups, state, retry: () => setRevision((value) => value + 1) };
}

export function LibraryArchiveGroupSelect({
  id,
  value,
  onChange,
  groups,
  disabled,
  filter = false,
}: {
  readonly id: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly groups: readonly TeachingGroup[];
  readonly disabled: boolean;
  readonly filter?: boolean;
}) {
  const { t, locale } = useI18n();
  return (
    <>
      <label htmlFor={id}>
        {locale === "zh-CN"
          ? filter
            ? "按教学班筛选"
            : "所属教学班"
          : filter
            ? "Filter by teaching group"
            : "Teaching group"}
      </label>
      <select
        id={id}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {filter ? (
          <option value="all">
            {locale === "zh-CN" ? "全部教学班" : "All teaching groups"}
          </option>
        ) : null}
        <option value="">{t("libraryArchive.ungrouped")}</option>
        {groups.map((group) => (
          <option key={group.teaching_group_id} value={group.teaching_group_id}>
            {group.display_name}
          </option>
        ))}
      </select>
    </>
  );
}

export function LibraryArchiveGroupError({
  retry,
}: {
  readonly retry: () => void;
}) {
  const { t } = useI18n();
  return (
    <Notice tone="error">
      {t("operator.course.groupFailed")}{" "}
      <Button variant="quiet" onClick={retry}>
        {t("common.retry")}
      </Button>
    </Notice>
  );
}
