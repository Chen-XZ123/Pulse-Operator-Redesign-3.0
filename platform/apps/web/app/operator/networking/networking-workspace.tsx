"use client";
import { useEffect, useRef, useState } from "react";
import {
  loadNetworkingTeacherGraph,
  networkingTeacherPath,
  type NetworkingTeacherGraph,
  type NetworkingTeacherLog,
} from "@classroom-tool/api-client/networking-teacher";
import { Button } from "../../_components/ui";
import { useI18n } from "../../_components/i18n";
import { navigateDiscussion } from "../../_components/after-class-discussion/routes";
import { useNetworkingTeacher } from "./use-networking-teacher";
import { networkingHref, type NetworkingTab } from "./routes";
import { TeacherGraph } from "./teacher-graph";
import styles from "./networking.module.css";
export function NetworkingWorkspace({ tab }: { tab: NetworkingTab }) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  const teacher = useNetworkingTeacher();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [tab]);
  const go = (next?: NetworkingTab) =>
    navigateDiscussion(networkingHref(new URL(window.location.href), next));
  const activity = teacher.overview?.activity;
  const labels = {
    closed: zh ? "未开放" : "Not open",
    open: zh ? "开放中" : "Open",
    paused: zh ? "已暂停" : "Paused",
  };
  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1
            ref={heading}
            tabIndex={-1}
            id="operator-selected-workspace-heading"
          >
            Speed Networking
          </h1>
          <p>
            {zh
              ? "全平台常驻交流活动。"
              : "An ongoing activity across all courses."}
          </p>
        </div>
        <Button variant="secondary" onClick={() => go()}>
          {zh ? "返回长期活动" : "Back to activities"}
        </Button>
      </header>
      <nav
        className={styles.tabs}
        aria-label={zh ? "社交管理" : "Networking management"}
      >
        {(["overview", "connections", "log"] as const).map((t, i) => (
          <Button
            key={t}
            variant={tab === t ? "primary" : "secondary"}
            aria-current={tab === t ? "page" : undefined}
            onClick={() => go(t)}
          >
            {
              (zh
                ? ["活动概览", "连接图", "连接日志"]
                : ["Overview", "Connection graph", "Connection log"])[i]
            }
          </Button>
        ))}
      </nav>
      {teacher.denied ? (
        <p role="alert">
          {zh
            ? "当前会话无教师访问权限，请重新登录或联系管理员。"
            : "This session cannot access teacher data. Sign in again or contact an administrator."}
        </p>
      ) : (
        <>
          {teacher.error ? (
            <div role="alert">
              <p>
                {zh
                  ? "无法读取活动，请刷新重试。"
                  : "Unable to load this activity. Please refresh."}
              </p>
              <Button onClick={() => void teacher.refresh()}>
                {zh ? "刷新活动" : "Refresh activity"}
              </Button>
            </div>
          ) : null}
          {!teacher.overview && teacher.loading ? (
            <p role="status">{zh ? "正在读取活动…" : "Loading activity…"}</p>
          ) : null}
          {teacher.overview ? (
            <>
              {tab === "overview" ? (
                <>
                  <section className={styles.panel}>
                    <div className={styles.header}>
                      <div>
                        <h2>
                          {zh ? "活动状态" : "Activity status"}{" "}
                          <span className={styles.badge}>
                            {labels[activity!.state]}
                          </span>
                        </h2>
                        <p>
                          {activity!.state === "closed"
                            ? zh
                              ? "开放后，学生可以自主参与，并在双方同意后交换微信号。"
                              : "Once open, students can choose to participate and exchange WeChat details by mutual consent."
                            : activity!.state === "paused"
                              ? zh
                                ? "暂停新参与、发起和接受邀请；已有连接保留，邀请按原时间到期。"
                                : "New participation and invitations are paused. Existing connections remain; invitations keep their expiry time."
                              : zh
                                ? "学生自主参与；需要暂时停止新的认识时，可以暂停活动。"
                                : "Students participate voluntarily. Pause the activity when new connections need to stop."}
                        </p>
                      </div>
                      <Button
                        disabled={
                          teacher.busy || teacher.loading || !!teacher.pending
                        }
                        onClick={() =>
                          void teacher.control({
                            op: "control",
                            state:
                              activity!.state === "open" ? "paused" : "open",
                            expectedVersion: activity!.version,
                          })
                        }
                      >
                        {teacher.busy
                          ? zh
                            ? "正在提交…"
                            : "Submitting…"
                          : activity!.state === "closed"
                            ? zh
                              ? "开放活动"
                              : "Open activity"
                            : activity!.state === "open"
                              ? zh
                                ? "暂停活动"
                                : "Pause activity"
                              : zh
                                ? "恢复活动"
                                : "Resume activity"}
                      </Button>
                    </div>
                    {teacher.pending ? (
                      <div role="status">
                        <p>
                          {zh
                            ? "有一项控制请求尚未确认结果，请恢复原请求。"
                            : "A control request is unresolved. Retry the original request."}
                        </p>
                        <Button
                          disabled={teacher.busy}
                          onClick={() => void teacher.control(teacher.pending!)}
                        >
                          {zh ? "恢复原请求" : "Retry original request"}
                        </Button>
                      </div>
                    ) : null}
                    {teacher.commandMessage ? (
                      <p role="status">
                        {
                          {
                            success: zh
                              ? "活动状态已更新。"
                              : "Activity state updated.",
                            conflict: zh
                              ? "状态已被其他操作改变，已刷新；请核对后重新选择操作。"
                              : "State changed elsewhere. Review the refreshed state before choosing an action.",
                            unknown: zh
                              ? "未能确认提交结果。恢复原请求不会重复执行。"
                              : "The result is unknown. Retrying the original request will not duplicate it.",
                            error: zh
                              ? "请求未完成，请核对当前状态。"
                              : "The request failed. Review the current state.",
                          }[teacher.commandMessage]
                        }
                      </p>
                    ) : null}
                  </section>
                  <h2>{zh ? "活动概况" : "Activity overview"}</h2>
                  <div className={styles.metrics}>
                    {(
                      [
                        [
                          "participants",
                          zh ? "当前参与人数" : "Current participants",
                        ],
                        [
                          "pendingInvitations",
                          zh ? "待处理邀请数" : "Pending invitations",
                        ],
                        [
                          "cumulativePairs",
                          zh ? "累计成功连接数" : "Historical unique pairs",
                        ],
                        [
                          "weeklyPairs",
                          zh ? "本周新增连接数" : "Unique pairs this week",
                        ],
                      ] as const
                    ).map(([key, label]) => (
                      <section className={styles.metric} key={key}>
                        <h3>{label}</h3>
                        <strong data-metric={key}>
                          {teacher.overview!.statistics[key]}
                        </strong>
                        <span>
                          {key === "participants"
                            ? zh
                              ? "人"
                              : "people"
                            : key === "pendingInvitations"
                              ? zh
                                ? "份"
                                : "invitations"
                              : zh
                                ? "对"
                                : "pairs"}
                        </span>
                      </section>
                    ))}
                  </div>
                  <section className={styles.panel}>
                    <h3>{zh ? "统计说明" : "About these statistics"}</h3>
                    <p>
                      {zh
                        ? "累计及本周连接按同学对去重。解除不扣历史统计，重连新增日志，同一窗口不重复计数。"
                        : "Historical and weekly counts use distinct pairs. Disconnecting preserves history; reconnecting adds a log event without counting the same pair twice in a window."}
                    </p>
                    <p>
                      {zh
                        ? "本周按北京时间周一 00:00 至下周一 00:00 统计。"
                        : "The week runs from Monday 00:00 to next Monday 00:00, Asia/Shanghai."}
                    </p>
                    <Button
                      variant="secondary"
                      disabled={teacher.loading}
                      onClick={() => void teacher.refresh()}
                    >
                      {zh ? "刷新统计" : "Refresh statistics"}
                    </Button>
                  </section>
                </>
              ) : tab === "connections" ? (
                <GraphSection read={teacher.read} zh={zh} />
              ) : (
                <LogSection read={teacher.read} zh={zh} />
              )}
            </>
          ) : null}
        </>
      )}
    </section>
  );
}
type Read = ReturnType<typeof useNetworkingTeacher>["read"];
function GraphSection({ read, zh }: { read: Read; zh: boolean }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [tick, setTick] = useState(0);
  const [graph, setGraph] = useState<NetworkingTeacherGraph>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    setGraph(undefined);
    setError(false);
    void loadNetworkingTeacherGraph(
      (path) => read<NetworkingTeacherGraph>(path, c.signal),
      filter,
    )
      .then((r) => {
        if (!c.signal.aborted) setGraph(r);
      })
      .catch(() => {
        if (!c.signal.aborted) setError(true);
      });
    return () => c.abort();
  }, [read, filter, tick]);
  return (
    <section className={styles.panel}>
      <div className={styles.header}>
        <h2>{zh ? "已建立的连接" : "Established connections"}</h2>
        <Button variant="secondary" onClick={() => setTick((n) => n + 1)}>
          {zh ? "刷新连接图" : "Refresh graph"}
        </Button>
      </div>
      <form
        className={styles.tools}
        onSubmit={(e) => {
          e.preventDefault();
          setFilter(query.trim().normalize("NFC"));
          setTick((n) => n + 1);
        }}
      >
        <label>
          {zh ? "精确姓名或学号" : "Exact name or student number"}
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={256}
          />
        </label>
        <Button type="submit">{zh ? "查询" : "Search"}</Button>
        {filter ? (
          <Button
            variant="secondary"
            onClick={() => {
              setQuery("");
              setFilter("");
            }}
          >
            {zh ? "清除筛选" : "Clear filter"}
          </Button>
        ) : null}
      </form>
      <p role="status">
        {filter
          ? zh
            ? `筛选态：${filter} · 仅显示匹配同学的相关连接`
            : `Filtered: ${filter} · only connections incident to matching people`
          : zh
            ? "完整图 · 全平台当前连接"
            : "Full graph · current connections across all courses"}
        {graph
          ? ` · ${graph.nodes.length} ${zh ? "位同学" : "people"} · ${graph.edges.length} ${zh ? "对连接" : "connections"}`
          : ""}
      </p>
      {error ? (
        <p role="alert">
          {zh
            ? "连接图未完整加载，或数据持续变化。请刷新重试。"
            : "The graph could not be fully loaded, or kept changing. Refresh to try again."}
        </p>
      ) : !graph ? (
        <p role="status">
          {zh ? "正在加载全部连接页…" : "Loading all connection pages…"}
        </p>
      ) : graph.edges.length ? (
        <TeacherGraph key={graph.version + filter} graph={graph} zh={zh} />
      ) : (
        <p>
          {filter
            ? zh
              ? "没有匹配的连接。"
              : "No matching connections."
            : zh
              ? "暂未建立连接。"
              : "No connections yet."}
        </p>
      )}
    </section>
  );
}
function LogSection({ read, zh }: { read: Read; zh: boolean }) {
  const [log, setLog] = useState<NetworkingTeacherLog>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [tick, setTick] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const lock = useRef(false);
  const load = async (after?: string) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(false);
    const c = controller.current!;
    try {
      const page = await read<NetworkingTeacherLog>(
        networkingTeacherPath("teacher/log", after ? { after } : {}),
        c.signal,
      );
      if (!c.signal.aborted)
        setLog((previous) => ({
          items: after
            ? [
                ...new Map(
                  [...(previous?.items ?? []), ...page.items].map((i) => [
                    i.eventId,
                    i,
                  ]),
                ).values(),
              ]
            : page.items,
          nextAfter: page.nextAfter,
        }));
    } catch {
      if (!c.signal.aborted) setError(true);
    } finally {
      if (!c.signal.aborted) {
        setBusy(false);
        lock.current = false;
      }
    }
  };
  useEffect(() => {
    const c = new AbortController();
    controller.current = c;
    lock.current = false;
    setLog(undefined);
    void load();
    return () => c.abort(); /* read and refresh define the page enumeration. */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [read, tick]);
  return (
    <section className={styles.panel}>
      <div className={styles.header}>
        <div>
          <h2>{zh ? "连接建立日志" : "Connection establishment log"}</h2>
          <p>
            {zh
              ? "按建立时间倒序 · 北京时间 · 解除后保留，重连新增记录"
              : "Newest first · Asia/Shanghai · disconnecting preserves history; reconnecting adds a new event"}
          </p>
        </div>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => setTick((n) => n + 1)}
        >
          {zh ? "刷新日志" : "Refresh log"}
        </Button>
      </div>
      {error ? (
        <p role="alert">
          {zh
            ? "日志加载失败，请重试。"
            : "Unable to load the log. Please retry."}
        </p>
      ) : null}
      {busy ? (
        <p role="status">{zh ? "正在读取日志…" : "Loading log…"}</p>
      ) : null}
      {log?.items.length ? (
        <div className={styles.tableWrap}>
          <table>
            <thead>
              <tr>
                {(zh
                  ? ["建立时间（北京时间）", "同学 A", "同学 B", "来源"]
                  : [
                      "Established (Asia/Shanghai)",
                      "Student A",
                      "Student B",
                      "Source",
                    ]
                ).map((t) => (
                  <th scope="col" key={t}>
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {log.items.map((i) => (
                <tr key={i.eventId} data-event={i.eventId}>
                  <td>
                    {new Date(i.establishedAt).toLocaleString(
                      zh ? "zh-CN" : "en-GB",
                      { timeZone: "Asia/Shanghai" },
                    )}
                  </td>
                  <td>
                    {i.source.realName}
                    <small>{i.source.studentNumber}</small>
                  </td>
                  <td>
                    {i.target.realName}
                    <small>{i.target.studentNumber}</small>
                  </td>
                  <td>
                    {
                      {
                        search: zh ? "姓名/学号搜索" : "Name / number search",
                        weekly: zh ? "每周推荐" : "Weekly recommendation",
                        second_degree: zh
                          ? "朋友推荐"
                          : "Friend recommendation",
                      }[i.channel]
                    }
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : log && !busy ? (
        <p>{zh ? "暂无连接建立记录。" : "No connection events yet."}</p>
      ) : null}
      {log?.nextAfter ? (
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => void load(log.nextAfter!)}
        >
          {zh ? "加载更多日志" : "Load more events"}
        </Button>
      ) : error && !log ? (
        <Button onClick={() => setTick((n) => n + 1)}>
          {zh ? "重试日志" : "Retry log"}
        </Button>
      ) : log ? (
        <p>
          {zh
            ? "已加载全部日志。新增事件请刷新。"
            : "All events loaded. Refresh for new events."}
        </p>
      ) : null}
    </section>
  );
}
