"use client";
import { useEffect, useRef, useState } from "react";
import type {
  NetworkingProfileDetail,
  NetworkingSearchResult,
  NetworkingRecommendations,
} from "@classroom-tool/api-client/networking-student";
import { networkingError, type NetworkingState } from "./use-networking";
import s from "./networking.module.css";
export function PersonDetails({
  state,
  id,
  sourceId,
  channel,
  onClose,
}: {
  state: NetworkingState;
  id: string;
  sourceId: string;
  channel: "search" | "weekly" | "second_degree";
  onClose: () => void;
}) {
  const [profile, setProfile] = useState<NetworkingProfileDetail>();
  const [error, setError] = useState("");
  const [consent, setConsent] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setProfile(undefined);
    setError("");
    void state
      .read<typeof profile>(
        `/profiles/${encodeURIComponent(id)}?sourceId=${encodeURIComponent(sourceId)}`,
      )
      .then((value) => {
        if (active && state.live()) setProfile(value);
      })
      .catch((e) => {
        if (active && state.live()) setError(networkingError(e));
      });
    return () => {
      active = false;
    };
  }, [id, sourceId, state.read, state.live]);
  const canInvite =
    state.data?.me.activity.state === "open" &&
    state.data.me.profile?.participating &&
    state.data.me.eligibility.eligible &&
    !state.data.me.eligibility.identityConflict;
  return (
    <section className={s.card} aria-label="同学资料">
      <button onClick={onClose}>关闭资料</button>
      {error && <p role="alert">{error}</p>}
      {!profile && !error && <p role="status">正在读取资料…</p>}
      {profile && (
        <>
          <h2>{profile.realName}</h2>
          <p>{profile.studentNumber}</p>
          <p>{profile.introduction}</p>
          <div className={s.tags}>
            {profile.interests.map((i) => (
              <span className={s.tag} key={JSON.stringify(i)}>
                {i.category} · {i.label}
              </span>
            ))}
          </div>
          {profile.cooldownUntil && (
            <p>
              可再次申请时间：
              {new Date(profile.cooldownUntil).toLocaleString("zh-CN")}
            </p>
          )}
          {profile.pendingInvitationId && (
            <p>双方已有待处理邀请，请前往认识邀请。</p>
          )}
          <label>
            邀请附言（选填，最多100字）
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            我同意在对方接受后交换微信
          </label>
          <div className={s.actions}>
            <button
              className={s.primary}
              disabled={
                !canInvite ||
                !consent ||
                !!profile.cooldownUntil ||
                !!profile.pendingInvitationId ||
                state.busy ||
                state.unknown ||
                [...message.trim().normalize("NFC")].length > 100
              }
              onClick={async () => {
                if (
                  await state.command({
                    op: "invite",
                    targetId: id,
                    sourceId,
                    channel,
                    exchangeConsent: true,
                    message,
                  })
                )
                  onClose();
              }}
            >
              发送认识邀请
            </button>
            <button
              disabled={state.busy || state.unknown}
              onClick={async () => {
                if (
                  window.confirm("屏蔽这位同学？双方将无法互相发现和邀请。") &&
                  (await state.command({ op: "block", targetId: id }))
                )
                  onClose();
              }}
            >
              屏蔽
            </button>
          </div>
        </>
      )}
    </section>
  );
}
export function Discover({ state }: { state: NetworkingState }) {
  const [recommendations, setRecommendations] =
    useState<NetworkingRecommendations>();
  const [results, setResults] = useState<NetworkingSearchResult[]>();
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<{
    person: NetworkingSearchResult;
    channel: "search" | "weekly";
  }>();
  const generation = useRef(0);
  useEffect(() => {
    let active = true;
    setRecommendations(undefined);
    void state
      .read<NetworkingRecommendations>("/recommendations")
      .then((v) => {
        if (active && state.live()) setRecommendations(v);
      })
      .catch((e) => {
        if (active && state.live()) setError(networkingError(e));
      });
    return () => {
      active = false;
      generation.current++;
    };
  }, [state.read, state.live]);
  async function search() {
    const ticket = ++generation.current;
    setSelected(undefined);
    setResults(undefined);
    setError("");
    if (!query.trim()) return;
    setLoading(true);
    try {
      const v = await state.pages<NetworkingSearchResult>(
        `/search?query=${encodeURIComponent(query.trim().normalize("NFC"))}`,
      );
      if (ticket === generation.current && state.live()) setResults(v);
    } catch (e) {
      if (ticket === generation.current && state.live())
        setError(networkingError(e));
    } finally {
      if (ticket === generation.current) setLoading(false);
    }
  }
  const cards = (
    items: NetworkingSearchResult[],
    channel: "search" | "weekly",
  ) =>
    items.map((person) => (
      <article className={s.card} key={person.accountId}>
        <h3>
          {person.realName} <small>{person.studentNumber}</small>
        </h3>
        <p>{person.introduction}</p>
        <div className={s.tags}>
          {person.interests.map((i) => (
            <span key={JSON.stringify(i)} className={s.tag}>
              {i.category} · {i.label}
            </span>
          ))}
        </div>
        <button onClick={() => setSelected({ person, channel })}>
          查看资料 · {person.realName}
        </button>
      </article>
    ));
  return (
    <>
      <section className={s.card}>
        <h2>发现同学</h2>
        <p>
          每周五14:30（北京时间）更新，最多三人。本期名单固定、不补位；偏好影响以后新一期。
        </p>
        <form
          className={s.actions}
          onSubmit={(e) => {
            e.preventDefault();
            void search();
          }}
        >
          <label style={{ flex: 1 }}>
            精确姓名或学号
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (!e.target.value.trim()) {
                  generation.current++;
                  setResults(undefined);
                  setSelected(undefined);
                  setLoading(false);
                  setError("");
                }
              }}
              placeholder="输入完整名单姓名或学号"
            />
          </label>
          <button disabled={loading || !state.data?.me.profile?.participating}>
            搜索
          </button>
          <button
            type="button"
            onClick={() => {
              generation.current++;
              setQuery("");
              setResults(undefined);
              setSelected(undefined);
              setLoading(false);
              setError("");
            }}
          >
            清空搜索
          </button>
        </form>
      </section>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {loading && <p role="status">正在精确搜索…</p>}
      {selected && (
        <PersonDetails
          key={selected.person.sourceId}
          state={state}
          id={selected.person.accountId}
          sourceId={selected.person.sourceId}
          channel={selected.channel}
          onClose={() => setSelected(undefined)}
        />
      )}
      {results !== undefined && (
        <section>
          <h2>搜索结果</h2>
          {results.length ? (
            cards(results, "search")
          ) : (
            <p>没有可展示的精确匹配同学。请检查完整姓名或学号。</p>
          )}
        </section>
      )}
      <section>
        <h2>本期推荐</h2>
        {recommendations ? (
          <>
            {recommendations.period && (
              <small>
                本期：{new Date(recommendations.period).toLocaleString("zh-CN")}
              </small>
            )}
            {recommendations.items.length ? (
              cards(recommendations.items, "weekly")
            ) : (
              <p>本期暂无可展示的推荐。名单不足三人时按实际展示。</p>
            )}
          </>
        ) : (
          !error && <p role="status">正在读取本期推荐…</p>
        )}
      </section>
    </>
  );
}
