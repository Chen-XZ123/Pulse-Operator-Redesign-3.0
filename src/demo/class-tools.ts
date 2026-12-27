import { time, ids, course, students } from "./fixtures";
import type { Lesson, Trial } from "./teacher";
import { quizHeaders } from "./quiz";
type Bag = Record<string, any>;
function graph(s: Lesson) {
  const a = s.tools.graph;
  const aggregate = { checked_in_count: s.count, profile_count: s.count, connection_count: a.started_at ? Math.floor(s.count / 2) : 0, pending_invitation_count: 0 };
  return { activity: { ...a, server_time: time() }, aggregate, history: s.tools.history ?? [] };
}
export function networkEntry(s: Lesson) {
  const { activity: a, aggregate } = graph(s);
  return {
    activity_id: a.profile_graph_activity_id, activity_kind: "networking", title: "快速交流", state: a.state,
    version: a.version, participation_mode: "identified", result_visibility: "display", review_decision: null, published_at: null,
    duration_seconds: 180, closes_at: a.profile_closes_at, response_count: s.count, connection_count: aggregate.connection_count,
    teacher_control: a.teacher_control, questions: []
  };
}
export function networkScreen(s: Lesson) {
  if (!s.tools.graph) return null;
  const { activity: a, aggregate } = graph(s);
  const nodes = students.slice(0, s.count).map((x, i) => ({ node_id: "30000000-0000-4000-8000-00000000000" + (i + 1), real_name: x.display_name }));
  return {
    kind: "networking", checked_in_count: s.count, snapshot: {
      ...a, aggregate, nodes, activity_version: a.version,
      edges: Array.from({ length: aggregate.connection_count }, (_, i) => ({ source_node_id: nodes[2 * i].node_id, target_node_id: nodes[2 * i + 1].node_id }))
    }
  };
}
function network(s: Lesson, op: string, b: Bag, version: number) {
  if (!op || op === "restart") {
    s.tools.graph = {
      profile_graph_activity_id: crypto.randomUUID(), class_session_id: s.id, course_id: ids.course,
      interaction_model: "profile_graph_v1", state: "draft", version: 1, projection_version: version, server_time: time(),
      profile_closes_at: null, profile_remaining_ms: null, profile_extended: false, created_at: time(), started_at: null,
      paused_at: null, ended_at: null, round_number: (s.tools.history?.length ?? 0) + 1, manual_start: true,
      teacher_control: { activity_paused: false, timer_paused: false, timer_remaining_ms: 180000, timer_muted: false, timer_deadline: null, results_revealed: false }
    };
    return s.tools.graph;
  }
  const a = s.tools.graph;
  if (!a) return Response.json({ code: "resource_not_found" }, { status: 404 });
  const c = a.teacher_control;
  const left = c.timer_deadline ? Math.max(Date.parse(c.timer_deadline) - Date.now(), 0) : c.timer_remaining_ms;
  const timer = (ms: number) => { c.timer_remaining_ms = Math.max(ms, 0); c.timer_deadline = c.timer_paused ? null : new Date(Date.now() + c.timer_remaining_ms).toISOString(); };
  switch (op === "teacher-control" ? b.action : op) {
    case "open-profile": case "reopen-profile": a.state = "profile_open"; c.timer_paused = false; timer(180000); break;
    case "start-exchange": case "reopen-connections": a.state = "active"; a.started_at = time(); c.timer_paused = false; timer(180000); break;
    case "end":
      a.state = "ended"; a.ended_at = time(); c.timer_deadline = null;
      (s.tools.history ??= []).push({ round_number: a.round_number, activity_id: a.profile_graph_activity_id, ended_at: a.ended_at, ...graph(s).aggregate }); break;
    case "pause": case "timer-pause":
      if (op === "pause") { a.state = a.state === "active" ? "active_paused" : "profile_paused"; a.paused_at = time(); c.activity_paused = true; }
      c.timer_paused = true; timer(left); break;
    case "resume": case "timer-resume":
      if (op === "resume") { a.state = a.state === "active_paused" ? "active" : "profile_open"; a.paused_at = null; c.activity_paused = false; }
      c.timer_paused = false; timer(left); break;
    case "timer-adjust": timer(left + b.seconds * 1000); break;
    case "timer-reset": timer(b.seconds * 1000); break;
    case "add-one-minute": a.profile_extended = true; timer(left + 60000); break;
    case "timer-mute": c.timer_muted = true; break;
    case "timer-unmute": c.timer_muted = false; break;
    default: return;
  }
  a.profile_closes_at = a.state === "profile_open" ? c.timer_deadline : null;
  a.profile_remaining_ms = c.timer_remaining_ms;
  a.version++; a.projection_version = version; a.server_time = time();
  return a;
}
export function tools(path: string, method: string, b: Bag, t: Trial, s: Lesson | undefined, rev: number): unknown {
  const tail = path.split("/").at(-1)!;
  const graphOp = path.match(/\/profile-graph\/([^/]+)\/([^/]+)$/);
  if (graphOp) {
    const target = t.lessons.find(x => x.tools.graph?.profile_graph_activity_id === graphOp[1]);
    if (target) return network(target, tail, b, rev);
  }
  const hand = path.match(/\/hand-raises\/([^/]+)\/([^/]+)$/);
  if (hand) {
    for (const lesson of t.lessons) {
      const item = lesson.tools.hands?.find((x: Bag) => x.hand_raise_item_id === hand[1]);
      if (!item) continue;
      item.state = tail === "withdraw" ? "withdrawn" : tail === "acknowledge" ? "acknowledged" : tail === "serve" ? "served" : "cleared";
      item[item.state + "_at"] = time(); item.version++; item.projection_version = rev;
      return item;
    }
  }
  if (!s) return;
  const common = { class_session_id: s.id, projection_version: rev };
  if (tail === "profile-graph") {
    if (method === "POST") return network(s, "", b, rev);
    if (s.tools.graph) return path.includes("/display/") ? networkScreen(s)?.snapshot : graph(s);
  }
  if (tail === "hand-raises" && path.includes("/operator/")) {
    return {
      ...common, hand_raise_instance_id: s.id, course_id: ids.course,
      items: (s.tools.hands ?? []).filter((x: Bag) => ["raised", "acknowledged"].includes(x.state))
    };
  }
  if (tail === "assistant-policy") {
    if (method === "POST") { s.tools.paused = b.paused; s.tools.policyVersion = (s.tools.policyVersion ?? 1) + 1; }
    const causes = quizHeaders(t.quizzes, s.id).filter(q => q.state === "running" && q.pauseAssistant);
    return {
      ...common, contract_version: 1, status: s.tools.paused || causes.length ? "paused" : "allowed",
      policy_version: rev, class_policy_version: s.tools.policyVersion ?? 1, observed_at: time(),
      projection_scope: { course_reference: course.stable_course_key, session_reference: null, projection: "assistant-policy.v1" },
      manual_paused: !!s.tools.paused, quiz_causes: causes.map(q => ({ quiz_instance_id: q.instance_id, created_at: q.opened_at })),
      can_manage: true, active: s.phase === "active"
    };
  }
  if (!path.includes("/discussion")) return;
  const messages: Bag[] = s.tools.messages ??= [];
  if (tail === "discussion") return { ...common, state: s.phase === "completed" ? "ended" : s.tools.closed ? "closed" : "open", messages };
  if (tail === "switch") { s.tools.closed = !b.enabled; return { projection_version: rev }; }
  if (tail === "messages" && method === "POST") {
    const teacher = path.includes("/operator/");
    const message_id = crypto.randomUUID();
    messages.push({ message_id, author_name: teacher ? "演示教师" : students[0].display_name, author_role: teacher ? "teacher" : "student", body: b.body, created_at: time(), is_self: teacher });
    return { message_id, deleted: false };
  }
  if (method === "DELETE") {
    s.tools.messages = messages.filter(m => m.message_id !== tail);
    return { projection_version: rev };
  }
}
