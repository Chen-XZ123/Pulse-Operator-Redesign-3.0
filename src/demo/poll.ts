import type {
  ExitPulse, PreparationItem, SurveyDefinition, SurveyDefinitionRequest,
  SurveyDraft, SurveyWall, TeachingConsoleSnapshot,
} from "@classroom-tool/api-client";
import { survey, surveyId } from "./catalog";
import { ids, time } from "./fixtures";

// Only the synthetic teacher's browser owns these templates and classroom copies.
type Data = Record<string, any>;
type Definition = SurveyDefinition;
type Question = Definition["questions"][number];
type QuestionInput = SurveyDefinitionRequest["questions"][number];
type Card = NonNullable<TeachingConsoleSnapshot["activities"]>[number];
interface Instance {
  id: string;
  session: string;
  sessionTitle: string;
  kind: "live_poll" | "exit_pulse";
  definition: Definition;
  configuration: PreparationItem["configuration"];
  state: ExitPulse["state"];
  version: number;
  opened: string | null;
  decision: ExitPulse["review_decision"];
  reviewed: string | null;
  published: string | null;
  control: Card["teacher_control"];
  wall: Pick<SurveyWall, "revision" | "paused" | "frame" | "focused_question_id">;
}
interface Store {
  library: Definition[];
  drafts: SurveyDraft[];
  instances: Instance[];
  defaultId: string;
  revision: number;
}
function store(data: Data): Store {
  return data.polls ??= {
    library: [survey()], drafts: [], instances: [], defaultId: surveyId, revision: 1,
  };
}
const unique = () => crypto.randomUUID();
const missing = () => Response.json({ code: "resource_not_found" }, { status: 404 });
const conflict = () => Response.json({ code: "invalid_state" }, { status: 409 });

// The editor uses camelCase, while the library and student-facing views use snake_case.
function question(q: QuestionInput): Question {
  return {
    question_id: q.questionId || unique(), type: q.type, prompt: q.prompt, required: q.required,
    scale_min: q.scaleMin ?? null, scale_max: q.scaleMax ?? null, scale_step: q.scaleStep ?? null,
    multiple_min: q.multipleMin ?? null, multiple_max: q.multipleMax ?? null, free_text_max: q.freeTextMax ?? null,
    options: (q.options ?? []).map(o => ({ option_id: o.optionId || unique(), label: o.label })),
  };
}
function editorQuestion(q: Question): QuestionInput {
  return {
    questionId: q.question_id, type: q.type, prompt: q.prompt, required: q.required,
    scaleMin: q.scale_min ?? undefined, scaleMax: q.scale_max ?? undefined,
    scaleStep: q.scale_step ?? undefined, multipleMin: q.multiple_min ?? undefined,
    multipleMax: q.multiple_max ?? undefined, freeTextMax: q.free_text_max ?? undefined,
    options: q.options.map(o => ({ optionId: o.option_id, label: o.label })),
  };
}
function saveTemplate(s: Store, input: SurveyDefinitionRequest, previous?: Definition) {
  const definition: Definition = {
    survey_definition_id: previous?.survey_definition_id ?? unique(),
    course_id: ids.course, title: input.title.trim(), preset_kind: null,
    default_participation_mode: input.default_participation_mode,
    teaching_group_id: input.teaching_group_id ?? null, archived_at: previous?.archived_at ?? null,
    created_at: previous?.created_at ?? time(), updated_at: time(),
    questions: input.questions.map(question), version: (previous?.version ?? 0) + 1,
    used_in_sessions: [],
  };
  if (previous) s.library[s.library.indexOf(previous)] = definition;
  else s.library.unshift(definition);
  return definition;
}
function withReferences(s: Store, def: Definition) {
  const refs = new Map<string, string>();
  for (const p of s.instances) {
    if (p.definition.survey_definition_id === def.survey_definition_id)
      refs.set(p.session, p.sessionTitle);
  }
  return { ...def, used_in_sessions: Array.from(refs, ([class_session_id, title]) => ({ class_session_id, title })) };
}
export function pollTemplate(data: Data, id: string) {
  return store(data).library.find(d => d.survey_definition_id === id);
}
function draft(s: Store, id: string, body: Data) {
  const old = s.drafts.find(x => x.draft_id === id);
  if (body.action === "discard" && !old) return missing();
  const result: SurveyDraft = {
    draft_id: id, course_id: ids.course, version: (old?.version ?? 0) + 1,
    content: body.content ?? old?.content,
    source_definition_id: body.source_definition_id ?? old?.source_definition_id ?? null,
    source_version: body.source_version ?? old?.source_version ?? null,
    updated_at: time(),
    state: body.action === "save" ? "draft" : body.action === "complete" ? "completed" : "discarded",
  };
  if (result.state === "completed") {
    const source = s.library.find(d => d.survey_definition_id === result.source_definition_id);
    if (result.source_definition_id && !source) return missing();
    result.completed_definition = withReferences(s, saveTemplate(s, result.content, source));
  }
  s.drafts = s.drafts.filter(d => d.draft_id !== id);
  if (result.state === "draft") s.drafts.unshift(result);
  return result;
}

export function addPoll(data: Data, sessionId: string, kind: string, surveyId: string, sessionTitle = "课堂副本"): string {
  const def = pollTemplate(data, surveyId);
  if (!def || def.archived_at) return "";
  const id = unique(), exit = kind === "exit_pulse";
  const seconds = exit ? 180 : 120;
  store(data).instances.unshift({
    id, session: sessionId, sessionTitle, kind: exit ? "exit_pulse" : "live_poll",
    definition: structuredClone(def), state: "lobby", version: 1,
    configuration: {
      participation_mode: def.default_participation_mode, duration_seconds: seconds,
      result_visibility: exit ? "reviewed_display" : "display",
    },
    opened: null, decision: null, reviewed: null, published: null,
    control: {
      activity_paused: false, timer_paused: false, timer_remaining_ms: seconds * 1000,
      timer_muted: false, timer_deadline: null, results_revealed: false,
    },
    wall: { revision: 1, paused: false, frame: 0, focused_question_id: null },
  });
  return id;
}
function instance(data: Data, id: string) {
  return store(data).instances.find(x => x.id === id);
}
export function pollItem(data: Data, runtimeId: string) {
  const p = instance(data, runtimeId);
  if (!p) return;
  const { title, version, questions, preset_kind } = p.definition;
  return {
    title, template_version: version, configuration: { ...p.configuration },
    definition_snapshot: { title, questions: questions.map(editorQuestion), version, presetKind: preset_kind },
  };
}
export function updatePoll(data: Data, runtimeId: string, change: Data) {
  const p = instance(data, runtimeId);
  if (!p || p.state !== "lobby") return;
  if (change.title) p.definition.title = change.title;
  if (change.questions) p.definition.questions = change.questions.map(question);
  Object.assign(p.configuration, change.configuration);
  p.control.timer_remaining_ms = p.configuration.duration_seconds * 1000;
  p.version++;
}
export function removePoll(data: Data, runtimeId: string) {
  const s = store(data);
  s.instances = s.instances.filter(p => p.id !== runtimeId);
}
function remaining(p: Instance) {
  return p.control.timer_deadline
    ? Math.max(0, Date.parse(p.control.timer_deadline) - Date.now())
    : p.control.timer_remaining_ms;
}
function setTimer(p: Instance, ms: number) {
  p.control.timer_remaining_ms = Math.max(0, ms);
  p.control.timer_deadline = p.state === "open" && !p.control.timer_paused
    ? new Date(Date.now() + p.control.timer_remaining_ms).toISOString() : null;
}
function finish(p: Instance, state: "closed" | "locked") {
  p.state = state;
  p.control.activity_paused = p.control.timer_paused = false;
  setTimer(p, 0);
  p.version++;
}
export function finishPolls(data: Data, sessionId: string) {
  for (const p of store(data).instances)
    if (p.session === sessionId && (p.state === "open" || p.state === "locked")) finish(p, "closed");
}
function describe(p: Instance) {
  return {
    activity_kind: p.kind, [p.kind + "_instance_id"]: p.id,
    class_session_id: p.session, course_id: ids.course, survey_definition_id: p.definition.survey_definition_id,
    state: p.state, ...p.configuration, opens_at: p.opened, closes_at: p.control.timer_deadline,
    server_time: time(), version: p.version, configuration_version: p.definition.version,
    projection_version: p.version, projection_status: p.state === "lobby" ? "idle" : "ready",
    result_version: p.version, review_decision: p.decision, reviewed_at: p.reviewed, published_at: p.published,
    teacher_control: { ...p.control, timer_remaining_ms: remaining(p) },
    survey: { title: p.definition.title, questions: p.definition.questions },
  };
}
function prompts(p: Instance) {
  return p.definition.questions.map(q => ({
    type: q.type, prompt: q.prompt, required: q.required, options: q.options.map(o => o.label),
  }));
}
export function pollActivities(data: Data, sessionId: string): Card[] {
  return store(data).instances.filter(p => p.session === sessionId).map(p => ({
    ...describe(p), activity_id: p.id, title: p.definition.title, response_count: 0,
    connection_count: null, result_visibility: p.configuration.result_visibility ?? "operator",
    questions: prompts(p),
  }));
}
// As in the reference, there are no real student answers. Keep all questions visible.
function results(p: Instance) {
  const { survey: _survey, ...state } = describe(p);
  return {
    ...state, title: p.definition.title, state_version: p.version, response_count: 0,
    questions: p.definition.questions.map(q => ({ ...q, responses: {} })),
    wall: {
      ...p.wall, server_time: time(), next_advance_at: null,
      questions: p.definition.questions.map(q => ({
        question_id: q.question_id, page: 1, page_count: 1, answer_count: 0, cards: [],
      })),
    },
  };
}
export function pollDisplay(data: Data, activityId: string | null | undefined) {
  const p = activityId && instance(data, activityId);
  return p ? {
    kind: p.kind === "live_poll" ? "poll" : "exit_pulse",
    prompts: prompts(p), snapshot: results(p),
  } : null;
}

function transition(s: Store, p: Instance, action: string, body: Data) {
  const c = p.control;
  const ms = remaining(p);
  switch (action) {
    case "lobby":
      if (p.state !== "lobby") return conflict();
      p.configuration.participation_mode = body.participation_mode;
      p.configuration.result_visibility = body.result_visibility;
      break;
    case "open":
    case "reopen":
      if (s.instances.some(x => x !== p && x.session === p.session && x.state === "open")) return conflict();
      p.state = "open";
      p.opened = time();
      p.decision = p.published = p.reviewed = null;
      c.activity_paused = c.timer_paused = c.results_revealed = false;
      p.configuration.duration_seconds = body.duration_seconds ?? p.configuration.duration_seconds;
      setTimer(p, p.configuration.duration_seconds * 1000);
      break;
    case "pause":
    case "resume":
      c.activity_paused = action === "pause";
      break;
    case "timer-pause":
    case "timer-resume":
      c.timer_paused = action === "timer-pause";
      setTimer(p, ms);
      break;
    case "timer-reset":
      setTimer(p, body.seconds * 1000);
      break;
    case "timer-adjust":
    case "add-one-minute":
      setTimer(p, ms + (action === "add-one-minute" ? 60 : body.seconds) * 1000);
      break;
    case "timer-mute":
    case "timer-unmute":
      c.timer_muted = action === "timer-mute";
      break;
    case "lock-due":
    case "close":
      finish(p, action === "close" ? "closed" : "locked");
      return describe(p);
    case "review":
      p.decision = body.decision;
      p.reviewed = time();
      p.published = null;
      c.results_revealed = false;
      break;
    case "publish":
      if (p.decision !== "publish_aggregate") return conflict();
      p.published = time();
      c.results_revealed = true;
      break;
    case "reveal":
      c.results_revealed = true;
      p.wall.focused_question_id = null;
      p.wall.revision++;
      break;
    default: return undefined;
  }
  p.version++;
  return describe(p);
}

export function poll(path: string, method: string, body: Data, data: Data, empty: boolean, _query: URLSearchParams): unknown {
  const match = path.match(/^\/v1\/(?:operator\/courses\/[^/]+|display)\/(.+)$/);
  if (!match) return;
  const [area, id, action] = match[1].split("/");
  const s = store(data);
  if (area === "survey-drafts") {
    if (method === "GET") return { drafts: empty ? [] : s.drafts };
    if (method === "POST") return draft(s, id, body);
  }
  if (area === "surveys") {
    if (method === "GET" && (!id || id === "archived")) {
      return { surveys: empty ? [] : s.library.filter(d => !!d.archived_at === (id === "archived")).map(d => withReferences(s, d)) };
    }
    if (method === "POST" && !id) return saveTemplate(s, body as SurveyDefinitionRequest);
    const def = pollTemplate(data, id);
    if (!def) return missing();
    if (method === "PUT") return withReferences(s, saveTemplate(s, body as SurveyDefinitionRequest, def));
    if (action === "copy") {
      return saveTemplate(s, { ...def, title: body.destination_title, questions: def.questions.map(editorQuestion) });
    }
    if (action === "archive") {
      def.archived_at = body.archived ? time() : null;
      def.updated_at = time();
      def.version++;
    }
    if (method === "DELETE") s.library = s.library.filter(d => d !== def);
    return withReferences(s, def);
  }
  if (area === "exit-pulse-default") {
    if (method === "POST") {
      if (!pollTemplate(data, body.survey_definition_id)) return missing();
      s.defaultId = body.survey_definition_id;
      s.revision++;
    }
    const def = pollTemplate(data, s.defaultId);
    return {
      survey_definition_id: def?.survey_definition_id ?? null, title: def?.title ?? null,
      revision: s.revision, available: !!def && !def.archived_at && !empty
    };
  }
  if (area === "class-sessions" && ["exit-pulse", "live-polls", "live-poll"].includes(action)) {
    const kind = action === "exit-pulse" ? "exit_pulse" : "live_poll";
    const list = s.instances.filter(p => p.session === id && p.kind === kind);
    if (method === "POST") {
      if (kind === "exit_pulse" && list.some(p => p.state === "open")) return conflict();
      const created = addPoll(data, id, kind, body.survey_definition_id);
      if (!created) return missing();
      if (kind === "exit_pulse") for (const p of list) if (p.state === "lobby") removePoll(data, p.id);
      return describe(instance(data, created)!);
    }
    const p = list.find(x => x.state === "open") ?? list[0];
    if (!p || empty) return missing();
    return path.startsWith("/v1/display/") ? results(p) : describe(p);
  }
  if (!["survey-activities", "survey-walls", "live-polls", "exit-pulses"].includes(area)) return;
  const p = instance(data, id);
  if (!p) return missing();
  if (action === "results") return results(p);
  if (area === "survey-walls") {
    if (body.action === "focus") p.wall.focused_question_id = body.question_id;
    if (body.action === "show_all") p.wall.focused_question_id = null;
    if (body.action === "pause" || body.action === "resume") p.wall.paused = body.action === "pause";
    p.wall.revision++;
    p.wall.frame++;
    return results(p).wall;
  }
  return transition(s, p, action === "teacher-control" ? body.action : action, body);
}
