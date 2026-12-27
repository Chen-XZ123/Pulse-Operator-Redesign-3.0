import { ids, future, publicDeck, initialState } from "./fixtures";
import { surveyId } from "./catalog";
import { pollTemplate } from "./poll";
import { addQuiz, importQuiz } from "./quiz";
import { attachSurvey, bind, fail, invalidate, type Trial } from "./teacher";

type Bag = Record<string, any>;
function makeDeck(id: string, title: string, version: string, second = false) {
  const summaries = second ? ["作品展示与同伴反馈", "一分钟介绍你的作品", "带着反馈继续迭代"] : ["从想法到原型", "先描述问题，再开始创造", "让你的第一个版本可以被体验"];
  return { id, title, version, second, revision: 1, archived: false, notes: {} as Record<string, string>, summaries };
}
type Deck = ReturnType<typeof makeDeck>;
export function makeLibrary(): Record<string, Deck> {
  const next = "50000000-0000-4000-8000-000000000002";
  return { [ids.deck]: makeDeck(ids.deck, "从想法到原型", ids.version), [next]: makeDeck(next, "作品展示与同伴反馈", "60000000-0000-4000-8000-000000000002", true) };
}
export function getDeck(d: Deck, slide: number) {
  const view = publicDeck({ ...initialState, slide });
  const pkg = { ...view.package, title: d.title };
  if (d.second) {
    pkg.slides = pkg.slides.map((s, i) => ({ ...s, title: d.summaries[i] }));
    const words = ["从想法到原型", "先描述问题，再开始创造", "让你的第一个版本可以被体验", "用一个真实的问题，开启一次小而完整的创造。", "谁会使用它？他们想完成什么？如何判断它有帮助？", "用页面、反馈和状态，把抽象的想法变成共同讨论的作品。"];
    const copy = ["作品展示与同伴反馈", "一分钟介绍你的作品", "带着反馈继续迭代", "每组用一段演示，讲清一个小问题。", "展示核心操作，邀请一位同学现场体验。", "记录一个亮点和一个可以马上改进的地方。"];
    words.forEach((w, i) => pkg.html = pkg.html.replace(w, copy[i]));
  }
  return {
    ...view, deck_id: d.id, version_id: d.version, revision: d.revision, package: pkg,
    pages: view.pages.map((p, i) => ({ ...p, summary: d.summaries[i] }))
  };
}
export function deckInfo(d: Deck) { return { deck: getDeck(d, 0), notes: d.notes, archived: d.archived }; }
function summary(t: Trial, d: Deck) {
  return {
    deck_id: d.id, title: d.title, revision: d.revision, version_id: d.version, archived: d.archived,
    missing_summary_slides: d.summaries.flatMap((s, i) => s ? [] : [i + 1]),
    used_in_sessions: t.lessons.filter(s => s.decks.includes(d.id)).map(s => ({ class_session_id: s.id, title: s.title })),
    primary_language: "zh-CN", languages: ["zh-CN"]
  };
}
function addDeck(t: Trial, title: string) {
  const id = crypto.randomUUID();
  return t.library[id] = makeDeck(id, title, crypto.randomUUID(), true);
}
function sampleNotice() {
  window.dispatchEvent(new CustomEvent("pulse-demo-notice", { detail: "已使用合成示例模拟导入。文件内容不会被解析或上传。" }));
}
function importJob(t: Trial, id: string, op: string, b: Bag, key: string) {
  const jobs = t.imports.jobs ??= {};
  const keys = t.imports.keys ??= {};
  if (!id) {
    if (key && keys[key]) return jobs[keys[key]];
    sampleNotice();
    const job_id = crypto.randomUUID();
    keys[key] = job_id;
    const items = ["deck", "quiz", "survey"].map((kind, i) => ({
      id: crypto.randomUUID(), kind, title: ["课堂演示 · 同伴反馈", "单元自测 · 合成示例", "课后反思 · 今天的一个收获"][i],
      file: ["slides.zip", "quiz.md", "survey.json"][i], status: "valid", fingerprint: "demo-" + kind, issue: null,
      suggested_selected: true, selected: false, preview: null,
      library: { state: "pending", result: null, error: null }, binding: { state: "not_requested", result: null, error: null },
    }));
    return jobs[job_id] = { job_id, state: "inspected", expired: false, expires_at: future(), selection: null, items, protocol_version: 1, fingerprint_version: 1 };
  }
  if (id === "uploads") id = keys[op];
  const job = jobs[id];
  if (!job) return fail("resource_not_found", 404);
  if (op !== "confirm" || job.selection) return job;
  const selection = b.selection ?? b;
  const dest = selection.destination;
  const s = t.lessons.find(row => row.id === dest?.class_session_id);
  if (!Array.isArray(selection.items) || (dest && (!s || s.phase !== "draft"))) return fail();
  job.selection = selection;
  job.state = "confirmed";
  for (const item of job.items) {
    item.selected = selection.items.includes(item.id);
    if (!item.selected) { item.library.state = "not_requested"; continue; }
    let library: Bag, binding: Bag | undefined;
    if (item.kind === "deck") {
      const d = addDeck(t, item.title);
      library = { ...summary(t, d), disposition: "created" };
      if (s && dest.deck?.item_id === item.id) {
        const keep = dest.deck.intent === "keep" && s.decks.length > 0;
        if (!keep) bind(s, [d.id]);
        binding = { deck_id: s.current, version: s.version, disposition: keep ? "kept" : "bound" };
      }
    } else if (item.kind === "quiz") {
      const q = importQuiz(t.quizzes, item.title);
      library = { library_id: q.library_id, version: q.version, disposition: "created" };
      if (s) { binding = { instance_id: addQuiz(t.quizzes, s.id, q.library_id, String(q.version)), version: 1, disposition: "bound" }; invalidate(s); }
    } else {
      library = { library_id: surveyId, version: 1, disposition: "reused" };
      if (s) { if (!pollTemplate(t.polls, surveyId) || pollTemplate(t.polls, surveyId)?.archived_at) return fail("invalid_state", 409); binding = { instance_id: attachSurvey(t, s, "live_poll", surveyId), version: 1, disposition: "bound" }; invalidate(s); }
    }
    item.library = { state: "succeeded", result: library, error: null };
    if (binding) item.binding = { state: "succeeded", result: binding, error: null };
  }
  return job;
}
export function resources(path: string, method: string, b: Bag, t: Trial, key: string): unknown {
  const match = path.match(/^\/v1\/operator\/courses\/[^/]+\/(decks|deck-upload-receipts|preparation-imports)(?:\/(.*))?$/);
  if (!match) return;
  const [id, op, extra] = (match[2] ?? "").split("/");
  if (match[1] === "preparation-imports") return importJob(t, id, op, b, key);
  const receipts = t.imports.receipts ??= {};
  if (match[1] === "deck-upload-receipts") return { completed: !!receipts[op], deck_id: receipts[op] ?? null };
  if (!id && method === "GET") return { decks: Object.values(t.library).map(d => summary(t, d)) };
  if (method === "POST" && (!id || op === "versions")) {
    if (key && receipts[key]) return summary(t, t.library[receipts[key]]);
    const d = id ? t.library[id] : addDeck(t, "合成导入课件 " + (Object.keys(t.library).length - 1));
    if (!d) return fail();
    if (id) { d.version = crypto.randomUUID(); d.revision++; }
    sampleNotice();
    receipts[key] = d.id;
    return summary(t, d);
  }
  if (!id || extra || !Object.hasOwn(t.library, id)) return;
  const d = t.library[id];
  if (method === "GET") return deckInfo(d);
  if (method === "DELETE") {
    if (summary(t, d).used_in_sessions.length) return fail("invalid_state", 409);
    delete t.library[id]; return { deleted: true };
  }
  if (op === "content") {
    const idx = getDeck(d, 0).package.slides.findIndex(x => x.id === b.slide_id);
    if (idx < 0) return fail();
    d.notes[b.slide_id] = b.notes;
    d.summaries[idx] = b.summary;
  } else if (op === "archive" || op === "restore") d.archived = op === "archive";
  else return;
  d.revision++;
  return summary(t, d);
}
