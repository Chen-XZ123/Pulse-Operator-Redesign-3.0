// Browser-only teacher simulation. No student identities, grades or uploads leave this origin.
import type {
  QuizDefinition, QuizDisplaySnapshot, QuizHeader, QuizLibraryItem,
  QuizTeacherSnapshot, QuizTiming, QuizTimingOverrides,
} from "@classroom-tool/api-client";
import { ids, students, time } from "./fixtures";

type Data = Record<string, any>;
type Question = QuizDefinition["questions"][number];
type Exam = QuizTeacherSnapshot & { pauseAssistant?: boolean; };
type Store = { library: QuizLibraryItem[]; exams: Exam[]; };
const exampleId = "71000000-0000-4000-8000-000000000001";
const pair = (zh: string, en = zh) => ({ "zh-CN": zh, en });
const conflict = () => Response.json({ code: "stale_version" }, { status: 409 });
const missing = () => Response.json({ code: "resource_not_found" }, { status: 404 });
const invalid = () => Response.json({
  code: "request_invalid", field: "questions", line: 1,
  detail: "请检查试卷名、题目、题型和选项。选择题至少需要两个选项。",
}, { status: 400 });

function example(title: string) {
  return JSON.stringify({
    title, questions: [
      {
        title: "下面哪一项最能描述 AI 系统？", type: "单选",
        en: "Which statement best describes an AI system?",
        options: ["根据输入和训练数据生成输出", "始终给出正确答案", "能够独立判断所有事实", "不需要任何人工检查"],
        correctOptions: ["A"], explanation: "模型根据输入和训练中学到的规律生成结果，输出需要核验。"
      },
      { title: "使用 AI 输出时，为什么需要检查？", en: "Why should we check AI outputs?", type: "简答" },
      { title: "什么是提示词？", en: "What is a prompt?", type: "简答" },
      { title: "模型能够理解所有上下文吗？", en: "Can a model understand all context?", type: "简答" },
      { title: "举一个负责任使用 AI 的例子。", en: "Give an example of responsible AI use.", type: "简答" },
      { title: "你会如何验证 AI 生成的信息？", en: "How would you verify AI-generated information?", type: "简答" },
    ]
  }, null, 2);
}

// Accept the 2.0 clickable draft's JSON format and a small Markdown subset:
// # exam, ## question, - [x] option, - [ ] option. No arbitrary HTML is executed.
function parse(source: string): QuizDefinition | undefined {
  if (typeof source !== "string" || !source.trim() || source.length > 256000) return;
  let input: Data;
  if (source.trim().startsWith("{")) {
    try { input = JSON.parse(source); } catch { return; }
  } else {
    const [header, ...blocks] = source.trim().split(/^##\s+/m);
    const title = header.match(/^#\s+(.+)$/m)?.[1]?.trim();
    const questions = blocks.map((block) => {
      const [prompt, ...lines] = block.trim().split(/\r?\n/);
      const options: string[] = [], correctOptions: string[] = [];
      for (const line of lines) {
        const option = line.match(/^\s*(?:[-*]|[A-Z][.)、])\s*(?:\[([xX ])\]\s*)?(.+)$/);
        if (!option) continue;
        if (option[1]?.trim()) correctOptions.push(String.fromCharCode(65 + options.length));
        options.push(option[2]);
      }
      return {
        title: prompt, type: options.length ? correctOptions.length > 1 ? "多选" : "单选" : "简答",
        options, correctOptions
      };
    });
    input = { title, questions };
  }
  if (typeof input.title !== "string" || !input.title.trim() ||
    !Array.isArray(input.questions) || !input.questions.length || input.questions.length > 100) return;
  const questions: Question[] = [];
  for (const row of input.questions) {
    if (typeof row?.title !== "string" || !row.title.trim() ||
      !["单选", "多选", "简答", "量表"].includes(row.type)) return;
    const type = row.type === "简答" ? "free_text" : row.type === "多选" ? "multiple_choice" : "single_choice";
    const values = type === "free_text" ? [] : row.type === "量表" && !row.options?.length ?
      ["1", "2", "3", "4", "5"] : row.options;
    if (!Array.isArray(values) || (type !== "free_text" && values.length < 2) ||
      values.length > 26 || values.some(x => typeof x !== "string" || !x.trim())) return;
    const options = values.map((value, i) => ({ id: String.fromCharCode(65 + i), text: pair(value) }));
    const correct = options.filter(o => Array.isArray(row.correctOptions) && row.correctOptions.includes(o.id)).map(o => o.id);
    const points = type === "free_text" ? 2 : Math.max(correct.length, 1);
    questions.push({
      id: "Q" + (questions.length + 1), type, points, body: pair(row.title, typeof row.en === "string" ? row.en : row.title),
      options, limits: type === "free_text" ? pairLimit : null,
      minSelections: type === "free_text" ? 0 : 1, maxSelections: type === "multiple_choice" ? options.length : Math.min(options.length, 1),
      correctOptions: correct, explanation: typeof row.explanation === "string" ? row.explanation : "",
      assessment: type === "free_text" ? "观点明确、理由充分各 1 分。" : correct.length ? "参考答案 " + correct.join("、") : "未提供标准答案，仅统计选择分布。",
      scoring: type === "free_text" ? { method: "rubric", criteria: { 观点明确: 1, 理由充分: 1 } }
        : type === "multiple_choice" ? { method: "correct_options_without_wrong_options", perCorrect: 1 }
          : { method: "exact_option" },
    });
  }
  return {
    format: "learning-check-markdown", formatVersion: 1, examId: "demo-quiz",
    title: pair(input.title.trim()), instructions: pair("请独立完成作答。", "Work independently."),
    totalPoints: questions.reduce((total, q) => total + q.points, 0), questions,
  };
}
const pairLimit = { "zh-CN": 500, en: 1000 };

function timing(def: QuizDefinition, defaults?: QuizTiming, overrides?: QuizTimingOverrides) {
  return {
    totalSeconds: overrides?.totalSeconds ?? defaults?.totalSeconds ?? 600,
    questionSeconds: Object.fromEntries(def.questions.map(q => [
      q.id, overrides?.questionSeconds?.[q.id] ?? defaults?.questionSeconds[q.id] ?? (q.type === "free_text" ? 120 : 60),
    ])),
  };
}
function validTiming(value: QuizTiming) {
  return Number.isInteger(value.totalSeconds) && value.totalSeconds >= 30 && value.totalSeconds <= 10800 &&
    Object.values(value.questionSeconds).every(s => Number.isInteger(s) && s >= 5 && s <= 3600);
}
function item(markdown: string, content: QuizDefinition, libraryId: string = crypto.randomUUID()): QuizLibraryItem {
  return {
    library_id: libraryId, course_id: ids.course, version: 1, archived: false, definition_id: crypto.randomUUID(),
    content, source_markdown: markdown, content_digest: crypto.randomUUID(), default_timing: timing(content),
    created_at: time(), created_by: ids.account, used_in_sessions: [],
  };
}
function store(data: Data): Store {
  if (!data.quizStore) {
    const source = example("学习检查 01 — 理解 AI 系统");
    data.quizStore = { library: [item(source, parse(source)!, exampleId)], exams: [] };
  }
  return data.quizStore;
}
export function importQuiz(data: Data, title: string): QuizLibraryItem {
  const source = example(title.trim() || "课堂学习检查");
  const entry = item(source, parse(source)!);
  store(data).library.unshift(entry);
  return entry;
}
function references(data: Data, libraryId: string) {
  const sessions = new Set(store(data).exams.filter(q => q.library_id === libraryId).map(q => q.class_session_id));
  return Array.from(sessions, id => ({ class_session_id: id, title: data.sessionTitles?.[id] ?? "已添加的课堂" }));
}
function create(data: Data, sessionId: string, entry: QuizLibraryItem, overrides: QuizTimingOverrides, linked = true) {
  const definition = structuredClone(entry.content);
  const exam: Exam = {
    instance_id: crypto.randomUUID(), course_id: ids.course, class_session_id: sessionId,
    title: definition.title, question_count: definition.questions.length, total_points: definition.totalPoints,
    state: "ready", version: 1, opened_at: null, deadline: null, ended_at: null, published_at: null,
    server_time: time(), definition, timing: timing(definition, entry.default_timing, overrides),
    attempts: [], display_revision: 1, focused_question_id: null, non_participants: [],
    library_id: linked ? entry.library_id : null, library_revision: linked ? entry.version : null,
    timing_overrides: overrides, review_required: false,
  };
  store(data).exams.unshift(exam);
  return exam;
}
export function addQuiz(data: Data, sessionId: string, libraryId: string, versionId: string): string {
  const entry = store(data).library.find(q => q.library_id === libraryId && !q.archived);
  if (!entry || (versionId && versionId !== entry.definition_id && versionId !== String(entry.version))) return "";
  return create(data, sessionId, entry, {}).instance_id;
}
export function reviseExam(data: Data, sessionId: string, id: string, title: string) {
  const q = store(data).exams.find(x => x.class_session_id === sessionId && x.instance_id === id && x.state === "ready");
  if (!q) return;
  q.title = q.definition.title = pair(title);
  q.version++;
}
export function orderExams(data: Data, sessionId: string, order: string[]) {
  const state = store(data);
  const exams = state.exams.filter(q => q.class_session_id === sessionId);
  exams.sort((a, b) => order.indexOf(a.instance_id) - order.indexOf(b.instance_id));
  state.exams = [...exams, ...state.exams.filter(q => q.class_session_id !== sessionId)];
}
export function removeQuiz(data: Data, sessionId: string, instanceId: string) {
  const state = store(data);
  const index = state.exams.findIndex(q => q.class_session_id === sessionId && q.instance_id === instanceId && q.state === "ready");
  if (index < 0) return false;
  state.exams.splice(index, 1);
  return true;
}
function start(q: Exam, pause: boolean) {
  q.state = "running";
  q.pauseAssistant = pause;
  q.opened_at = time();
  q.deadline = new Date(Date.now() + q.timing.totalSeconds * 1000).toISOString();
  q.non_participants = students.slice(3).map(s => ({ display_name: s.display_name, roster_member_id: crypto.randomUUID() }));
  // One submitted attempt and two still working show the transition on ending.
  q.attempts = students.slice(0, 3).map((student, index) => ({
    attempt_id: crypto.randomUUID(), display_name: student.display_name,
    state: index ? "running" : "submitted", position: index ? 1 : q.question_count, submitted_at: index ? null : time(),
    answers: q.definition.questions.map((question, i) => {
      const free = question.type === "free_text";
      const answered = !index || i === 0;
      const selected = !index && question.correctOptions.length ? question.correctOptions :
        [question.options[index % question.options.length]?.id];
      const answer = !answered ? null : free ? "演示回答：先核对原始材料，再用独立的例子检验结论。" :
        question.type === "multiple_choice" ? selected : selected[0];
      const graded = answered && !free && !!question.correctOptions.length;
      return {
        question_id: question.id, answer, grading_version: 1, rubric_scores: null, comment: null,
        score_status: !answered ? "missing" : free ? "pending" : graded ? "scored" : null,
        score: graded ? (selected.every(id => question.correctOptions.includes(id)) ? selected.length : 0) : null,
      };
    }),
  }));
}
function finish(q: Exam, endedAt = time()) {
  q.state = "ended";
  q.ended_at = endedAt;
  for (const a of q.attempts) {
    a.state = "submitted";
    a.submitted_at ??= endedAt;
  }
  q.version++;
  q.display_revision++;
}
function exams(data: Data, sessionId: string) {
  const list = store(data).exams.filter(q => q.class_session_id === sessionId);
  for (const q of list) if (q.state === "running" && q.deadline && Date.parse(q.deadline) <= Date.now()) finish(q, q.deadline);
  return list;
}
export function finishQuizzes(data: Data, sessionId: string) {
  for (const q of exams(data, sessionId)) if (q.state === "running") finish(q);
}
function header(q: Exam): QuizHeader {
  const { instance_id, course_id, class_session_id, title, question_count, total_points, state,
    version, opened_at, deadline, ended_at, published_at } = q;
  return {
    instance_id, course_id, class_session_id, title, question_count, total_points, state,
    version, opened_at, deadline, ended_at, published_at, server_time: time()
  };
}
export function quizHeaders(data: Data, sessionId: string) {
  return exams(data, sessionId).map(q => ({ ...header(q), library_id: q.library_id, pauseAssistant: q.pauseAssistant }));
}
export function quizDisplay(data: Data, sessionId: string, instanceId: string): QuizDisplaySnapshot | null {
  const q = exams(data, sessionId).find(exam => exam.instance_id === instanceId);
  if (!q) return null;
  const questions = q.published_at ? q.definition.questions : [];
  return {
    ...header(q), started_count: q.attempts.length, submitted_count: q.attempts.filter(a => a.state === "submitted").length,
    display_revision: q.display_revision, focused_question_id: q.focused_question_id,
    questions: questions.map(item => ({
      question_id: item.id, type: item.type, max_points: item.points, body: item.body,
      options: item.options.map(o => ({ option_id: o.id, label: o.id, text: o.text })),
      response_limits: item.limits, max_selections: item.maxSelections, correct_options: item.correctOptions, explanation: item.explanation,
    })),
    results: questions.map((item, i) => {
      const answers = q.attempts.map(a => a.answers[i]).filter(a => a?.answer != null);
      return {
        question_id: item.id, answer_count: answers.length, pending_count: answers.filter(a => a.score_status === "pending").length,
        responses: Object.fromEntries(item.options.map(o => [o.id, answers.filter(a =>
          Array.isArray(a.answer) ? a.answer.includes(o.id) : a.answer === o.id).length]))
      };
    }),
  };
}

function modify(q: Exam, operation: string, body: Data, state: Store) {
  if (operation === "grade") {
    const attempt = q.attempts.find(a => a.attempt_id === body.attemptId);
    const answer = attempt?.answers.find(a => a.question_id === body.questionId);
    const scoring = q.definition.questions.find(item => item.id === body.questionId)?.scoring;
    if (q.state !== "ended" || scoring?.method !== "rubric" || !answer?.answer || answer.grading_version !== body.expectedVersion) return conflict();
    const marks = Object.entries(scoring.criteria).map(([key, max]) => [key, body.criteria?.[key], max] as const);
    if (!marks.every(([, value, max]) => value === 0 || value === max)) return invalid();
    answer.rubric_scores = Object.fromEntries(marks.map(([key, value]) => [key, value]));
    answer.score = marks.reduce((sum, [, value]) => sum + value, 0);
    answer.comment = String(body.comment ?? "").slice(0, 2000);
    answer.score_status = "confirmed";
    q.display_revision++;
    return { grading_version: ++answer.grading_version, score: answer.score };
  }
  if (operation === "timing") {
    if (q.state !== "ready" || q.version !== body.expected_version || q.library_revision !== body.library_revision) return conflict();
    const item = state.library.find(entry => entry.library_id === q.library_id);
    if (!item) return missing();
    const next = timing(q.definition, item.default_timing, body.timing_overrides);
    if (!validTiming(next)) return invalid();
    q.timing = next;
    q.timing_overrides = body.timing_overrides ?? {};
    q.review_required = false;
  } else if (operation === "control") {
    if (body.expectedVersion !== q.version) return conflict();
    if (body.action === "start" && q.state === "ready" && !q.review_required) {
      if (state.exams.some(other => other.class_session_id === q.class_session_id && other.state === "running")) return conflict();
      start(q, body.pause_student_assistant !== false);
    } else if (body.action === "end" && q.state === "running") {
      finish(q);
      return { instance_id: q.instance_id, version: q.version };
    } else if (body.action === "publish" && q.state === "ended" && !q.published_at) q.published_at = time();
    else if (body.action === "page" && q.published_at &&
      (body.questionId == null || q.definition.questions.some(item => item.id === body.questionId))) {
      q.focused_question_id = body.questionId ?? null;
    } else return conflict();
  } else return;
  q.display_revision++;
  return { instance_id: q.instance_id, version: ++q.version };
}

export function quiz(path: string, method: string, body: Data, data: Data, empty: boolean, _query: URLSearchParams): unknown {
  const display = path.match(/^\/v1\/display\/class-sessions\/([^/]+)\/quizzes\/([^/]+)$/);
  if (display && method === "GET") return quizDisplay(data, display[1], display[2]) ?? missing();
  const route = path.match(/^\/v1\/operator\/courses\/[^/]+\/(?:class-sessions\/([^/]+)\/quizzes|quiz-library)(?:\/([^/]+))?(?:\/([^/]+))?$/);
  if (!route) return;
  const [, sessionId, id, operation] = route;
  const state = store(data);
  if (method === "GET") {
    if (!sessionId && !id) return {
      quizzes: empty ? [] : state.library.map(entry => ({
        ...entry, used_in_sessions: references(data, entry.library_id),
      }))
    };
    if (!sessionId) return;
    if (!id) return { quizzes: empty ? [] : quizHeaders(data, sessionId) };
    const q = exams(data, sessionId).find(exam => exam.instance_id === id);
    return q ? { ...q, server_time: time() } : missing();
  }
  if (method !== "POST") return;
  if (sessionId && id === "from-library") {
    const entry = state.library.find(item => item.library_id === body.library_id);
    if (!entry || entry.archived || entry.version !== body.expected_revision) return conflict();
    if (!validTiming(timing(entry.content, entry.default_timing, body.timing_overrides))) return invalid();
    const q = create(data, sessionId, entry, body.timing_overrides ?? {});
    return { instance_id: q.instance_id, version: q.version };
  }
  if (sessionId && id && operation) {
    const q = exams(data, sessionId).find(exam => exam.instance_id === id);
    return q ? modify(q, operation, body, state) : missing();
  }
  if (!sessionId && operation === "lifecycle") {
    const entry = state.library.find(item => item.library_id === id);
    if (!entry || entry.version !== body.expected_revision) return conflict();
    if (body.action === "delete") {
      if (!entry.archived || references(data, id).length) return conflict();
      state.library.splice(state.library.indexOf(entry), 1);
      return { deleted: true };
    }
    if (body.action !== "archive" && body.action !== "restore") return invalid();
    entry.archived = body.action === "archive";
    return { archived: entry.archived };
  }
  if (id && id !== "preview" && operation !== "versions") return;
  const definition = parse(body.markdown);
  if (!definition) return invalid();
  if (id === "preview") return { definition, digest: crypto.randomUUID() };
  if (typeof body.title === "string" && body.title.trim()) definition.title = pair(body.title.trim());
  const entry = item(body.markdown, definition, id);
  entry.default_timing = timing(definition, undefined, body.timing);
  if (!validTiming(entry.default_timing)) return invalid();
  if (sessionId) {
    const exam = create(data, sessionId, entry, {}, false);
    return { instance_id: exam.instance_id, version: exam.version };
  }
  if (id) {
    const prior = state.library.find(old => old.library_id === id);
    if (!prior || prior.archived || prior.version !== body.expectedVersion) return conflict();
    entry.version = prior.version + 1;
    state.library.splice(state.library.indexOf(prior), 1, entry);
    for (const q of state.exams.filter(e => e.library_id === id && e.state === "ready")) {
      q.review_required ||= JSON.stringify(q.definition.questions) !== JSON.stringify(definition.questions);
      q.definition = structuredClone(definition);
      q.title = definition.title;
      q.question_count = definition.questions.length;
      q.total_points = definition.totalPoints;
      q.library_revision = entry.version;
      q.timing = timing(definition, entry.default_timing, q.timing_overrides);
      q.version++;
    }
  } else state.library.unshift(entry);
  return { library_id: entry.library_id, version: entry.version };
}
