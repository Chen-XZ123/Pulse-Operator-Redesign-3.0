"use client";
import { useI18n } from "../i18n";
import { useDiscussionLoad, useDiscussionTransport } from "./use-discussion";
import type {
  DiscussionPage,
  DiscussionActivity,
} from "@classroom-tool/api-client";
export function ModeratorShortcut() {
  const { locale } = useI18n(),
    { read } = useDiscussionTransport();
  const state = useDiscussionLoad(
    (signal) =>
      read<DiscussionPage<DiscussionActivity>>(
        "/v1/moderator/after-class-discussions?limit=1",
        signal,
      ),
    [],
  );
  return state.data?.items.length ? (
    <a href="/moderator">
      {locale === "zh-CN" ? "进入 Moderator 端" : "Open Moderator workspace"} →
    </a>
  ) : null;
}
