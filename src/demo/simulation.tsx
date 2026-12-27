import { useEffect, useState } from "react";
import { Button } from "../../platform/apps/web/app/_components/ui";
import { useI18n } from "../../platform/apps/web/app/_components/i18n";
import { readState, saveState } from "./runtime";
import { seed, invalidate, type Trial, type Lesson } from "./teacher";
import { classRoster, checkIn } from "./records";
import { quizHeaders, removeQuiz, reviseExam, orderExams } from "./quiz";
import { removePoll, updatePoll } from "./poll";
import { time } from "./fixtures";

function useLesson(id: string) {
  const load = () => {
    const state = readState();
    const trial = state.trial ??= seed(state);
    return { state, trial, lesson: trial.lessons.find(r => r.id === id) };
  };
  const [value, set] = useState(load);
  useEffect(() => {
    const sync = () => set(load());
    sync();
    window.addEventListener("pulse-demo-state", sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener("pulse-demo-state", sync); window.removeEventListener("storage", sync); };
  }, [id]);
  function edit(fn: (s: Lesson, t: Trial) => void) {
    const { state, lesson, trial } = load();
    if (!lesson || lesson.phase === "completed") return;
    fn(lesson, trial);
    state.version++;
    saveState(state);
  }
  return { lesson: value.lesson?.id === id ? value.lesson : undefined, trial: value.trial, edit };
}
export function SimAttendance({ id, refresh }: { id: string; refresh: () => Promise<void>; }) {
  const { lesson: s, trial, edit } = useLesson(id);
  const zh = useI18n().locale === "zh-CN";
  if (!s) return null;
  const pupils = classRoster(trial, s);
  return <details style={{ marginTop: 12 }}>
    <summary>{zh ? "查看签到名单" : "View attendance list"}</summary>
    {pupils.map(p => {
      const absent = p.status === "未签到";
      const raised = s.tools.hands?.some((x: any) => x.key === p.key && ["raised", "acknowledged"].includes(x.state));
      return <div key={p.key} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBlock: 8 }}>
        <span>{p.name} · {zh ? p.status : absent ? "Absent" : "Present"}</span>
        {absent ? s.checkIn && <Button variant="secondary" onClick={() => {
          edit((row, t) => {
            checkIn(t, row, p.key);
          });
          void refresh();
        }}>{zh ? "模拟签到" : "Check in"}</Button> : s.phase === "active" && <Button variant="quiet" disabled={raised} onClick={() => edit(row => {
          (row.tools.hands ??= []).push({
            key: p.key, hand_raise_item_id: crypto.randomUUID(), hand_raise_instance_id: id, class_session_id: id,
            display_name: p.name, state: "raised", version: 1, projection_version: 1, raised_at: time(), acknowledged_at: null, served_at: null, withdrawn_at: null, cleared_at: null
          });
        })}>{raised ? (zh ? "已举手" : "Raised") : (zh ? "模拟举手" : "Raise hand")}</Button>}
      </div>;
    })}
  </details>;
}

export function SimTimer({ id }: { id: string; }) {
  const { lesson, edit } = useLesson(id);
  const [minutes, setMinutes] = useState("3");
  const [now, setNow] = useState(Date.now);
  const zh = useI18n().locale === "zh-CN";
  const end = lesson?.tools.timerEnd;
  useEffect(() => {
    if (!end) return;
    const interval = setInterval(() => { setNow(Date.now()); if (Date.now() >= end) clearInterval(interval); }, 500);
    return () => clearInterval(interval);
  }, [end]);
  const seconds = Math.max(0, Math.ceil((end - now) / 1000));
  const valid = Number.isInteger(+minutes) && +minutes >= 1 && +minutes <= 180;
  return <div>
    <strong>{zh ? "课堂计时器" : "Class timer"} {end ? (seconds ? Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0") : zh ? "时间到" : "Time is up") : ""}</strong>
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBlock: 8 }}>
      <input style={{ width: "6rem" }} type="number" min={1} max={180} aria-label={zh ? "计时分钟数" : "Minutes"} value={minutes} onChange={e => setMinutes(e.currentTarget.value)} />
      <span>{zh ? "分钟" : "min"}</span>
      <Button variant="secondary" disabled={!valid && !end} onClick={() => {
        setNow(Date.now()); edit(s => { s.tools.timerEnd = end ? null : Date.now() + Number(minutes) * 60000; });
      }}>{end ? (zh ? "停止计时" : "Stop") : (zh ? "开始计时" : "Start timer")}</Button>
    </div>
  </div>;
}

// Keep classroom copies independent from the reusable library.
export function LessonItems({ id, refresh }: { id: string; refresh: () => Promise<void>; }) {
  const { lesson, trial, edit } = useLesson(id);
  const zh = useI18n().locale === "zh-CN";
  const [editing, setEditing] = useState("");
  const [name, setName] = useState("");
  if (!lesson || !["draft", "check_in_open"].includes(lesson.phase)) return null;
  const items = lesson.prep.items.map(x => ({ id: x.runtime_id, title: x.title, kind: x.activity_kind as string }));
  for (const q of quizHeaders(trial.quizzes, id)) items.push({ id: q.instance_id, title: q.title[zh ? "zh-CN" : "en"], kind: "quiz" });
  if (!items.length) return null;
  const saved: string[] = lesson.meta.activityOrder ?? [];
  const rank = (key: string) => saved.includes(key) ? saved.indexOf(key) : saved.length;
  items.sort((a, b) => rank(a.id) - rank(b.id));
  function move(index: number, delta: number) {
    const order = items.map(x => x.id);
    const target = index + delta;
    [order[index], order[target]] = [order[target], order[index]];
    edit((s, t) => {
      s.meta.activityOrder = order;
      s.prep.items.sort((a, b) => order.indexOf(a.runtime_id) - order.indexOf(b.runtime_id));
      orderExams(t.quizzes, id, order);
      invalidate(s);
    });
    void refresh();
  }
  return <details><summary>{zh ? "管理本堂活动" : "Manage activities"} · {items.length}</summary>
    {items.map((item, i) => <div key={item.id} style={{ marginBlock: 10 }}>
      {editing === item.id ? <>
        <input aria-label={zh ? "本堂活动名称" : "Activity title"} maxLength={120} value={name} onChange={e => setName(e.currentTarget.value)} />
        <Button variant="secondary" disabled={!name.trim()} onClick={() => {
          const title = name.trim();
          edit((s, t) => {
            if (item.kind === "quiz") reviseExam(t.quizzes, id, item.id, title);
            else {
              const copy = s.prep.items.find(x => x.runtime_id === item.id);
              if (!copy) return;
              copy.title = title;
              if (copy.definition_snapshot) copy.definition_snapshot.title = title;
              updatePoll(t.polls, item.id, { title });
            }
            invalidate(s);
          });
          setEditing(""); void refresh();
        }}>{zh ? "保存" : "Save"}</Button>
        <Button variant="quiet" onClick={() => setEditing("")}>{zh ? "取消" : "Cancel"}</Button>
      </> : <>
        <div>{i + 1}. {item.title}</div>
        <Button variant="quiet" onClick={() => { setEditing(item.id); setName(item.title); }}>{zh ? "改名" : "Rename"}</Button>
        {i > 0 && <Button variant="quiet" onClick={() => move(i, -1)}>{zh ? "上移" : "Move up"}</Button>}
        {i < items.length - 1 && <Button variant="quiet" onClick={() => move(i, 1)}>{zh ? "下移" : "Move down"}</Button>}
        <Button variant="quiet" onClick={() => {
          if (!window.confirm(zh ? "从本堂移除「" + item.title + "」？资源库中的原件将保留。" : "Remove this class copy?")) return;
          edit((s, t) => {
            if (item.kind === "quiz") removeQuiz(t.quizzes, id, item.id);
            else {
              removePoll(t.polls, item.id);
              s.prep.items = s.prep.items.filter(x => x.runtime_id !== item.id);
            }
            invalidate(s);
          }); void refresh();
        }}>{zh ? "移出本堂" : "Remove"}</Button>
      </>}
    </div>)}
  </details>;
}
