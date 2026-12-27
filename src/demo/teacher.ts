import { longTerm } from "./long-term";
import { classRoster, checkIn, reports } from "./records";
import type { ClassroomPreparation } from "@classroom-tool/api-client";
import { ids, time, future, course, students, teachingGroup, accessCode, type DemoState, type Phase } from "./fixtures";
import { management, recordHistory } from "./management";
import { quiz, quizHeaders, quizDisplay, finishQuizzes } from "./quiz";
import { poll, addPoll, pollActivities, pollDisplay, pollItem, updatePoll, removePoll, finishPolls } from "./poll";
import { tools, networkEntry, networkScreen } from "./class-tools";
import { resources, getDeck, deckInfo, makeLibrary } from "./library";
import { readWorkspaceSelection } from "../../platform/apps/web/app/operator/workspace-selection";

type Bag = Record<string, any>;
const uuid = () => crypto.randomUUID();
export const fail = (code = "request_invalid", status = 422) => Response.json({ code }, { status });
function makeLesson(id: string, title: string, week: number, phase: Phase, seeded = false) {
  const prep: ClassroomPreparation = {
    initialized: seeded, revision: seeded ? 1 : 0,
    confirmed_revision: seeded ? 1 : null, confirmed_at: seeded ? time() : null, items: []
  };
  return {
    id, title, week, phase, prep, created: time(), count: seeded && phase !== "draft" ? students.length : 0,
    started: phase === "active" ? time() : null as string | null,
    completed: phase === "completed" ? time() : null as string | null,
    opened: phase === "active" ? time() : null as string | null,
    checkIn: phase === "active", archived: false, version: 1,
    decks: seeded ? [ids.deck] : [] as string[], current: seeded ? ids.deck : "",
    positions: {} as Record<string, number>, notes: {} as Record<string, Record<string, string>>,
    mode: "slides", activityId: "", kind: "", reload: 0, receipts: [] as Bag[],
    tools: {} as Bag, meta: {} as Bag,
  };
}
export type Lesson = ReturnType<typeof makeLesson>;
export interface Trial {
  lessons: Lesson[];
  library: ReturnType<typeof makeLibrary>;
  management: Bag; polls: Bag; quizzes: Bag; imports: Bag;
  live: string; screen: string;
}
export function seed(state: DemoState): Trial {
  const first = makeLesson(ids.classroom, "第 3 周 · 从想法到可交互原型", 3, state.phase, true);
  first.checkIn = state.checkInOpen;
  first.positions[ids.deck] = state.slide;
  first.notes[ids.deck] = state.notes;
  first.mode = state.mode;
  const past = makeLesson("20000000-0000-4000-8000-000000000002", "第 2 周 · 与 AI 一起拆解问题", 2, "completed", true);
  past.created = "2026-10-17T01:00:00.000Z"; past.opened = past.created;
  past.completed = "2026-10-17T04:00:00.000Z";
  past.meta.frozen = students.map((x, i) => ({ key: x.stable_roster_key, name: x.display_name, status: i === 5 ? "迟到签到" : "按时签到" }));
  const next = makeLesson("20000000-0000-4000-8000-000000000003", "第 4 周 · 让作品走向真实用户", 4, "draft", true);
  return { lessons: [first, past, next], library: makeLibrary(), management: {}, polls: {}, quizzes: {}, imports: {}, live: first.id, screen: first.id };
}
export function selected(state: DemoState) {
  const lessons = state.trial?.lessons;
  const target = readWorkspaceSelection(ids.account)?.sessionId;
  return lessons?.find(x => x.id === target) ?? lessons?.find(x => !x.archived);
}
// Keep the original studio controls scoped to the teacher's current selection.
export function reflectLesson(state: DemoState) {
  const s = selected(state);
  if (!s) return;
  state.phase = s.phase; state.slide = s.positions[s.current] ?? 0;
  state.mode = s.mode === "check_in" ? "check_in" : "slides";
  state.notes = s.notes[s.current] ?? {}; state.checkInOpen = s.checkIn;
}
export function studioEdit(state: DemoState) {
  const s = selected(state);
  if (!s || !state.trial) return;
  if (s.phase !== state.phase) {
    s.phase = state.phase;
    s.checkIn = ["active", "check_in_open"].includes(s.phase);
    s.completed = s.phase === "completed" ? time() : null;
    s.started = s.phase === "active" ? time() : null;
    s.opened = s.checkIn ? time() : null;
    if (s.checkIn) state.trial.live = s.id;
    if (s.phase !== "completed") delete s.meta.frozen;
    s.version++;
  }
  if (s.current) s.positions[s.current] = state.slide;
}
export function invalidate(s: Lesson) {
  s.prep.revision++;
  s.prep.confirmed_at = null;
  s.prep.confirmed_revision = null;
}
export function bind(s: Lesson, decks: string[]) {
  if (s.decks.join() === decks.join()) return;
  s.decks = decks;
  if (!decks.includes(s.current)) s.current = decks[0] ?? "";
  s.version++;
  invalidate(s);
}
function view(t: Trial, s: Lesson, version: number) {
  const q = quizHeaders(t.quizzes, s.id);
  return {
    class_session_id: s.id, course_id: ids.course, title: s.title, state: s.phase,
    late_entry_open: s.checkIn && ["check_in_open", "active"].includes(s.phase),
    version: s.version, projection_version: version, synthetic: true, created_at: s.created,
    check_in_opened_at: s.opened, activated_at: s.started, completed_at: s.completed, late_check_in_closes_at: null,
    teaching_group_id: ids.group, teaching_group_name: teachingGroup.display_name, week: s.week,
    preparation_summary: {
      deck_titles: s.decks.map(id => t.library[id]?.title),
      activity_kinds: s.prep.items.map(i => i.activity_kind), activity_count: s.prep.items.length + q.length,
      ready: s.prep.initialized && s.prep.confirmed_revision === s.prep.revision
    }
  };
}
export function attachSurvey(t: Trial, s: Lesson, kind: string, surveyId: string) {
  if (kind === "exit_pulse") {
    for (const old of s.prep.items.filter(x => x.activity_kind === kind)) removePoll(t.polls, old.runtime_id);
    s.prep.items = s.prep.items.filter(x => x.activity_kind !== kind);
  }
  const id = addPoll(t.polls, s.id, kind, surveyId, s.title);
  if (!id) return "";
  const item = {
    preparation_item_id: uuid(), activity_kind: kind, runtime_id: id, survey_definition_id: surveyId,
    teacher_instructions: "", instantiated_at: null, created_at: time(), ...pollItem(t.polls, id)
  };
  s.prep.items.push(item as ClassroomPreparation["items"][number]);
  return item.preparation_item_id;
}
function prepare(t: Trial, s: Lesson, b: Bag) {
  const p = s.prep;
  if (b.action === "initialize" && p.initialized) return { revision: p.revision };
  if (s.phase === "active" || s.phase === "completed") return fail("invalid_state", 409);
  if (p.revision !== b.expected_revision) return fail("stale_version", 409);
  let itemId = b.preparation_item_id;
  const item = p.items.find(i => i.preparation_item_id === itemId);
  switch (b.action) {
    case "initialize": p.initialized = true;
      if (t.polls.polls?.revision > 1 && t.polls.polls.library.some((d: Bag) => d.survey_definition_id === t.polls.polls.defaultId && !d.archived_at)) attachSurvey(t, s, "exit_pulse", t.polls.polls.defaultId);
      break;
    case "confirm":
      if (!s.decks.length && !p.items.length && !quizHeaders(t.quizzes, s.id).length) return fail();
      p.confirmed_revision = p.revision; p.confirmed_at = time();
      return { revision: p.revision };
    case "rename": s.title = b.title; break;
    case "apply_template":
      itemId = attachSurvey(t, s, b.activity_kind, b.survey_definition_id); if (!itemId) return fail(); break;
    case "add_activity":
      itemId = uuid();
      p.items.push({
        preparation_item_id: itemId, activity_kind: b.activity_kind, title: b.activity_kind === "networking" ? "快速交流" : "学习反馈",
        survey_definition_id: null, template_version: null, definition_snapshot: null, configuration: { participation_mode: "identified", duration_seconds: 180 },
        teacher_instructions: "", runtime_id: uuid(), instantiated_at: null, created_at: time()
      }); break;
    case "update_item":
      if (!item) return fail();
      if (item.survey_definition_id) {
        updatePoll(t.polls, item.runtime_id, b);
        Object.assign(item, pollItem(t.polls, item.runtime_id));
      }
      Object.assign(item, { title: b.title, configuration: b.configuration, teacher_instructions: b.teacher_instructions }); break;
    case "remove_item":
      if (!item) return fail();
      if (item.survey_definition_id) removePoll(t.polls, item.runtime_id);
      p.items = p.items.filter(i => i !== item); break;
    default: return fail();
  }
  invalidate(s);
  return { revision: p.revision, preparation_item_id: itemId };
}
function transition(t: Trial, s: Lesson, op: string, version: number) {
  if (op === "activate" || op === "open-check-in") {
    if (!view(t, s, version).preparation_summary.ready) return fail("preparation_not_confirmed", 409);
    const other = t.lessons.find(x => x !== s && ["active", "check_in_open"].includes(x.phase));
    if (other) {
      // The preloaded walkthrough starts live. Release it on the first real trial.
      if (other.id !== ids.classroom || other.meta.startedByTeacher) return fail("invalid_state", 409);
      other.count = 0; delete other.meta.present;
      other.phase = "draft"; other.checkIn = false; other.started = null; other.opened = null; other.version++;
    }
    if (s.phase === "draft") s.checkIn = true;
    s.opened ??= time();
    t.live = s.id;
    t.screen = s.id;
    s.meta.startedByTeacher = true;
    if (op === "activate") {
      s.phase = "active"; s.started = time(); s.mode = "slides";
      for (const item of s.prep.items) item.instantiated_at ??= time();
    } else { s.phase = "check_in_open"; s.mode = "check_in"; }
  } else if (op === "complete") {
    s.phase = "completed"; s.completed = time(); s.checkIn = false; s.mode = "slides";
    s.activityId = ""; s.kind = "";
    finishPolls(t.polls, s.id); finishQuizzes(t.quizzes, s.id);
    if (s.tools.graph) s.tools.graph.state = "ended";
    s.meta.frozen = classRoster(t, s);
    s.tools.timerEnd = null;
    const order: string[] = s.meta.activityOrder ?? [];
    const rank = (id: string) => order.includes(id) ? order.indexOf(id) : order.length;
    recordHistory(t.management, s.id, s.title, s.decks, [
      ...s.prep.items.filter(x => x.survey_definition_id).map(x => ({ kind: "survey" as const, source_id: x.survey_definition_id!, source_activity_id: x.runtime_id })),
      ...quizHeaders(t.quizzes, s.id).map(x => ({ kind: "quiz" as const, source_id: x.library_id ?? x.instance_id, source_activity_id: x.instance_id })),
    ].sort((a, b) => rank(a.source_activity_id) - rank(b.source_activity_id)));
    s.version++;
    return {
      frozen_result_revision_id: uuid(), class_session_id: s.id, course_id: ids.course, revision: 1, created_at: s.completed,
      attendance: classRoster(t, s).filter(x => x.status !== "未签到").map(x => ({ stable_roster_key: x.key, display_name: x.name, status: x.status === "迟到签到" ? "late" : "present", recorded_at: s.opened }))
    };
  } else s.checkIn = op === "reopen-check-in";
  s.version++;
  return view(t, s, version);
}
function consoleView(t: Trial, s: Lesson, version: number) {
  const decks = s.decks.map(id => {
    const deck = getDeck(t.library[id], s.positions[id] ?? 0);
    return { ...deck, notes: s.notes[id] ?? t.library[id].notes, notes_revision: version };
  });
  const deck = s.current ? getDeck(t.library[s.current], s.positions[s.current] ?? 0) : null;
  const quizView = s.kind === "quiz" ? quizDisplay(t.quizzes, s.id, s.activityId) : null;
  const activity = !s.activityId ? null : quizView ? { kind: "quiz", snapshot: quizView } : s.kind === "networking" ? networkScreen(s) : pollDisplay(t.polls, s.activityId);
  const activities: unknown[] = s.phase === "active" || s.phase === "completed" ? pollActivities(t.polls, s.id) : [];
  if (s.tools.graph) activities.push(networkEntry(s));
  return {
    public: {
      class_session_id: s.id, revision: version, mode: s.mode, deck_id: s.current || null,
      activity_kind: s.kind || null, activity_id: s.activityId || null, activity, deck, server_time: time(), reload_revision: s.reload
    },
    decks, receipts: s.receipts, activities
  };
}

// Handle only synthetic local routes. Returning undefined preserves the original
// runtime's explicit rejection of unimplemented writes.
export function teacher(path: string, method: string, b: Bag, state: DemoState, empty: boolean, query: URLSearchParams, key: string) {
  if (empty) return;
  const t = state.trial ??= seed(state);
  if (path.includes("/attachments")) return;
  const write = method !== "GET";
  const rev = state.version + (write ? 1 : 0);
  const prefix = "/v1/operator/courses/" + ids.course;
  const sessions = prefix + "/class-sessions";
  const find = (id: string) => t.lessons.find(s => s.id === id);
  const missing = () => fail("resource_not_found", 404);
  if (path === sessions || path === sessions + "/archived") {
    if (method === "GET") return { class_sessions: t.lessons.filter(x => x.archived === path.endsWith("/archived")).map(x => view(t, x, rev)) };
    if (method !== "POST" || !b.title || !Number.isInteger(b.week) || b.week < 1 || b.teaching_group_id !== ids.group) return fail();
    const old = key && t.lessons.find(x => x.meta.request === key);
    if (old) return view(t, old, rev);
    const s = makeLesson(uuid(), b.title, b.week, "draft");
    s.meta.request = key;
    t.lessons.unshift(s);
    return view(t, s, rev);
  }
  const match = path.match(/\/class-sessions\/([^/]+)(?:\/(.*))?$/);
  const s = match ? find(match[1]) : undefined;
  const op = match?.[2] ?? "";
  const live = find(t.live);
  if (path === "/v1/join/exchange") {
    if (!live?.checkIn || !["active", "check_in_open"].includes(live.phase)) return fail("check_in_closed", 409);
    if (b.classroom_access_code && b.classroom_access_code.replaceAll("-", "").toUpperCase() !== accessCode.replaceAll("-", "")) return fail("join_flow_invalid", 422);
    return {
      join_flow_handle: "SYNTHETIC-JOIN-DEMO-ONLY", class_session_id: live.id, course_id: ids.course,
      issued_at: time(), expires_at: future(), class_title: live.title
    };
  }
  if (path === "/v1/student/class-sessions/returnable") {
    return {
      class_sessions: t.lessons.filter(x => ["active", "check_in_open"].includes(x.phase) && !x.archived &&
        classRoster(t, x).some(p => p.key === "DEMO-001" && p.status !== "未签到")).map(x => ({
          class_session_id: x.id, course_id: ids.course, course_name: course.display_name, title: x.title
        }))
    };
  }
  if (path.startsWith("/v1/student/") && s) {
    const scope = { course_reference: course.stable_course_key, session_reference: s.id, projection: "class-session.v1" };
    const deck = s.current ? getDeck(t.library[s.current], s.positions[s.current] ?? 0) : null;
    if (op === "me" || op === "check-in") {
      const pupil = write ? checkIn(t, s, "DEMO-001") : classRoster(t, s).find(x => x.key === "DEMO-001");
      if (!pupil || pupil.status === "未签到") return write ? fail("check_in_closed", 409) : missing();
      return {
        class_session_id: s.id, course_id: ids.course, attendance_id: ids.account, session_participant_id: ids.account,
        roster_member_id: ids.account, status: pupil.status === "按时签到" ? "present" : "late", recorded_at: s.opened ?? s.created
      };
    }
    if (op === "classroom-snapshot") return {
      schema_version: 1, projection_scope: scope, projection_version: rev,
      class_session: view(t, s, rev), current_activity: null
    };
    if (op === "cover") return { deck };
    if (op === "learning" && !write) return {
      class_session_id: s.id, state: s.phase === "completed" ? "completed" : "active", deck,
      teacher_position: deck ? { slide_id: deck.slide_id, step: 0 } : null,
      learning: deck ? { bookmarked: false, revision: rev, slide_id: deck.slide_id, saved_version_id: deck.version_id, updated: false } : null
    };
    if (op === "display-name") {
      if (write) s.tools.nickname = b.display_name;
      return { class_session_id: s.id, course_id: ids.course, display_name: s.tools.nickname ?? state.profileName, version: rev };
    }
    if (op === "hand-raise") {
      const hands: Bag[] = s.tools.hands ??= [];
      let own = hands.find(h => h.key === "DEMO-001" && ["raised", "acknowledged"].includes(h.state));
      if (write && !own) {
        own = {
          hand_raise_item_id: uuid(), hand_raise_instance_id: s.id, class_session_id: s.id, key: "DEMO-001", display_name: s.tools.nickname ?? state.profileName,
          state: "raised", version: 1, projection_version: rev, raised_at: time(), acknowledged_at: null, served_at: null, cleared_at: null, withdrawn_at: null
        };
        hands.push(own);
      }
      return write ? own : { class_session_id: s.id, hand_raise_instance_id: s.id, projection_version: rev, own_item: own ?? null };
    }
  }
  const screen = find(t.screen) ?? find(t.live) ?? t.lessons[0];
  if (path === "/v1/display/device-session" && method !== "DELETE" && screen) {
    if (screen.meta.disconnected) return fail("display_grant_expired", 401);
    return { class_session_id: screen.id, grant: "SYNTHETIC-DISPLAY-DEMO-ONLY", course_reference: course.stable_course_key, expires_at: future() };
  }
  t.quizzes.sessionTitles = Object.fromEntries(t.lessons.map(x => [x.id, x.title]));
  t.management.sessionTitles = t.quizzes.sessionTitles;
  if (path.includes("/history-classes") || op === "complete") {
    // Transient lookups for the history preview. Persist only the references.
    quizHeaders(t.quizzes, ""); pollActivities(t.polls, "");
    t.management.resources = {
      decks: Object.fromEntries(Object.entries(t.library).map(([id, d]) => [id, getDeck(d, 0)])),
      quizzes: Object.fromEntries([...t.quizzes.quizStore.library.map((q: Bag) => [q.library_id, q.content]), ...t.quizzes.quizStore.exams.map((q: Bag) => [q.instance_id, q.definition])]),
      surveys: Object.fromEntries([...t.polls.polls.library.map((q: Bag) => [q.survey_definition_id, q]), ...t.polls.polls.instances.map((p: Bag) => [p.id, p.definition])]),
    };
  }
  const result = longTerm(path, method, b, t.management, empty, query)
    ?? reports(path, method, b, t)
    ?? management(path, method, b, t.management, empty, query)
    ?? resources(path, method, b, t, key)
    ?? quiz(path, method, b, t.quizzes, empty, query)
    ?? poll(path, method, b, t.polls, empty, query);
  if (result !== undefined) {
    if (write && !(result instanceof Response && !result.ok)) {
      if (s && /^quizzes(?:\/from-library|\/[^/]+\/timing)?$/.test(op) && ["draft", "check_in_open"].includes(s.phase)) invalidate(s);
      if (path.includes("/exit-pulses/") && path.endsWith("/open")) {
        const live = find(t.live);
        if (live) live.checkIn = false;
      }
    }
    return result;
  }
  const tool = tools(path, method, b, t, s, rev);
  if (tool !== undefined) return tool;
  if (!s) return path.startsWith(sessions + "/") ? missing() : undefined;
  const session = () => view(t, s, rev);
  const roster = classRoster(t, s);
  const present = roster.filter(r => r.status === "按时签到").length, late = roster.filter(r => r.status === "迟到签到").length;
  const attendance = { class_session_id: s.id, total: present + late, present, late };
  const entry = { classroom_access_code: accessCode, short_link: "/student?access_code=" + accessCode };
  if (path.startsWith("/v1/display/")) {
    if (s.meta.disconnected) return fail("display_grant_expired", 401);
    if (op === "teaching-console") return consoleView(t, s, rev).public;
    if (op === "teaching-console/receipt") {
      s.receipts = [{ revision: b.revision, error: b.error ?? null, received_at: time() }]; return { revision: b.revision };
    }
    if (!op) return {
      class_session: session(), attendance, current_join_entry: s.checkIn ? entry : null, display_grant_expires_at: future(),
      projection_scope: { course_reference: course.stable_course_key, session_reference: s.id, projection: "class-session.v1" }, projection_version: rev, server_time: time(), current_activity: null
    };
    return;
  }
  if (!path.startsWith(sessions + "/")) return;
  if (!op) {
    if (method === "DELETE") {
      if (s.phase === "active") return fail("invalid_state", 409);
      t.lessons = t.lessons.filter(x => x !== s);
      return { class_session_id: s.id, deleted: true };
    }
    return session();
  }
  if (op === "archive") {
    s.archived = b.archived ?? !s.archived;
    return { class_session_id: s.id, archived_at: s.archived ? time() : null };
  }
  if (op === "attendance") return attendance;
  if (op === "launch") return {
    ...entry, class_session: session(), join_ticket_family_id: s.id,
    rotating_join_token: "SYNTHETIC-VISUAL-DEMO-NOT-A-REAL-JOIN-TOKEN", bucket: 1, bucket_seconds: 10, server_time: time()
  };
  if (op === "display-grants") {
    t.screen = s.id;
    s.meta.disconnected = false;
    return { display_grant_id: uuid(), class_session_id: s.id, course_id: ids.course, display_grant: "SYNTHETIC-DISPLAY-DEMO-ONLY", issued_at: time(), expires_at: future() };
  }
  if (op.startsWith("display-grants/")) { s.receipts = []; s.meta.disconnected = true; return { revoked: true }; }
  if (["activate", "complete", "open-check-in", "close-check-in", "reopen-check-in", "revoke-entry"].includes(op)) return transition(t, s, op, rev);
  if (op === "preparation") return write ? prepare(t, s, b) : { ...s.prep, quizCount: quizHeaders(t.quizzes, s.id).length };
  if (op === "preparation/materialize") {
    const item = s.prep.items.find(i => i.preparation_item_id === b.preparation_item_id);
    if (!item) return missing();
    item.instantiated_at ??= time();
    return { preparation_item_id: item.preparation_item_id, activity_id: item.runtime_id, activity_kind: item.activity_kind };
  }
  if (op === "deck" || op === "decks") {
    if (write) {
      const list: string[] = op === "decks" ? b.deck_ids : b.deck_id ? [b.deck_id] : [];
      if (!Array.isArray(list) || !list.every(id => Object.hasOwn(t.library, id))) return fail();
      if (s.phase === "active" && op === "decks") {
        if (s.current && !list.includes(s.current)) return fail("invalid_state", 409);
        if (s.decks.join() !== list.join()) {
          s.decks = list;
          s.version++;
        }
      } else {
        if (!["draft", "check_in_open"].includes(s.phase)) return fail("invalid_state", 409);
        bind(s, list);
      }
    }
    if (op === "decks") return { version: s.version, deck_ids: s.decks, current_deck_id: s.current || null };
    if (write) return { version: s.version, deck_id: s.current || null };
    return s.current ? deckInfo(t.library[s.current]) : null;
  }
  if (op === "teaching-console") return consoleView(t, s, rev);
  if (op === "teaching-console/notes") {
    if (!s.decks.includes(b.deck_id)) return missing();
    (s.notes[b.deck_id] ??= { ...t.library[b.deck_id].notes })[b.slide_id] = b.notes;
    return { revision: rev };
  }
  if (op === "teaching-console/control") {
    if (b.reload) s.reload++;
    if (b.position) {
      const id = b.position.deck_id;
      if (!s.decks.includes(id)) return missing();
      s.current = id;
      const index = getDeck(t.library[id], 0).package.slides.findIndex(x => x.id === b.position.slide_id);
      if (index >= 0) s.positions[id] = index;
    }
    s.mode = b.mode; s.kind = b.activity_kind ?? ""; s.activityId = b.activity_id ?? "";
    return { revision: rev };
  }
}
