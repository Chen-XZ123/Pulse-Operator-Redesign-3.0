"use client";
import { useEffect, useRef, useState } from "react";
import {
  discussionPath,
  discussionPagePath,
  type DiscussionModerationContent,
  type DiscussionPage,
  type DiscussionIdentity,
  type DiscussionRevision,
  type DiscussionAudit,
  type AfterClassSnapshot,
} from "@classroom-tool/api-client";
import { Button } from "../../ui";
import { useI18n } from "../../i18n";
import {
  useDiscussionTransport,
  useDiscussionLoad,
  useDiscussionCommand,
  discussionError,
} from "../use-discussion";
import type { DiscussionMaterialSlots } from "../material-slots";
import type { DiscussionRouteTarget } from "../routes";
import { navigateDiscussion } from "../routes";
import { CommandStatus } from "../command-status";
import styles from "../discussion.module.css";
export function ModerationPanel({
  activityId,
  audience,
  slots = {},
  threadId,
  contentId,
}: {
  activityId: string;
  audience: DiscussionRouteTarget["audience"];
  slots?: DiscussionMaterialSlots;
  threadId?: string;
  contentId?: string;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  const { read } = useDiscussionTransport();
  const Links = slots.Links;
  const [pages, setPages] = useState(1);
  const [inspect, setInspect] = useState<{
    id: string;
    kind: "identity" | "revisions";
  }>();
  const [audit, setAudit] = useState(false);
  const [remove, setRemove] = useState<string>(),
    [reason, setReason] = useState("");
  const state = useDiscussionLoad(
    async (signal) => {
      const snap = await read<AfterClassSnapshot>(
        discussionPath(activityId),
        signal,
      );
      if (!snap.capabilities.can_moderate) throw new Error("access_changed");
      let items: DiscussionModerationContent[] = [];
      let cursor: string | null = null,
        total = 0;
      let page = 0;
      do {
        const r: DiscussionPage<DiscussionModerationContent> = await read<
          DiscussionPage<DiscussionModerationContent>
        >(
          discussionPagePath(
            discussionPath(activityId, "/moderation/contents"),
            cursor,
          ),
          signal,
        );
        items.push(...r.items);
        cursor = r.next_cursor;
        total = r.total;
        page++;
      } while (cursor && (threadId || contentId || page < pages));
      return {
        items: threadId ? items.filter((i) => i.thread_id === threadId) : items,
        next_cursor: cursor,
        total,
      };
    },
    [activityId, threadId, contentId, pages],
    true,
  );
  const located = useRef<string | undefined>(undefined);
  const [missingTarget, setMissingTarget] = useState(
    () =>
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("target_missing") === "1",
  );
  useEffect(() => {
    if (!contentId || !state.data || located.current === contentId) return;
    located.current = contentId;
    const target = document.getElementById(`moderation-${contentId}`);
    if (target) {
      target.scrollIntoView({ block: "center" });
      target.focus({ preventScroll: true });
    } else {
      setMissingTarget(true);
      const url = new URL(window.location.href);
      url.searchParams.delete("thread");
      url.searchParams.delete("content");
      url.searchParams.set("target_missing", "1");
      navigateDiscussion(url.pathname + url.search);
    }
  }, [contentId, state.data]);
  const command = useDiscussionCommand(`moderation:${activityId}`, () => {
    setInspect(undefined);
    setAudit(false);
    setRemove(undefined);
    state.refresh();
  });
  if (!state.data)
    return (
      <section className={styles.card}>
        <h2>{zh ? "内容监管" : "Moderation"}</h2>
        {state.error ? (
          <p role="alert">{discussionError(state.error, zh)}</p>
        ) : (
          <p role="status">
            {zh ? "正在验证监管权限…" : "Checking moderation access…"}
          </p>
        )}
        <Button onClick={state.refresh}>
          {zh ? "重新验证" : "Recheck access"}
        </Button>
        <CommandStatus command={command} />
      </section>
    );
  const act = (
    item: DiscussionModerationContent,
    action: "feature" | "unfeature" | "remove" | "restore",
  ) =>
    command.send(
      discussionPath(activityId, `/moderation/contents/${item.content_id}`),
      {
        expected_version: item.version,
        action,
        ...(action === "remove" ? { reason } : {}),
      },
    );
  return (
    <section
      className={styles.card}
      aria-label={zh ? "内容监管" : "Moderation"}
    >
      <header className={styles.header}>
        <h2>{zh ? "内容监管" : "Moderation"}</h2>
        <Button
          variant="secondary"
          onClick={() => {
            setInspect(undefined);
            setAudit(!audit);
          }}
        >
          {zh ? "操作记录" : "Audit history"}
        </Button>
      </header>
      <p className={styles.meta}>
        {zh
          ? "监管职责不包含代采纳或发表内容。"
          : "Moderation does not grant acceptance or authoring rights."}
      </p>
      {missingTarget ? (
        <p role="status">
          {zh
            ? "原内容已不可见，已返回活动监管列表。"
            : "The target is unavailable. Returned to activity moderation."}
        </p>
      ) : null}
      <CommandStatus command={command} />
      {audit ? (
        <SensitivePanel
          activityId={activityId}
          kind="audit"
          onClose={() => setAudit(false)}
        />
      ) : null}
      {!state.data.items.length ? (
        <p>{zh ? "暂无内容" : "No content yet"}</p>
      ) : null}
      {state.data.items.map((item) => (
        <article
          className={styles.answer}
          key={item.content_id}
          id={`moderation-${item.content_id}`}
          tabIndex={-1}
        >
          <div className={styles.badges}>
            <span className={styles.badge}>
              {item.kind === "question"
                ? zh
                  ? "问题"
                  : "Question"
                : item.kind === "answer"
                  ? zh
                    ? "回答"
                    : "Answer"
                  : zh
                    ? "评论"
                    : "Comment"}
            </span>
            {item.removed ? (
              <span>{zh ? "本条已移除" : "Removed directly"}</span>
            ) : null}
            {item.ancestor_hidden ? (
              <span>
                {zh ? "祖先内容移除，随之隐藏" : "Hidden by removed ancestor"}
              </span>
            ) : null}
            {item.withdrawn ? (
              <span>
                {zh
                  ? "作者已撤回，不可重新公开"
                  : "Withdrawn by author; cannot republish"}
              </span>
            ) : null}
            {item.featured ? <span>{zh ? "精选" : "Featured"}</span> : null}
          </div>
          <strong>
            {item.author_label}
            {item.is_self ? (zh ? " · 本人" : " · You") : ""}
          </strong>
          {item.title ? <h3>{item.title}</h3> : null}
          <p className={styles.body}>
            {item.body ?? (zh ? "内容已撤回" : "Content withdrawn")}
          </p>
          {Links &&
          !item.withdrawn &&
          !item.removed &&
          !item.ancestor_hidden ? (
            <Links
              activityId={activityId}
              references={item.material_references}
              origin={{
                audience,
                activity_id: activityId,
                thread_id: item.thread_id,
                content_id: item.content_id,
              }}
            />
          ) : null}
          <div className={styles.actions}>
            {!item.withdrawn &&
            !item.removed &&
            !item.ancestor_hidden &&
            item.kind !== "comment" ? (
              <Button
                disabled={command.blocked}
                variant="secondary"
                onClick={() =>
                  void act(item, item.featured ? "unfeature" : "feature")
                }
              >
                {item.featured
                  ? zh
                    ? "取消精选"
                    : "Unfeature"
                  : zh
                    ? "设为精选"
                    : "Feature"}
              </Button>
            ) : null}
            {!item.removed ? (
              <Button
                disabled={command.blocked}
                variant="secondary"
                onClick={() => {
                  setRemove(item.content_id);
                  setReason("");
                }}
              >
                {zh ? "移除" : "Remove"}
              </Button>
            ) : (
              <Button
                disabled={
                  command.blocked || item.ancestor_hidden || item.withdrawn
                }
                variant="secondary"
                onClick={() => void act(item, "restore")}
              >
                {zh ? "恢复" : "Restore"}
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => {
                setAudit(false);
                setInspect({ id: item.content_id, kind: "identity" });
              }}
            >
              {zh ? "查看真实身份" : "View identity"}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setAudit(false);
                setInspect({ id: item.content_id, kind: "revisions" });
              }}
            >
              {zh ? "修改记录" : "Revisions"}
            </Button>
          </div>
          {remove === item.content_id ? (
            <form
              className={styles.form}
              onSubmit={(e) => {
                e.preventDefault();
                void act(item, "remove");
              }}
            >
              <label>
                {zh ? "移除原因（必填）" : "Removal reason (required)"}
                <textarea
                  aria-label={
                    zh ? "移除原因（必填）" : "Removal reason (required)"
                  }
                  value={reason}
                  required
                  maxLength={1000}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <Button
                type="submit"
                disabled={command.blocked || !reason.trim()}
              >
                {zh ? "确认移除" : "Confirm removal"}
              </Button>
              <Button variant="secondary" onClick={() => setRemove(undefined)}>
                {zh ? "取消" : "Cancel"}
              </Button>
            </form>
          ) : null}
          {inspect?.id === item.content_id ? (
            <SensitivePanel
              key={item.content_id + inspect.kind}
              activityId={activityId}
              contentId={item.content_id}
              kind={inspect.kind}
              onClose={() => setInspect(undefined)}
            />
          ) : null}
        </article>
      ))}
      {state.data.next_cursor ? (
        <Button onClick={() => setPages((n) => n + 1)}>
          {zh ? "加载更多监管内容" : "Load more moderation content"}
        </Button>
      ) : null}
    </section>
  );
}
function SensitivePanel({
  activityId,
  contentId,
  kind,
  onClose,
}: {
  activityId: string;
  contentId?: string;
  kind: "identity" | "revisions" | "audit";
  onClose: () => void;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN",
    { read } = useDiscussionTransport();
  const [pages, setPages] = useState(1);
  const state = useDiscussionLoad(
    async (signal) => {
      if (kind === "identity")
        return {
          identity: await read<DiscussionIdentity>(
            discussionPath(
              activityId,
              `/moderation/contents/${contentId}/identity`,
            ),
            signal,
          ),
          items: [],
          next_cursor: null,
        };
      let items: (DiscussionRevision | DiscussionAudit)[] = [],
        cursor: string | null = null;
      for (let n = 0; n < pages; n++) {
        const r: DiscussionPage<DiscussionRevision | DiscussionAudit> =
          await read<DiscussionPage<DiscussionRevision | DiscussionAudit>>(
            discussionPagePath(
              discussionPath(
                activityId,
                kind === "audit"
                  ? "/moderation/audit"
                  : `/moderation/contents/${contentId}/revisions`,
              ),
              cursor,
            ),
            signal,
          );
        items.push(...r.items);
        cursor = r.next_cursor;
        if (!cursor) break;
      }
      return { identity: undefined, items, next_cursor: cursor };
    },
    [activityId, contentId, kind, pages],
    true,
  );
  return (
    <aside
      className={styles.sensitive}
      aria-label={zh ? "后台受限信息" : "Restricted information"}
    >
      <Button variant="secondary" onClick={onClose}>
        {zh ? "关闭受限信息" : "Close restricted information"}
      </Button>
      {state.error ? (
        <p role="alert">{discussionError(state.error, zh)}</p>
      ) : null}
      {state.loading ? (
        <p role="status">{zh ? "正在验证…" : "Verifying…"}</p>
      ) : null}
      {state.data?.identity ? (
        <>
          <h3>{zh ? "发布时身份" : "Identity at publication"}</h3>
          <p>{state.data.identity.account_id}</p>
          {state.data.identity.publication_identity.map((r, i) => (
            <p key={i}>
              {r.display_name} · {r.stable_roster_key}
            </p>
          ))}
          <h3>{zh ? "当前有效名单" : "Current roster identity"}</h3>
          {state.data.identity.current_identity.length ? (
            state.data.identity.current_identity.map((r, i) => (
              <p key={i}>
                {r.display_name} · {r.stable_roster_key}
              </p>
            ))
          ) : (
            <p>{zh ? "当前无有效名单身份" : "No current roster identity"}</p>
          )}
        </>
      ) : null}
      {state.data?.items.map((item, i) => (
        <article key={i}>
          <p className={styles.meta}>{item.created_at}</p>
          {"action" in item ? (
            <>
              <p>
                {item.action} · {item.actor_account_id}
              </p>
              <p>{item.reason}</p>
              <p>
                {zh ? "目标" : "Target"} · {item.target_id}
              </p>
            </>
          ) : (
            <>
              <h3>
                {item.title} · v{item.version}
              </h3>
              <p className={styles.body}>{item.body}</p>
            </>
          )}
        </article>
      ))}
      {state.data?.next_cursor ? (
        <Button onClick={() => setPages((n) => n + 1)}>
          {zh ? "加载更多记录" : "Load more records"}
        </Button>
      ) : null}
    </aside>
  );
}
