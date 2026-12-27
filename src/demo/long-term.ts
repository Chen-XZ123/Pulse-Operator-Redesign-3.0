import type {
  DiscussionActivity, DiscussionAudit, DiscussionModerationContent as Post,
  DiscussionRevision, DiscussionMaterialSummary,
} from "@classroom-tool/api-client";
import { ids, students, time, course, publicDeck, initialState, deckPackage } from "./fixtures";

type Data = Record<string, any>;
type Room = {
  activity: DiscussionActivity;
  posts: Post[];
  grants: string[];
  audit: DiscussionAudit[];
  revisions: Record<string, DiscussionRevision[]>;
  material?: DiscussionMaterialSummary;
};
const uid = () => crypto.randomUUID();
const sample = (n: number) => "78000000-0000-4000-8000-" + String(n).padStart(12, "0");
const completed = "20000000-0000-4000-8000-000000000002";
const page = (items: unknown[]) => ({ items, total: items.length, next_cursor: null });
const conflict = (code = "stale_version") => Response.json({ code }, { status: 409 });
const missing = () => Response.json({ code: "resource_not_found" }, { status: 404 });

function networking(resource: string, method: string, b: Data, data: Data, query: URLSearchParams) {
  const activity = data.networkingControl ??= { state: "closed", version: 1 };
  if (resource === "commands" && method === "POST" && b.op === "control") {
    if (b.expectedVersion !== activity.version || !["open", "paused"].includes(b.state)) return conflict("networking_stale_version");
    activity.state = b.state;
    return { op: "control", id: sample(4), version: ++activity.version };
  }
  if (method !== "GET") return;
  if (resource === "me") return { activity, eligibility: { eligible: false, identityConflict: false, identity: null }, profile: null };
  const nodes = students.map((p, i) => ({
    id: sample(i + 10), name: p.display_name,
    studentNumber: p.stable_roster_key, identityStatus: "current", accountState: "active"
  }));
  const monday = new Date();
  monday.setUTCHours(0, 0, 0, 0);
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const edges = [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [4, 5], [1, 5]].map(([a, b], i) => ({
    id: sample(20 + i), source: nodes[a].id, target: nodes[b].id,
    establishedAt: new Date(monday.getTime() - Math.max(0, i - 2) * 86400000).toISOString(),
  }));
  if (resource === "teacher/statistics") return {
    participants: nodes.length, pendingInvitations: 1, cumulativePairs: edges.length, weeklyPairs: 3, weekStart: monday.toISOString(),
  };
  if (resource === "teacher/graph") {
    const search = (query.get("query") ?? "").trim().toLowerCase();
    const selected = nodes.filter(n => (n.name + " " + n.studentNumber).toLowerCase().includes(search)).map(n => n.id);
    const links = edges.filter(e => selected.includes(e.source) || selected.includes(e.target));
    const visible = new Set([...selected, ...links.flatMap(e => [e.source, e.target])]);
    return { nodes: nodes.filter(n => visible.has(n.id)), edges: links, version: String(activity.version), nextAfter: null };
  }
  if (resource === "teacher/log") {
    const person = (id: string) => {
      const n = nodes.find(node => node.id === id)!;
      return { id, realName: n.name, studentNumber: n.studentNumber };
    };
    return {
      items: edges.map((e, i) => ({
        eventId: e.id, source: person(e.source), target: person(e.target),
        channel: ["weekly", "search", "second_degree"][i % 3], establishedAt: e.establishedAt,
      })), nextAfter: null
    };
  }
}

function post(room: Room, b: Data, id: string = uid()): Post {
  const parent = room.posts.find(p => p.content_id === b.parent_id);
  return {
    content_id: id, activity_id: room.activity.activity_id, kind: b.kind, thread_id: parent?.thread_id ?? id,
    parent_id: b.parent_id ?? null, reply_to_id: b.reply_to_id ?? null,
    reply_label: room.posts.find(p => p.content_id === b.reply_to_id)?.author_label ?? null,
    author_label: b.identity_mode === "anonymous" ? "匿名" : b.identity_mode === "nickname" ? "演示昵称" : "演示教师",
    identity_mode: b.identity_mode ?? "real", is_self: true, is_question_author: !parent || !!room.posts.find(p => p.content_id === parent.thread_id)?.is_self,
    title: b.title ?? null, body: b.body, version: 1, withdrawn: false, featured: false, accepted_answer_id: null,
    created_at: time(), edited_at: null, can_accept: b.kind === "question", removed: false, ancestor_hidden: false,
    material_references: references(room, b),
  };
}
function makeRoom(session: string): Room {
  const room: Room = {
    activity: {
      activity_id: session === completed ? sample(1) : uid(), course_id: ids.course,
      class_session_id: session, open: true, version: 1, created_at: time()
    },
    posts: [], grants: [], audit: [], revisions: {},
  };
  if (session === completed) {
    const prompt = post(room, {
      kind: "question", title: "怎样判断拆解的问题足够具体？",
      body: "我们想做一个学习助手，第一步应该验证什么？"
    }, sample(2));
    room.posts.push({ ...prompt, is_self: false, author_label: students[0].display_name });
    room.material = {
      publication_id: sample(3), material_kind: "deck", source_id: ids.deck, source_version: ids.version,
      title: deckPackage.title, public: false, version: 1, actual_version_status: "confirmed",
      locators: [{ locator: { kind: "whole" }, label: "整份课件" },
      ...deckPackage.slides.map(s => ({ locator: { kind: "deck_page" as const, slide_id: s.id }, label: s.title }))],
    };
  }
  return room;
}
function references(room: Room, body: Data): Post["material_references"] {
  const m = room.material;
  if (!m?.public || !Array.isArray(body.material_references)) return [];
  return body.material_references.filter(r => r.publication_id === m.publication_id).map(r => ({
    ...r, reference_id: uid(), title: m.title, material_kind: m.material_kind, source_version: m.source_version,
    locator_label: m.locators.find(l => JSON.stringify(l.locator) === JSON.stringify(r.locator))?.label ?? m.title,
    availability: "available",
  }));
}
function audit(room: Room, action: string, target: string, reason?: string) {
  room.audit.unshift({
    audit_id: uid(), actor_account_id: ids.account, target_id: target, action,
    reason: reason ?? null, before_state: {}, after_state: {}, created_at: time()
  });
}
function visible(room: Room, item: Post): Post {
  const ancestor_hidden = room.posts.some(p => p.removed && p !== item &&
    (p.content_id === item.parent_id || p.content_id === item.thread_id));
  return {
    ...item, ancestor_hidden, can_accept: room.activity.open && item.can_accept,
    material_references: item.material_references.map(r => ({ ...r, availability: room.material?.public ? "available" : "not_public" }))
  };
}
function read(room: Room, suffix: string, data: Data, query: URLSearchParams) {
  const { activity, posts, material, grants } = room;
  if (!suffix) return {
    ...activity, default_identity_mode: "real", capabilities: {
      can_post: activity.open, can_moderate: true, can_view_identity: true, can_manage: true,
      can_accept_as_teacher: activity.open, supports_material_references: true,
    }
  };
  if (suffix === "summary") {
    const title = data.sessionTitles?.[activity.class_session_id] ?? "课堂讨论";
    return { ...activity, course_name: course.display_name, class_title: title, week: Number(title.match(/第\s*(\d+)\s*周/)?.[1]) || null };
  }
  if (suffix === "moderation/audit") return page(room.audit);
  if (suffix === "moderation/contents") return page(posts.map(p => visible(room, p)));
  if (suffix.startsWith("moderation/contents/")) {
    const [, , id, operation] = suffix.split("/");
    const p = posts.find(p => p.content_id === id);
    if (!p) return missing();
    const identity = [{ ...(p.is_self ? { display_name: "演示教师", stable_roster_key: "DEMO-TEACHER" } : students[0]), course_id: ids.course }];
    if (operation === "identity") return {
      content_id: id, account_id: p.is_self ? ids.account : sample(10),
      publication_identity: identity, current_identity: identity
    };
    if (operation === "revisions") return page(room.revisions[id] ?? []);
  }
  if (suffix === "materials/candidates" || suffix === "materials")
    return { items: material && (suffix === "materials/candidates" || material.public) ? [material] : [] };
  if (suffix.startsWith("materials/")) return material?.public && suffix === "materials/" + material.publication_id ?
    { ...material, activity_id: activity.activity_id, class_session_id: activity.class_session_id, deck: { ...publicDeck(initialState), revision: 1 } } : missing();
  if (["grants", "grant-summaries", "moderator-candidates"].includes(suffix)) {
    const people: Data[] = data.people?.filter((p: Data) => p.enrolled) ?? students.map((s, i) => ({
      roster_member_id: ids.account.slice(0, -1) + (i + 1), student_number: s.stable_roster_key, real_name: s.display_name, state: "active",
    }));
    const members = people.map(p => ({
      account_id: p.roster_member_id, roster_member_id: p.roster_member_id, version: 1,
      stable_roster_key: p.student_number, display_name: p.real_name, eligible: p.state === "active" && !grants.includes(p.roster_member_id)
    }));
    return page(suffix === "moderator-candidates" ? members : grants.map(account_id =>
      members.find(p => p.account_id === account_id) ?? { account_id, version: 1, display_name: null, stable_roster_key: null }));
  }
  const list = posts.map(p => visible(room, p)).filter(p => !p.removed && !p.ancestor_hidden);
  if (suffix.startsWith("threads/")) return page(list.filter(p => p.thread_id === suffix.split("/")[1]));
  if (suffix === "questions") {
    const filter = query.get("filter"), mine = query.get("mine"), search = (query.get("q") ?? "").toLowerCase();
    return page(list.filter(p => p.kind === "question" && !p.withdrawn && p.title?.toLowerCase().includes(search) &&
      (filter !== "featured" || p.featured) && (filter !== "resolved" || p.accepted_answer_id) &&
      (filter !== "unresolved" || !p.accepted_answer_id) && (mine !== "questions" || p.is_self) &&
      (mine !== "participated" || list.some(c => c.thread_id === p.thread_id && c.is_self))).reverse());
  }
}

function write(room: Room, suffix: string, b: Data) {
  const { activity, posts, grants, material } = room;
  if (suffix === "grants") {
    const i = grants.indexOf(b.account_id);
    if (b.active && i < 0) grants.push(b.account_id);
    if (!b.active && i >= 0) grants.splice(i, 1);
    audit(room, b.active ? "grant" : "revoke", b.account_id);
    return { account_id: b.account_id, active: b.active, version: room.audit.length };
  }
  if (suffix === "state") {
    if (b.expected_version !== activity.version) return conflict();
    activity.open = b.open;
    audit(room, b.open ? "open" : "close", activity.activity_id);
    return { activity_id: activity.activity_id, version: ++activity.version };
  }
  if (suffix === "materials/publication") {
    if (!material || b.source_id !== material.source_id || b.expected_version !== material.version) return conflict();
    material.public = b.public;
    return { publication_id: material.publication_id, public: material.public, version: ++material.version };
  }
  const moderate = suffix.startsWith("moderation/contents/");
  if (!activity.open && !moderate) return conflict("invalid_state");
  if (suffix === "contents") {
    if (!b.body?.trim() || (b.kind === "question" ? !b.title?.trim() : !posts.some(p => p.content_id === b.parent_id))) return conflict("request_invalid");
    const p = post(room, b);
    posts.push(p);
    return { content_id: p.content_id, version: 1 };
  }
  const [, id, op] = suffix.split("/");
  const item = posts.find(p => p.content_id === (moderate ? op : id));
  if (!item) return missing();
  if (item.version !== b.expected_version) return conflict();
  if (moderate) {
    if (["feature", "unfeature"].includes(b.action)) item.featured = b.action === "feature";
    else if (["remove", "restore"].includes(b.action)) item.removed = b.action === "remove";
    else return conflict("request_invalid");
    audit(room, b.action, item.content_id, b.reason);
  } else if (op === "accept") {
    if (b.answer_id && !posts.some(p => p.content_id === b.answer_id && p.thread_id === id && p.kind === "answer" && !p.withdrawn && !p.removed)) return missing();
    item.accepted_answer_id = b.answer_id;
  } else if (item.is_self && !item.withdrawn && (op === "edit" || op === "withdraw")) {
    (room.revisions[id] ??= []).unshift({ version: item.version, title: item.title, body: item.body ?? "", created_at: item.edited_at ?? item.created_at });
    item.withdrawn = op === "withdraw";
    item.body = item.withdrawn ? null : b.body;
    item.title = item.withdrawn ? null : b.title ?? item.title;
    if (item.withdrawn || b.material_references) item.material_references = references(room, b);
    item.edited_at = time();
  } else return conflict("invalid_state");
  if (item.withdrawn || item.removed) {
    const parent = posts.find(p => p.accepted_answer_id === item.content_id);
    if (parent) { parent.accepted_answer_id = null; parent.version++; }
  }
  return { content_id: item.content_id, version: ++item.version };
}

export function longTerm(path: string, method: string, body: Data, data: Data, empty: boolean, query: URLSearchParams): unknown {
  if (empty) return;
  const root = "/v1/long-term-networking/";
  if (path.startsWith(root)) return networking(path.slice(root.length), method, body, data, query);
  if (!path.includes("/after-class-discussion")) return;
  const rooms: Room[] = data.discussionRooms ??= [makeRoom(completed)];
  const create = path.match(/^\/v1\/operator\/courses\/[^/]+\/class-sessions\/([^/]+)\/after-class-discussion$/);
  if (method === "POST" && create) {
    const session = create[1];
    if (data.sessionTitles && !data.sessionTitles[session]) return missing();
    const existing = rooms.find(r => r.activity.class_session_id === session);
    if (existing) return existing.activity;
    const room = makeRoom(session);
    rooms.unshift(room);
    return room.activity;
  }
  if (path === "/v1/after-class-discussions") return page(rooms.filter(r =>
    !data.sessionTitles || data.sessionTitles[r.activity.class_session_id]).map(r => r.activity));
  if (path === "/v1/moderator/after-class-discussions") return page(rooms.filter(r => r.grants.includes(ids.account)).map(r => r.activity));
  const match = path.match(/^\/v1\/after-class-discussions\/([^/]+)(?:\/(.*))?$/);
  if (!match) return;
  const room = rooms.find(r => r.activity.activity_id === match[1]);
  if (!room) return missing();
  if (method === "GET") return read(room, match[2] ?? "", data, query);
  if (method === "POST") return write(room, match[2] ?? "", body);
}
