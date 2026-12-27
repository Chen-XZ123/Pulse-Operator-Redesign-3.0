"use client";
import { useEffect, useRef, useState } from "react";
import {
  discussionPath,
  discussionPagePath,
  type DiscussionActivity,
  type DiscussionContent,
  type AfterClassSnapshot,
  type DiscussionSummary,
  type DiscussionPage,
  type OperatorCourseList,
  type ClassSessionList,
} from "@classroom-tool/api-client";
import { useSessionWriteLease } from "../auth/use-write-lease";
import { storagePrefix } from "./use-discussion";
import { Button } from "../ui";
import { useI18n } from "../i18n";
import {
  buildDiscussionHref,
  parseDiscussionRoute,
  discussionListHref,
  navigateDiscussion,
  type DiscussionRouteTarget,
} from "./routes";
import {
  useDiscussionTransport,
  useDiscussionLoad,
  useDiscussionCommand,
  discussionError,
} from "./use-discussion";
import { CommandStatus } from "./command-status";
import { DiscussionComposer, type ComposerTarget } from "./composer";
import { ModerationPanel } from "./moderation/moderation-panel";
import type {
  DiscussionMaterialSlots,
  MaterialReferenceView,
} from "./material-slots";
import styles from "./discussion.module.css";
export function useDiscussionLocation() {
  const [url, setUrl] = useState<URL>();
  useEffect(() => {
    const update = () => setUrl(new URL(window.location.href));
    update();
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);
  return url;
}
export function DiscussionWorkspace({
  audience,
  slots = {},
  onBack,
  onProfile,
}: {
  audience: DiscussionRouteTarget["audience"];
  slots?: DiscussionMaterialSlots;
  onBack?: () => void;
  onProfile?: () => void;
}) {
  const url = useDiscussionLocation(),
    { locale } = useI18n(),
    zh = locale === "zh-CN";
  const target = url ? parseDiscussionRoute(url) : null;
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>
            {audience === "moderator"
              ? zh
                ? "监管活动"
                : "Moderation activities"
              : zh
                ? "讨论与答疑"
                : "Discussion & questions"}
          </h1>
          <p>
            {zh
              ? "按课堂交流问题，保留讨论与解决过程。"
              : "Discuss questions by class and follow their resolution."}
          </p>
        </div>
        {onBack ? (
          <Button variant="secondary" onClick={onBack}>
            {zh ? "返回长期活动" : "Back to activities"}
          </Button>
        ) : null}
      </header>
      {url?.searchParams.has("activity") && !target ? (
        <p role="alert">
          {zh
            ? "讨论地址无效，请从列表重新进入。"
            : "Invalid discussion link. Choose an activity below."}
        </p>
      ) : null}
      {target && target.audience === audience ? (
        <DiscussionArea
          key={audience + ":" + target.activity_id}
          target={target}
          slots={slots}
          {...(onProfile ? { onProfile } : {})}
        />
      ) : (
        <DiscussionList audience={audience} />
      )}
    </div>
  );
}
function DiscussionList({
  audience,
}: {
  audience: DiscussionRouteTarget["audience"];
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN",
    { read } = useDiscussionTransport();
  const [pages, setPages] = useState(1);
  const state = useDiscussionLoad(
    async (signal) => {
      let items: DiscussionActivity[] = [];
      let cursor: string | null = null,
        total = 0;
      for (let n = 0; n < pages; n++) {
        const r: DiscussionPage<DiscussionActivity> = await read<
          DiscussionPage<DiscussionActivity>
        >(
          discussionPagePath(
            audience === "moderator"
              ? "/v1/moderator/after-class-discussions"
              : "/v1/after-class-discussions",
            cursor,
          ),
          signal,
        );
        items.push(...r.items);
        cursor = r.next_cursor;
        total = r.total;
        if (!cursor) break;
      }
      const summaries = await Promise.all(
        items.map((i) =>
          read<DiscussionSummary>(
            discussionPath(i.activity_id, "/summary"),
            signal,
          ),
        ),
      );
      return { items, summaries, cursor, total };
    },
    [audience, pages],
  );
  return (
    <>
      {audience === "teacher" ? (
        <CreateDiscussion
          onCreated={(id) =>
            navigateDiscussion(
              buildDiscussionHref({ audience, activity_id: id }),
            )
          }
        />
      ) : null}
      {state.error ? (
        <p role="alert">
          {discussionError(state.error, zh)}{" "}
          <Button onClick={state.refresh}>{zh ? "重试" : "Retry"}</Button>
        </p>
      ) : null}
      {state.loading && !state.data ? (
        <p role="status">{zh ? "正在读取讨论区…" : "Loading discussions…"}</p>
      ) : null}
      {state.data && !state.data.items.length ? (
        <section className={styles.card}>
          <h2>
            {audience === "moderator"
              ? zh
                ? "暂无分配的监管活动"
                : "No assigned activities"
              : zh
                ? "暂无讨论区"
                : "No discussions yet"}
          </h2>
          <p>
            {zh
              ? "讨论区由教师显式创建。"
              : "Teachers create discussion areas explicitly."}
          </p>
        </section>
      ) : null}
      <div className={styles.grid}>
        {state.data?.items.map((item, i) => (
          <article key={item.activity_id} className={styles.card}>
            <span className={styles.badge}>
              {item.open
                ? zh
                  ? "开放讨论"
                  : "Open"
                : zh
                  ? "已关闭 · 只读"
                  : "Closed · read only"}
            </span>
            <h2>{state.data!.summaries[i]!.class_title}</h2>
            <p className={styles.meta}>
              {state.data!.summaries[i]!.course_name}
              {state.data!.summaries[i]!.week
                ? ` · ${zh ? "第" : "Week "}${state.data!.summaries[i]!.week}${zh ? "周" : ""}`
                : ""}
            </p>
            <Button
              onClick={() =>
                navigateDiscussion(
                  buildDiscussionHref({
                    audience,
                    activity_id: item.activity_id,
                  }),
                )
              }
            >
              {audience === "moderator"
                ? zh
                  ? "进入监管"
                  : "Open moderation"
                : zh
                  ? "进入讨论"
                  : "Open discussion"}
            </Button>
          </article>
        ))}
      </div>
      {state.data?.cursor ? (
        <Button onClick={() => setPages((n) => n + 1)}>
          {zh ? "加载更多讨论区" : "Load more discussions"}
        </Button>
      ) : null}
    </>
  );
}
function CreateDiscussion({ onCreated }: { onCreated: (id: string) => void }) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN",
    { read } = useDiscussionTransport();
  const [course, setCourse] = useState("");
  const [classId, setClassId] = useState("");
  const courses = useDiscussionLoad(
    (signal) => read<OperatorCourseList>("/v1/operator/courses", signal),
    [],
  );
  const selected =
    course ||
    courses.data?.courses.find((c) => c.operator_label === "Teacher")
      ?.course_id ||
    "";
  const classes = useDiscussionLoad(
    (signal) =>
      selected
        ? read<ClassSessionList>(
            `/v1/operator/courses/${selected}/class-sessions`,
            signal,
          )
        : Promise.resolve({ class_sessions: [] }),
    [selected],
  );
  const command = useDiscussionCommand(
    `teacher:create:${selected}`,
    () => undefined,
  );
  useEffect(() => {
    if (command.receipt?.activity_id)
      onCreated(String(command.receipt.activity_id));
  }, [command.receipt, onCreated]);
  return (
    <section className={styles.card}>
      <h2>{zh ? "创建课堂讨论区" : "Create a class discussion"}</h2>
      <form
        className={styles.filters}
        onSubmit={(e) => {
          e.preventDefault();
          void command.send(
            `/v1/operator/courses/${selected}/class-sessions/${classId}/after-class-discussion`,
            {},
          );
        }}
      >
        <label>
          {zh ? "课程" : "Course"}
          <select
            aria-label={zh ? "课程" : "Course"}
            value={selected}
            onChange={(e) => {
              setCourse(e.target.value);
              setClassId("");
            }}
            disabled={command.blocked}
          >
            {courses.data?.courses
              .filter((c) => c.operator_label === "Teacher")
              .map((c) => (
                <option key={c.course_id} value={c.course_id}>
                  {c.display_name}
                </option>
              ))}
          </select>
        </label>
        <label>
          {zh ? "课堂" : "Class"}
          <select
            aria-label={zh ? "课堂" : "Class"}
            required
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
            disabled={command.blocked || classes.loading}
          >
            <option value="">{zh ? "选择课堂" : "Choose class"}</option>
            {classes.data?.class_sessions.map((c) => (
              <option key={c.class_session_id} value={c.class_session_id}>
                {c.title}
              </option>
            ))}
          </select>
        </label>
        <Button
          type="submit"
          disabled={
            command.blocked ||
            !classId ||
            !classes.data?.class_sessions.some(
              (c) => c.class_session_id === classId,
            )
          }
        >
          {zh ? "创建或进入已有讨论" : "Create or open discussion"}
        </Button>
      </form>
      <CommandStatus command={command} />
      {classes.error || courses.error ? (
        <p role="alert">
          {discussionError(classes.error || courses.error, zh)}
        </p>
      ) : null}
    </section>
  );
}
function DiscussionArea({
  target,
  slots,
  onProfile,
}: {
  target: DiscussionRouteTarget;
  slots: DiscussionMaterialSlots;
  onProfile?: () => void;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN",
    { read } = useDiscussionTransport();
  const { activity_id: activityId, audience } = target;
  const [moderating, setModerating] = useState(audience === "moderator");
  const state = useDiscussionLoad(
    async (signal) => {
      const snapshot = await read<AfterClassSnapshot>(
        discussionPath(activityId),
        signal,
      );
      if (audience === "moderator") {
        let cursor: string | null = null,
          assigned = false;
        do {
          const list: DiscussionPage<DiscussionActivity> = await read<
            DiscussionPage<DiscussionActivity>
          >(
            discussionPagePath("/v1/moderator/after-class-discussions", cursor),
            signal,
          );
          assigned ||= list.items.some((i) => i.activity_id === activityId);
          cursor = list.next_cursor;
        } while (cursor && !assigned);
        if (!assigned) throw new Error("access_changed");
      }
      return {
        snapshot,
        summary: await read<DiscussionSummary>(
          discussionPath(activityId, "/summary"),
          signal,
        ),
      };
    },
    [activityId, audience],
  );
  const command = useDiscussionCommand(
    `${audience}:${activityId}:state`,
    state.refresh,
  );
  const snapshot = state.data?.snapshot;
  return (
    <>
      <Button
        variant="secondary"
        onClick={() => navigateDiscussion(discussionListHref(audience))}
      >
        {zh ? "返回讨论列表" : "Back to discussions"}
      </Button>
      {state.error ? (
        <p role="alert">
          {discussionError(state.error, zh)}{" "}
          <Button onClick={state.refresh}>{zh ? "重新验证" : "Recheck"}</Button>
        </p>
      ) : null}
      {state.data ? (
        <>
          <section className={styles.card}>
            <header className={styles.header}>
              <div>
                <h2>{state.data.summary.class_title}</h2>
                <p className={styles.meta}>{state.data.summary.course_name}</p>
              </div>
              <span className={styles.badge}>
                {snapshot!.open
                  ? zh
                    ? "讨论开放"
                    : "Discussion open"
                  : zh
                    ? "已关闭 · 学生只读"
                    : "Closed · student read only"}
              </span>
            </header>
            {audience === "teacher" && snapshot!.capabilities.can_manage ? (
              <div className={styles.actions}>
                <Button
                  disabled={command.blocked}
                  variant="secondary"
                  onClick={() =>
                    void command.send(discussionPath(activityId, "/state"), {
                      expected_version: snapshot!.version,
                      open: !snapshot!.open,
                    })
                  }
                >
                  {snapshot!.open
                    ? zh
                      ? "关闭讨论"
                      : "Close discussion"
                    : zh
                      ? "重新开放"
                      : "Reopen discussion"}
                </Button>
                {slots.Manager &&
                snapshot!.capabilities.supports_material_references ? (
                  <slots.Manager activityId={activityId} />
                ) : null}
              </div>
            ) : null}
            {audience === "teacher" && snapshot!.capabilities.can_moderate ? (
              <Button
                variant="secondary"
                onClick={() => setModerating((v) => !v)}
              >
                {moderating
                  ? zh
                    ? "返回公开讨论"
                    : "Public discussion"
                  : zh
                    ? "管理内容与记录"
                    : "Moderate content"}
              </Button>
            ) : null}
            <CommandStatus command={command} />
          </section>
          {moderating && snapshot!.capabilities.can_moderate ? (
            <ModerationPanel
              audience={audience}
              slots={slots}
              key={
                activityId +
                ":" +
                (target.thread_id ?? "") +
                ":" +
                (target.content_id ?? "")
              }
              activityId={activityId}
              {...(target.thread_id ? { threadId: target.thread_id } : {})}
              {...(target.content_id ? { contentId: target.content_id } : {})}
            />
          ) : audience !== "moderator" ? (
            <PublicDiscussion
              key={activityId + ":" + (target.thread_id ?? "list")}
              target={target}
              snapshot={snapshot!}
              slots={slots}
              onRefresh={state.refresh}
              {...(onProfile ? { onProfile } : {})}
            />
          ) : (
            <p role="status">
              {zh
                ? "监管权限已撤销。请返回列表。"
                : "Moderation access was revoked. Return to the list."}
            </p>
          )}
        </>
      ) : state.loading ? (
        <p role="status">{zh ? "正在读取…" : "Loading…"}</p>
      ) : null}
    </>
  );
}
function PublicDiscussion({
  target,
  snapshot,
  slots,
  onRefresh,
  onProfile,
}: {
  target: DiscussionRouteTarget;
  snapshot: AfterClassSnapshot;
  slots: DiscussionMaterialSlots;
  onRefresh: () => void;
  onProfile?: () => void;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN",
    { read } = useDiscussionTransport();
  const { activity_id: activityId, thread_id: threadId, audience } = target;
  const initial = () =>
    new URLSearchParams(
      typeof window === "undefined" ? "" : window.location.search,
    );
  const [q, setQ] = useState(() => initial().get("q") ?? ""),
    [filter, setFilter] = useState(() => initial().get("filter") ?? "all"),
    [mine, setMine] = useState(() => initial().get("mine") ?? "all"),
    [pages, setPages] = useState(() =>
      Math.max(1, Math.min(100, Number(initial().get("list_pages")) || 1)),
    );
  const lease = useSessionWriteLease();
  const editorKey =
    storagePrefix +
    lease?.accountId +
    ":" +
    lease?.id +
    ":" +
    audience +
    ":" +
    activityId +
    ":" +
    (threadId ?? "list") +
    ":editor";
  const [composer, setComposer] = useState<ComposerTarget>();
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(editorKey);
      if (raw) {
        const saved = JSON.parse(raw);
        if (["question", "answer", "comment"].includes(saved.kind))
          setComposer(saved);
      }
    } catch {
      /* A failed draft read never creates content. */
    }
  }, [editorKey]);
  const closeComposer = () => {
    sessionStorage.removeItem(editorKey);
    setComposer(undefined);
  };
  const state = useDiscussionLoad(
    async (signal) => {
      let items: DiscussionContent[] = [],
        cursor: string | null = null,
        total = 0;
      do {
        const r: DiscussionPage<DiscussionContent> = await read<
          DiscussionPage<DiscussionContent>
        >(
          discussionPagePath(
            discussionPath(
              activityId,
              threadId ? `/threads/${threadId}` : "/questions",
            ),
            cursor,
            threadId ? {} : { q, filter, mine },
          ),
          signal,
        );
        items.push(...r.items);
        cursor = r.next_cursor;
        total = r.total;
      } while (cursor && (threadId || items.length < pages * 50));
      return { items, cursor, total };
    },
    [activityId, threadId, q, filter, mine, pages],
  );
  const refresh = () => {
    state.refresh();
    onRefresh();
  };
  const command = useDiscussionCommand(
    `${audience}:${activityId}:actions`,
    refresh,
  );
  const go = (t: DiscussionRouteTarget) => {
    const p = new URL(buildDiscussionHref(t), window.location.origin);
    for (const [key, v] of Object.entries({ q, filter, mine }))
      if (v && v !== "all") p.searchParams.set(key, v);
    p.searchParams.set("list_pages", String(pages));
    const returnId =
      t.thread_id ?? threadId ?? initial().get("return_question");
    if (returnId) p.searchParams.set("return_question", returnId);
    navigateDiscussion(p.pathname + p.search);
  };
  const locatedTarget = useRef<string | undefined>(undefined);
  useEffect(() => {
    const returnId = !threadId ? initial().get("return_question") : null;
    if (returnId && state.data && locatedTarget.current !== returnId) {
      const element = document.getElementById("question-" + returnId);
      if (element) {
        locatedTarget.current = returnId;
        element.scrollIntoView({ block: "center" });
        element.focus({ preventScroll: true });
      }
    }
  }, [threadId, state.data]);
  useEffect(() => {
    if (target.content_id && state.data) {
      const e = document.getElementById("discussion-" + target.content_id);
      if (e) {
        e.scrollIntoView({ block: "center" });
        e.focus();
      }
    }
  }, [target.content_id, state.data]);
  useEffect(() => {
    if (threadId) return;
    const url = new URL(window.location.href);
    for (const [key, v] of Object.entries({ q, filter, mine })) {
      if (v && v !== "all") url.searchParams.set(key, v);
      else url.searchParams.delete(key);
    }
    window.history.replaceState(null, "", url);
  }, [q, filter, mine, threadId]);
  const question = state.data?.items.find((i) => i.kind === "question");
  const start = (t: ComposerTarget) => {
    sessionStorage.setItem(editorKey, JSON.stringify(t));
    setComposer(t);
  };
  const composerView = composer ? (
    <DiscussionComposer
      key={JSON.stringify(composer)}
      activityId={activityId}
      audience={audience}
      target={composer}
      defaultIdentity={snapshot.default_identity_mode}
      enabled={snapshot.capabilities.can_post}
      supportsReferences={snapshot.capabilities.supports_material_references}
      slots={slots}
      onSaved={(receipt) => {
        closeComposer();
        refresh();
        if (composer.kind === "question" && !composer.edit)
          go({
            audience,
            activity_id: activityId,
            thread_id: String(receipt.content_id),
          });
      }}
      onRefresh={refresh}
      onCancel={closeComposer}
      {...(onProfile ? { onProfile } : {})}
    />
  ) : null;
  const render = (item: DiscussionContent) => {
    const visible = item as DiscussionContent & {
      material_references?: MaterialReferenceView[];
    };
    const Links = slots.Links;
    return (
      <article
        key={item.content_id}
        id={"discussion-" + item.content_id}
        tabIndex={-1}
        className={
          item.kind === "answer"
            ? `${styles.answer} ${question?.accepted_answer_id === item.content_id ? styles.accepted : ""}`
            : undefined
        }
      >
        <div className={styles.badges}>
          {item.kind === "question" ? (
            <span className={styles.badge}>
              {item.accepted_answer_id
                ? zh
                  ? "已解决"
                  : "Resolved"
                : zh
                  ? "待解决"
                  : "Unresolved"}
            </span>
          ) : null}
          {item.featured ? (
            <span className={styles.badge}>{zh ? "精选" : "Featured"}</span>
          ) : null}
          {question?.accepted_answer_id === item.content_id ? (
            <span className={styles.badge}>{zh ? "已采纳" : "Accepted"}</span>
          ) : null}
        </div>
        {item.title ? <h2>{item.title}</h2> : null}
        <p className={styles.meta}>
          {item.author_label}
          {item.is_question_author
            ? zh
              ? " · 题主"
              : " · Question author"
            : ""}{" "}
          ·{" "}
          {item.identity_mode === "real"
            ? zh
              ? "实名"
              : "Real name"
            : item.identity_mode === "nickname"
              ? zh
                ? "昵称"
                : "Nickname"
              : zh
                ? "匿名"
                : "Anonymous"}
          {item.edited_at ? (zh ? " · 已编辑" : " · Edited") : ""}
          {item.reply_label
            ? ` · ${zh ? "回复" : "Reply to"} ${item.reply_label}`
            : ""}
        </p>
        <p className={styles.body}>
          {item.body ?? (zh ? "内容已撤回" : "Content withdrawn")}
        </p>
        {Links && visible.material_references?.length ? (
          <Links
            activityId={activityId}
            references={visible.material_references}
            origin={{
              audience,
              activity_id: activityId,
              thread_id: item.thread_id,
              content_id: item.content_id,
            }}
          />
        ) : null}
        <div className={styles.actions}>
          {snapshot.capabilities.can_post ? (
            <Button
              variant="secondary"
              onClick={() =>
                start({
                  kind: "comment",
                  parent_id:
                    item.kind === "comment" ? item.parent_id! : item.content_id,
                  ...(item.kind === "comment"
                    ? { reply_to_id: item.content_id }
                    : {}),
                })
              }
            >
              {item.kind === "comment"
                ? zh
                  ? "回复"
                  : "Reply"
                : zh
                  ? "添加评论"
                  : "Add comment"}
            </Button>
          ) : null}
          {snapshot.capabilities.can_post && item.is_self && !item.withdrawn ? (
            <>
              <Button
                variant="secondary"
                disabled={command.blocked}
                onClick={() => start({ kind: item.kind, edit: visible })}
              >
                {zh ? "编辑" : "Edit"}
              </Button>
              <Button
                variant="secondary"
                disabled={command.blocked}
                onClick={() =>
                  void command.send(
                    discussionPath(
                      activityId,
                      `/contents/${item.content_id}/withdraw`,
                    ),
                    { expected_version: item.version },
                  )
                }
              >
                {zh ? "撤回" : "Withdraw"}
              </Button>
            </>
          ) : null}
          {item.kind === "answer" && !item.withdrawn && question?.can_accept ? (
            <Button
              variant="secondary"
              disabled={command.blocked}
              onClick={() =>
                void command.send(
                  discussionPath(
                    activityId,
                    `/questions/${question.content_id}/accept`,
                  ),
                  {
                    expected_version: question.version,
                    answer_id:
                      question.accepted_answer_id === item.content_id
                        ? null
                        : item.content_id,
                  },
                )
              }
            >
              {question.accepted_answer_id === item.content_id
                ? zh
                  ? "取消采纳"
                  : "Unaccept"
                : zh
                  ? "采纳这条回答"
                  : "Accept answer"}
            </Button>
          ) : null}
        </div>
        {item.kind !== "comment" ? (
          <div className={styles.comments}>
            {state.data?.items
              .filter(
                (c) => c.kind === "comment" && c.parent_id === item.content_id,
              )
              .map(render)}
          </div>
        ) : null}
      </article>
    );
  };
  return (
    <>
      {threadId ? (
        <Button
          variant="secondary"
          onClick={() => go({ audience, activity_id: activityId })}
        >
          {zh ? "返回讨论区" : "Back to questions"}
        </Button>
      ) : (
        <section className={styles.card}>
          <div className={styles.filters}>
            <label>
              {zh ? "搜索帖子标题" : "Search question titles"}
              <input
                maxLength={200}
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPages(1);
                }}
              />
            </label>
            <label>
              {zh ? "问题状态" : "Question status"}
              <select
                aria-label={zh ? "问题状态" : "Question status"}
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setPages(1);
                }}
              >
                {[
                  ["all", "全部", "All"],
                  ["unresolved", "待解决", "Unresolved"],
                  ["resolved", "已解决", "Resolved"],
                  ["featured", "精选", "Featured"],
                ].map(([v, cn, en]) => (
                  <option key={v} value={v}>
                    {zh ? cn : en}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {zh ? "参与范围" : "Participation"}
              <select
                aria-label={zh ? "参与范围" : "Participation"}
                value={mine}
                onChange={(e) => {
                  setMine(e.target.value);
                  setPages(1);
                }}
              >
                {[
                  ["all", "全部", "All"],
                  ["questions", "我的提问", "My questions"],
                  ["participated", "我参与的", "Participated"],
                ].map(([v, cn, en]) => (
                  <option key={v} value={v}>
                    {zh ? cn : en}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {snapshot.capabilities.can_post ? (
            <Button onClick={() => start({ kind: "question" })}>
              {zh ? "提出问题" : "Ask a question"}
            </Button>
          ) : null}
        </section>
      )}
      <CommandStatus command={command} />
      {state.error ? (
        <p role="alert">
          {discussionError(state.error, zh)}{" "}
          <Button onClick={refresh}>{zh ? "刷新" : "Refresh"}</Button>
        </p>
      ) : null}
      {state.loading && !state.data ? (
        <p role="status">{zh ? "正在读取内容…" : "Loading content…"}</p>
      ) : null}
      {threadId && state.data ? (
        <section className={styles.card}>
          {question ? (
            render(question)
          ) : (
            <p role="status">
              {zh
                ? "问题当前不可见，请返回讨论区。"
                : "Question unavailable. Return to questions."}
            </p>
          )}
          <h2>{zh ? "回答" : "Answers"}</h2>
          {state.data.items.filter((i) => i.kind === "answer").map(render)}
          {snapshot.capabilities.can_post ? (
            <Button
              onClick={() => start({ kind: "answer", parent_id: threadId })}
            >
              {zh ? "写回答" : "Write an answer"}
            </Button>
          ) : null}
          {target.content_id &&
          !state.data.items.some((i) => i.content_id === target.content_id) ? (
            <p role="status">
              {zh
                ? "原内容当前不可见。"
                : "The linked content is no longer visible."}
            </p>
          ) : null}
        </section>
      ) : (
        state.data?.items.map((item) => (
          <article
            className={styles.card}
            key={item.content_id}
            id={"question-" + item.content_id}
            tabIndex={-1}
          >
            <span className={styles.badge}>
              {item.accepted_answer_id
                ? zh
                  ? "已解决"
                  : "Resolved"
                : zh
                  ? "待解决"
                  : "Unresolved"}
            </span>
            {item.featured ? (
              <span className={styles.badge}>{zh ? "精选" : "Featured"}</span>
            ) : null}
            <h2>
              <button
                className={styles.link}
                onClick={() =>
                  go({
                    audience,
                    activity_id: activityId,
                    thread_id: item.content_id,
                  })
                }
              >
                {item.title ?? (zh ? "内容已撤回" : "Content withdrawn")}
              </button>
            </h2>
            <p className={styles.meta}>{item.author_label}</p>
            <p>{item.body?.slice(0, 160)}</p>
          </article>
        ))
      )}
      {state.data && !state.data.items.length ? (
        <p>{zh ? "暂无符合条件的问题。" : "No matching questions."}</p>
      ) : null}
      {state.data?.cursor && !threadId ? (
        <Button onClick={() => setPages((n) => n + 1)}>
          {zh ? "加载更多问题" : "Load more questions"}
        </Button>
      ) : null}
      {composerView}
    </>
  );
}
