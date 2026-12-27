"use client";
import { useState } from "react";
import type { NetworkingInterest } from "@classroom-tool/api-client/networking-student";
import type { NetworkingState, Snapshot } from "./use-networking";
import s from "./networking.module.css";
export function InterestEditor({
  value,
  onChange,
}: {
  value: NetworkingInterest[];
  onChange: (v: NetworkingInterest[]) => void;
}) {
  const [category, setCategory] = useState("");
  const [label, setLabel] = useState("");
  const [error, setError] = useState("");
  function add() {
    const item = {
      category: category.trim().normalize("NFC"),
      label: label.trim().normalize("NFC"),
    };
    if (
      !item.category ||
      !item.label ||
      [...item.category].length > 24 ||
      [...item.label].length > 12 ||
      /\p{Cc}/u.test(item.category + item.label)
    ) {
      setError("类别需1–24字，标签需1–12字，不能包含控制字符。");
      return;
    }
    if (
      value.length >= 5 ||
      value.some((v) => v.category === item.category && v.label === item.label)
    ) {
      setError("最多五个不同兴趣。");
      return;
    }
    onChange([...value, item]);
    setLabel("");
    setError("");
  }
  return (
    <div>
      <div className={s.tags}>
        {value.map((v, i) => (
          <span className={s.tag} key={JSON.stringify(v)}>
            {v.category} · {v.label}{" "}
            <button
              type="button"
              aria-label={`删除${v.category}·${v.label}`}
              onClick={() => onChange(value.filter((_, index) => index !== i))}
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <div className={s.interests}>
        <label>
          类别（可自定义）
          <input
            list="networking-interest-categories"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          />
        </label>
        <datalist id="networking-interest-categories">
          <option value="运动" />
          <option value="艺术" />
          <option value="科技" />
          <option value="生活" />
        </datalist>
        <label>
          兴趣标签
          <input value={label} onChange={(e) => setLabel(e.target.value)} />
        </label>
        <button type="button" onClick={add}>
          添加兴趣
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function ProfileSettings({
  state,
  data,
}: {
  state: NetworkingState;
  data: Snapshot;
}) {
  const { profile, eligibility, activity } = data.me;
  const [interests, setInterests] = useState(profile?.interests ?? []);
  const [intro, setIntro] = useState(profile?.introduction ?? "");
  const [wechat, setWechat] = useState(profile?.wechat ?? "");
  const [sync, setSync] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className={s.card}>
      <h2>个人资料</h2>
      <p>
        姓名：
        {eligibility.identity?.realName ??
          profile?.realName ??
          "暂无有效名单身份"}
        　学号：
        {eligibility.identity?.studentNumber ?? profile?.studentNumber ?? "—"}
      </p>
      <small>姓名和学号来自老师导入的名单。</small>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (
            interests.length < 1 ||
            [...intro.trim().normalize("NFC")].length < 1 ||
            [...intro.trim().normalize("NFC")].length > 100 ||
            !wechat.trim() ||
            [...wechat.trim().normalize("NFC")].length > 128 ||
            /\s/u.test(wechat.trim())
          ) {
            setError(
              "请添加1–5个兴趣，填写1–100字介绍和不含空白的微信号（最多128字）。",
            );
            return;
          }
          void state.command({
            op: "profile",
            expectedVersion: profile?.version ?? 0,
            interests,
            introduction: intro,
            wechat,
            syncContacts: sync,
          });
        }}
      >
        <fieldset
          disabled={state.busy || state.unknown}
          style={{ border: 0, padding: 0 }}
        >
          <InterestEditor value={interests} onChange={setInterests} />
          <label>
            一句话介绍（最多100字）
            <textarea
              value={intro}
              onChange={(e) => setIntro(e.target.value)}
              required
            />
          </label>
          <label>
            微信号
            <input
              value={wechat}
              onChange={(e) => setWechat(e.target.value)}
              required
              autoComplete="off"
            />
          </label>
          <small>仅在双方明确同意并建立连接后交换。平台不验证微信归属。</small>
          <label>
            <input
              type="checkbox"
              checked={sync}
              onChange={(e) => setSync(e.target.checked)}
            />
            同时更新给所有已认识的同学
          </label>
          <p>更改微信会使待处理邀请失效；默认不更新已有联系人获得的微信。</p>
          {error && <p role="alert">{error}</p>}
          <button className={s.primary}>保存个人资料</button>
        </fieldset>
      </form>
      <hr />
      <h2>参与活动</h2>
      <p>
        {profile?.participating
          ? "资料展示中。关闭展示会退出活动并使待处理邀请失效，已有连接仍可查看。"
          : "尚未参与。先保存资料，再明确开启展示加入活动。"}
      </p>
      <button
        disabled={
          state.busy ||
          state.unknown ||
          !profile ||
          (!profile.participating &&
            (activity.state !== "open" ||
              !eligibility.eligible ||
              eligibility.identityConflict))
        }
        onClick={() => {
          if (!profile) return;
          if (
            profile.participating &&
            !window.confirm("关闭资料展示并退出活动？待处理邀请将失效。")
          )
            return;
          void state.command({
            op: "participation",
            expectedVersion: profile.version,
            participating: !profile.participating,
          });
        }}
      >
        {profile?.participating ? "关闭展示并退出" : "开启展示并加入"}
      </button>
    </div>
  );
}
export function VisibilitySettings({
  state,
  data,
  preferences = false,
}: {
  state: NetworkingState;
  data: Snapshot;
  preferences?: boolean;
}) {
  const [draft, setDraft] = useState(data.settings);
  return (
    <form
      className={s.card}
      onSubmit={(e) => {
        e.preventDefault();
        void state.command({
          op: "settings",
          expectedVersion: draft.version,
          preferences: draft.preferences,
          showRelationships: draft.showRelationships,
          allowRecommendation: draft.allowRecommendation,
          selectedConnectionIds: draft.selectedConnectionIds,
        });
      }}
    >
      <fieldset
        disabled={state.busy || state.unknown}
        style={{ border: 0, padding: 0 }}
      >
        <h2>{preferences ? "推送偏好" : "可见性"}</h2>
        {preferences ? (
          <>
            <p>
              偏好只影响以后新一期推荐，不替换本期名单。最多5项，留空使用个人兴趣。
            </p>
            <InterestEditor
              value={draft.preferences}
              onChange={(v) => setDraft({ ...draft, preferences: v })}
            />
          </>
        ) : (
          <>
            <label>
              <input
                type="checkbox"
                checked={draft.showRelationships}
                onChange={(e) =>
                  setDraft({ ...draft, showRelationships: e.target.checked })
                }
              />
              展示我选择的关系
            </label>
            <p>
              最多选择三位已认识同学。只有对方也允许推荐且当前符合参与资格，其他朋友才能看到。
            </p>
            {data.connections.map((c) => (
              <label key={c.connectionId}>
                <input
                  type="checkbox"
                  checked={draft.selectedConnectionIds.includes(c.connectionId)}
                  disabled={
                    !draft.selectedConnectionIds.includes(c.connectionId) &&
                    draft.selectedConnectionIds.length >= 3
                  }
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      selectedConnectionIds: e.target.checked
                        ? [...draft.selectedConnectionIds, c.connectionId]
                        : draft.selectedConnectionIds.filter(
                            (id) => id !== c.connectionId,
                          ),
                    })
                  }
                />
                {c.realName} · {c.studentNumber}
              </label>
            ))}
            <label>
              <input
                type="checkbox"
                checked={draft.allowRecommendation}
                onChange={(e) =>
                  setDraft({ ...draft, allowRecommendation: e.target.checked })
                }
              />
              允许朋友推荐我
            </label>
            <h3>当前推荐我的朋友</h3>
            {data.recommenders.items.length ? (
              data.recommenders.items.map((p) => (
                <p key={p.id}>
                  {p.name} · {p.studentNumber}
                </p>
              ))
            ) : (
              <p>目前没有朋友推荐你。</p>
            )}
          </>
        )}
        <button className={s.primary}>
          保存{preferences ? "偏好" : "可见性"}
        </button>
      </fieldset>
    </form>
  );
}
