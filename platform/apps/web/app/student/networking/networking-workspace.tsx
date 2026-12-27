"use client";
import { useEffect, useState } from "react";
import { useNetworking } from "./use-networking";
import { Connections } from "./connections";
import { Discover } from "./discover";
import { ProfileSettings, VisibilitySettings } from "./settings";
import { useDiscussionLocation } from "../../_components/after-class-discussion/discussion-workspace";
import { navigateDiscussion } from "../../_components/after-class-discussion/routes";
import s from "./networking.module.css";
const tabs = {
  connections: "已认识",
  discover: "发现同学",
  invitations: "认识邀请",
  settings: "活动设置",
};
const menus = {
  profile: "个人资料",
  visibility: "可见性",
  preferences: "推送偏好",
  blocks: "屏蔽管理",
};
export function networkingHref(tab = "connections", settings?: string) {
  const url = new URL(window.location.href);
  url.searchParams.set("section", "networking");
  url.searchParams.set("tab", tab);
  if (settings && tab === "settings")
    url.searchParams.set("settings", settings);
  else url.searchParams.delete("settings");
  return url.pathname + url.search;
}
export function NetworkingWorkspace() {
  const state = useNetworking();
  const location = useDiscussionLocation();
  const raw = location?.searchParams.get("tab") ?? "connections";
  const tab = Object.hasOwn(tabs, raw)
    ? (raw as keyof typeof tabs)
    : "connections";
  const rawMenu = location?.searchParams.get("settings") ?? "profile";
  const menu = Object.hasOwn(menus, rawMenu)
    ? (rawMenu as keyof typeof menus)
    : "profile";
  const [consent, setConsent] = useState<Record<string, boolean>>({});
  const data = state.data;
  useEffect(() => {
    if (tab === "settings" || state.busy || state.unknown) return;
    const reconcile = () => {
      if (
        document.visibilityState === "visible" &&
        !document.activeElement?.matches("input,textarea,select")
      )
        void state.refresh();
    };
    const timer = window.setInterval(reconcile, 30000);
    window.addEventListener("focus", reconcile);
    document.addEventListener("visibilitychange", reconcile);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", reconcile);
      document.removeEventListener("visibilitychange", reconcile);
    };
  }, [tab, state.busy, state.unknown, state.refresh]);
  const navigate = (t: string, m?: string) =>
    navigateDiscussion(networkingHref(t, m));
  const channel = {
    search: "搜索",
    weekly: "系统推荐",
    second_degree: "朋友推荐",
  };
  const status = {
    pending: "待处理",
    accepted: "已接受",
    rejected: "已拒绝",
    withdrawn: "已撤回",
    invalidated: "已失效",
    expired: "已到期",
  };
  return (
    <section className={s.page} aria-label="学生长期社交">
      <button
        onClick={() => {
          const url = new URL(window.location.href);
          url.searchParams.set("section", "activities");
          url.searchParams.delete("tab");
          url.searchParams.delete("settings");
          navigateDiscussion(url.pathname + url.search);
        }}
      >
        ← 返回活动中心
      </button>
      <header className={s.header}>
        <div>
          <small>SPEED NETWORKING</small>
          <h1>认识新同学</h1>
          <p>从共同兴趣开始，也从共同认识的人开始。</p>
        </div>
        <button
          disabled={state.loading || state.busy}
          onClick={() => void state.refresh()}
        >
          刷新活动
        </button>
      </header>
      {data && (
        <div className={s.notice}>
          <strong>
            {data.me.activity.state === "open"
              ? "活动开放中"
              : data.me.activity.state === "paused"
                ? "活动已暂停"
                : "活动尚未开放"}
          </strong>{" "}
          · {data.me.profile?.participating ? "资料展示中" : "未参与"} ·
          全平台共同参与
          {data.me.activity.state !== "open" && (
            <p>
              暂不能加入、发送或接受邀请；仍可编辑资料和设置、退出、拒绝或撤回、解除连接及管理屏蔽。
            </p>
          )}
          {(!data.me.eligibility.eligible ||
            data.me.eligibility.identityConflict) && (
            <p>
              名单资格不可用或身份冲突，请联系老师核对。已有连接按当前账号权限保留。
            </p>
          )}
          {!data.me.profile?.participating && (
            <p>
              请在
              <button onClick={() => navigate("settings", "profile")}>
                个人资料
              </button>
              保存资料并主动加入。
            </p>
          )}
        </div>
      )}
      <nav className={s.tabs} aria-label="社交导航">
        {Object.entries(tabs).map(([id, label]) => (
          <button
            key={id}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => navigate(id)}
          >
            {label}
          </button>
        ))}
      </nav>
      {state.loading && <p role="status">正在读取活动…</p>}
      {state.error && (
        <p className={s.error} role="alert">
          {state.error}
        </p>
      )}
      {state.unknown && (
        <div className={s.notice}>
          <p>
            原操作保留在当前会话中，返回活动后可继续确认。刷新或关闭网页会清除本地私密草稿，请先确认结果。
          </p>
          <button disabled={state.busy} onClick={() => void state.command()}>
            确认原操作结果
          </button>
        </div>
      )}
      {data && (
        <div key={state.revision}>
          {tab === "connections" && <Connections state={state} data={data} />}{" "}
          {tab === "discover" && <Discover state={state} />}
          {tab === "invitations" && (
            <>
              <section className={s.card}>
                <h2>活动内提示</h2>
                <p>这是服务器提供的私有提示记录。</p>
                {data.notices.length ? (
                  data.notices.map((n) => (
                    <p key={n.noticeId}>
                      {n.kind === "accepted"
                        ? "一份认识邀请已被接受"
                        : "收到新的认识邀请"}{" "}
                      · {new Date(n.createdAt).toLocaleString("zh-CN")}
                    </p>
                  ))
                ) : (
                  <p>暂无提示。</p>
                )}
              </section>
              <h2>认识邀请</h2>
              {!data.invitations.length && <p>暂无认识邀请。</p>}
              {data.invitations.map((i) => (
                <article key={i.invitationId} className={s.card}>
                  <h3>
                    {i.direction === "incoming" ? "收到" : "发出"} ·{" "}
                    {i.target.realName} <small>{i.target.studentNumber}</small>
                  </h3>
                  <p>
                    {status[i.state]} · {channel[i.channel]}
                    {i.sourceContext && "friendIdentity" in i.sourceContext
                      ? ` · ${i.sourceContext.friendIdentity.realName}`
                      : ""}
                  </p>
                  <p>
                    到期时间：{new Date(i.expiresAt).toLocaleString("zh-CN")}
                  </p>
                  {i.message && <p data-private="message">{i.message}</p>}
                  {i.state === "pending" && (
                    <>
                      {i.direction === "incoming" && (
                        <label>
                          <input
                            type="checkbox"
                            checked={!!consent[i.invitationId]}
                            onChange={(e) =>
                              setConsent({
                                ...consent,
                                [i.invitationId]: e.target.checked,
                              })
                            }
                          />
                          我同意接受后交换微信
                        </label>
                      )}
                      <div className={s.actions}>
                        {i.direction === "incoming" ? (
                          <>
                            <button
                              className={s.primary}
                              disabled={
                                !consent[i.invitationId] ||
                                state.busy ||
                                state.unknown ||
                                data.me.activity.state !== "open" ||
                                !data.me.profile?.participating ||
                                !data.me.eligibility.eligible ||
                                data.me.eligibility.identityConflict
                              }
                              onClick={() =>
                                void state.command({
                                  op: "accept",
                                  invitationId: i.invitationId,
                                  exchangeConsent: true,
                                })
                              }
                            >
                              接受并交换微信
                            </button>
                            <button
                              disabled={state.busy || state.unknown}
                              onClick={() =>
                                void state.command({
                                  op: "reject",
                                  invitationId: i.invitationId,
                                })
                              }
                            >
                              拒绝
                            </button>
                          </>
                        ) : (
                          <button
                            disabled={state.busy || state.unknown}
                            onClick={() =>
                              void state.command({
                                op: "withdraw",
                                invitationId: i.invitationId,
                              })
                            }
                          >
                            撤回邀请
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </article>
              ))}
            </>
          )}
          {tab === "settings" && (
            <div className={s.settings}>
              <nav className={s.menu} aria-label="活动设置">
                {Object.entries(menus).map(([id, label]) => (
                  <button
                    key={id}
                    aria-current={menu === id ? "page" : undefined}
                    onClick={() => navigate("settings", id)}
                  >
                    {label}
                  </button>
                ))}
              </nav>
              <div key={menu}>
                {menu === "profile" && (
                  <ProfileSettings state={state} data={data} />
                )}{" "}
                {(menu === "visibility" || menu === "preferences") && (
                  <VisibilitySettings
                    state={state}
                    data={data}
                    preferences={menu === "preferences"}
                  />
                )}{" "}
                {menu === "blocks" && (
                  <section className={s.card}>
                    <h2>屏蔽管理</h2>
                    <p>
                      解除屏蔽不会恢复连接或交换微信。历史身份可能与当前名单不同。
                    </p>
                    {data.blocks.length ? (
                      data.blocks.map((b) => (
                        <article key={b.targetId}>
                          <p>
                            {b.identity
                              ? `${b.identity.realName} · ${b.identity.studentNumber}（历史身份）`
                              : "已屏蔽账号（无可展示的历史身份）"}
                          </p>
                          <button
                            disabled={state.busy || state.unknown}
                            onClick={() =>
                              void state.command({
                                op: "unblock",
                                targetId: b.targetId,
                              })
                            }
                          >
                            解除屏蔽
                          </button>
                        </article>
                      ))
                    ) : (
                      <p>没有主动屏蔽的账号。</p>
                    )}
                  </section>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
