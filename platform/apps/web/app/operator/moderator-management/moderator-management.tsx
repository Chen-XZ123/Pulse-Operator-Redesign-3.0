"use client";
import { useState } from "react";
import {
  discussionPath,
  discussionPagePath,
  type DiscussionActivity,
  type DiscussionPage,
  type DiscussionSummary,
  type DiscussionCandidate,
  type DiscussionGrantSummary,
} from "@classroom-tool/api-client";
import { Button } from "../../_components/ui";
import { useI18n } from "../../_components/i18n";
import {
  useDiscussionTransport,
  useDiscussionLoad,
  useDiscussionCommand,
  discussionError,
} from "../../_components/after-class-discussion/use-discussion";
import { CommandStatus } from "../../_components/after-class-discussion/command-status";
import styles from "../../_components/after-class-discussion/discussion.module.css";
export function ModeratorManagement({ courseId }: { courseId: string }) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN",
    { read } = useDiscussionTransport();
  const [selected, setSelected] = useState("");
  const list = useDiscussionLoad(
    async (signal) => {
      let items: DiscussionActivity[] = [],
        cursor: string | null = null;
      do {
        const r: DiscussionPage<DiscussionActivity> = await read<
          DiscussionPage<DiscussionActivity>
        >(discussionPagePath("/v1/after-class-discussions", cursor), signal);
        items.push(...r.items.filter((i) => i.course_id === courseId));
        cursor = r.next_cursor;
      } while (cursor);
      return Promise.all(
        items.map((i) =>
          read<DiscussionSummary>(
            discussionPath(i.activity_id, "/summary"),
            signal,
          ),
        ),
      );
    },
    [courseId],
  );
  const activity = selected || list.data?.[0]?.activity_id;
  return (
    <section className={styles.page}>
      <h2>{zh ? "Moderator 管理" : "Moderator management"}</h2>
      <p>
        {zh
          ? "从本课程名单选择已有账号，分配指定讨论区的监管职责；保留原学生身份。"
          : "Select existing accounts from this course roster and assign a specific discussion. Student access is preserved."}
      </p>
      {list.error ? (
        <p role="alert">{discussionError(list.error, zh)}</p>
      ) : null}
      {list.data?.length ? (
        <>
          <label className={styles.form}>
            {zh ? "监管活动" : "Discussion to moderate"}
            <select
              aria-label={zh ? "监管活动" : "Discussion to moderate"}
              value={activity}
              onChange={(e) => setSelected(e.target.value)}
            >
              {list.data.map((i) => (
                <option key={i.activity_id} value={i.activity_id}>
                  {i.class_title}
                </option>
              ))}
            </select>
          </label>
          {activity && list.data.some((i) => i.activity_id === activity) ? (
            <ModeratorAssignment
              key={courseId + ":" + activity}
              activityId={activity}
            />
          ) : null}
        </>
      ) : (
        <p>
          {zh
            ? "当前课程暂无可分配的讨论区。请先在长期活动的讨论列表创建。"
            : "No discussions in this course. Create one from ongoing activities first."}
        </p>
      )}
    </section>
  );
}
function ModeratorAssignment({ activityId }: { activityId: string }) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN",
    { read } = useDiscussionTransport();
  const [candidatePages, setCandidatePages] = useState(1),
    [grantPages, setGrantPages] = useState(1),
    [account, setAccount] = useState("");
  const state = useDiscussionLoad(
    async (signal) => {
      async function pages<T>(suffix: string, count: number) {
        let items: T[] = [],
          cursor: string | null = null;
        for (let n = 0; n < count; n++) {
          const r: DiscussionPage<T> = await read<DiscussionPage<T>>(
            discussionPagePath(discussionPath(activityId, suffix), cursor),
            signal,
          );
          items.push(...r.items);
          cursor = r.next_cursor;
          if (!cursor) break;
        }
        return { items, cursor };
      }
      return {
        candidates: await pages<DiscussionCandidate>(
          "/moderator-candidates",
          candidatePages,
        ),
        grants: await pages<DiscussionGrantSummary>(
          "/grant-summaries",
          grantPages,
        ),
      };
    },
    [activityId, candidatePages, grantPages],
    true,
  );
  const command = useDiscussionCommand(`teacher:${activityId}:grants`, () => {
    setAccount("");
    state.refresh();
  });
  return (
    <>
      <CommandStatus command={command} />
      {state.error ? (
        <p role="alert">{discussionError(state.error, zh)}</p>
      ) : null}
      {state.data ? (
        <>
          <form
            className={styles.form}
            onSubmit={(e) => {
              e.preventDefault();
              if (
                !state.data?.candidates.items.some(
                  (c) => c.account_id === account && c.eligible,
                )
              )
                return;
              void command.send(discussionPath(activityId, "/grants"), {
                account_id: account,
                active: true,
              });
            }}
          >
            <label>
              {zh ? "选择学生账号" : "Select student account"}
              <select
                aria-label={zh ? "选择学生账号" : "Select student account"}
                required
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                disabled={command.blocked}
              >
                <option value="">
                  {zh ? "选择名单账号" : "Choose roster account"}
                </option>
                {state.data.candidates.items.map((c) => (
                  <option
                    key={c.roster_member_id}
                    value={c.account_id ?? c.roster_member_id}
                    disabled={!c.eligible || !c.account_id}
                  >
                    {c.display_name} · {c.stable_roster_key}
                    {!c.account_id
                      ? zh
                        ? " · 未绑定账号"
                        : " · No account"
                      : !c.eligible
                        ? zh
                          ? " · 当前不可授予"
                          : " · Ineligible"
                        : ""}
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit" disabled={command.blocked || !account}>
              {zh ? "分配监管职责" : "Assign moderation"}
            </Button>
          </form>
          {state.data.candidates.cursor ? (
            <Button onClick={() => setCandidatePages((n) => n + 1)}>
              {zh ? "加载更多候选" : "Load more candidates"}
            </Button>
          ) : null}
          <h3>{zh ? "当前职责" : "Current assignments"}</h3>
          {!state.data.grants.items.length ? (
            <p>{zh ? "尚未分配" : "No assignments yet"}</p>
          ) : null}
          {state.data.grants.items.map((g) => (
            <article key={g.account_id} className={styles.card}>
              <strong>
                {g.display_name ??
                  (zh ? "无本课名单映射" : "No course roster mapping")}
              </strong>
              <p>{g.stable_roster_key ?? g.account_id}</p>
              <p className={styles.meta}>
                {zh
                  ? "当前已分配，名单变化不会自动撤销职责。"
                  : "Currently assigned. Roster changes do not automatically revoke this moderator role."}
              </p>
              <Button
                variant="secondary"
                disabled={command.blocked}
                onClick={() =>
                  void command.send(discussionPath(activityId, "/grants"), {
                    account_id: g.account_id,
                    active: false,
                  })
                }
              >
                {zh ? "撤销职责" : "Revoke moderator role"}
              </Button>
            </article>
          ))}
          {state.data.grants.cursor ? (
            <Button onClick={() => setGrantPages((n) => n + 1)}>
              {zh ? "加载更多职责" : "Load more assignments"}
            </Button>
          ) : null}
        </>
      ) : state.loading ? (
        <p role="status">
          {zh ? "正在验证课程权限…" : "Checking course access…"}
        </p>
      ) : null}
    </>
  );
}
