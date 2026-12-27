import type { HistoryItem, HistoryManagement, ManagedRosterMember, ProjectTeamsView, QuizDefinition, SurveyDefinition } from "@classroom-tool/api-client";
import type { getDeck } from "./library";
import { strToU8, zipSync } from "fflate";
import { historyClass, survey, surveyId } from "./catalog";
import { course, deckPackage, ids, initialState, publicDeck, students, teachingGroup, time } from "./fixtures";

type Data = Record<string, any>;
type Person = ManagedRosterMember & { enrolled: boolean; team: string | null; };
type Team = Omit<ProjectTeamsView["groups"][number], "state" | "members" | "max_members">;
const uid = () => crypto.randomUUID();
const fail = (code = "stale_version", status = 409, extra = {}) =>
  Response.json({ code, message: code, requestId: uid(), ...extra }, { status });

// Resolve current library references on read. Never embed courseware or answer keys in the history list.
type Resources = {
  decks: Record<string, ReturnType<typeof getDeck>>;
  surveys: Record<string, SurveyDefinition>;
  quizzes: Record<string, QuizDefinition>;
};
type HistorySource = { kind: "survey" | "quiz"; source_id: string; source_activity_id?: string; };

function sourceFor<T>(library: Record<string, T> | undefined, item: HistoryItem, id: string | null) {
  return library?.[item.source_activity_id ?? ""] ?? library?.[id ?? ""];
}

function titled(item: HistoryItem, resources?: Resources): HistoryItem {
  const title = item.deck_id ? resources?.decks[item.deck_id]?.package.title
    : item.survey_id ? sourceFor(resources?.surveys, item, item.survey_id)?.title
      : sourceFor(resources?.quizzes, item, item.quiz_library_id)?.title["zh-CN"];
  return { ...item, title: title || item.title };
}

function historyItem(history_id: string, item: Data, resources?: Resources): HistoryItem {
  const { kind, source_id } = item;
  return titled({
    item_id: item.item_id || uid(), history_id, course_id: ids.course, kind,
    deck_id: kind === "deck" ? source_id : null,
    quiz_library_id: kind === "quiz" ? source_id : null,
    survey_id: kind === "survey" ? source_id : null,
    source_activity_id: item.source_activity_id ?? null, quiz_definition_id: null,
    title: item.title ?? (kind === "deck" ? deckPackage.title : kind === "survey" ? survey().title : "合成课堂测验"),
    visible: item.visible ?? true, others_visible: item.others_visible ?? true,
    answers_visible: item.answers_visible ?? false,
  }, resources);
}

function histories(data: Data): HistoryManagement[] {
  const seed = historyClass();
  return data.history ??= [{
    ...seed, source_class_id: "20000000-0000-4000-8000-000000000002",
    can_manage_helper: true,
    items: [historyItem(seed.history_id, { kind: "deck", source_id: ids.deck })],
  }];
}

function addHistory(data: Data, source_class_id: string | null, title: string, decks: string[], items: HistorySource[] = []) {
  const history_id = uid();
  const row = {
    history_id, course_id: ids.course, source_class_id, title, created_at: time(),
    published: false, archived: false, revision: 1, helper_enabled: false,
    can_manage_helper: true,
    items: [...decks.map(source_id => ({ kind: "deck", source_id })), ...items]
      .map(source => historyItem(history_id, source, data.resources)),
  };
  histories(data).unshift(row);
  return row;
}

export function recordHistory(data: Data, sessionId: string, title: string, deckIds: string[], items: HistorySource[] = []): void {
  if (!histories(data).some(row => row.source_class_id === sessionId))
    addHistory(data, sessionId, title, deckIds, items);
}

function preview(item: HistoryItem, resources?: Resources) {
  if (item.deck_id) {
    const deck = resources?.decks[item.deck_id] ??
      (item.deck_id === ids.deck ? { ...publicDeck(initialState), revision: 1 } : undefined);
    return { ...item, deck };
  }
  if (item.survey_id) {
    const source = sourceFor(resources?.surveys, item, item.survey_id) ??
      (item.survey_id === surveyId ? survey() : undefined);
    return {
      ...item, anonymous: source?.default_participation_mode === "anonymous",
      questions: source?.questions.map(q => ({
        questionId: q.question_id, prompt: q.prompt,
        options: q.options.map(o => ({ optionId: o.option_id, label: o.label })),
      })) ?? [],
    };
  }
  const quiz = sourceFor(resources?.quizzes, item, item.quiz_library_id);
  const title = item.title ?? "Quiz";
  return {
    ...item,
    definition: {
      title: quiz?.title ?? { "zh-CN": title, en: title },
      instructions: quiz?.instructions,
      questions: quiz?.questions.map(q => ({
        id: q.id, body: q.body, options: q.options,
        ...(item.answers_visible ? {
          correctOptions: q.correctOptions, explanation: q.explanation,
          assessment: q.assessment, scoring: q.scoring,
        } : {}),
      })) ?? [],
    },
  };
}

function historyRequest(path: string, method: string, body: Data, data: Data, empty: boolean) {
  const match = path.match(/^\/v1\/(operator|student)\/courses\/[^/]+\/history-classes(?:\/([^/]+)(\/preview)?)?$/);
  if (!match) return;
  const [, role, id, previewPath] = match;
  const list = histories(data);
  const row = list.find(item => item.history_id === id);
  if (method === "GET") {
    const visible = list.filter(item => role === "operator" || (item.published && !item.archived));
    if (!id) return { classes: empty ? [] : visible.map(({ items, ...summary }) => summary) };
    if (!row || !visible.includes(row)) return fail("resource_not_found", 404);
    const items = row.items.map(item => titled(item, data.resources));
    if (role === "operator" && !previewPath) return { ...row, items };
    return { ...row, manual: !row.source_class_id, items: items.filter(i => i.visible).map(i => preview(i, data.resources)) };
  }
  if (method !== "POST" || role !== "operator" || previewPath) return;
  if (!id && body.action === "create") return addHistory(data, null, body.title, []);
  if (!row || body.expected_revision !== row.revision) return fail();
  switch (body.action) {
    case "save":
      row.title = body.title;
      row.helper_enabled = body.helper_enabled ?? row.helper_enabled;
      row.items = body.items.map((item: Data) => {
        const original = row.items.find(i => i.item_id === item.item_id);
        return historyItem(row.history_id, { ...original, ...item }, data.resources);
      });
      break;
    case "delete": list.splice(list.indexOf(row), 1); break;
    case "publish": case "withdraw": case "restore": case "archive":
      row.published = body.action === "publish";
      row.archived = body.action === "archive";
      break;
    default: return;
  }
  return { history_id: id, revision: ++row.revision };
}

function person(student_number: string, real_name: string, profile?: Data): Person {
  return {
    roster_member_id: uid(), student_number, real_name, enrolled: !!profile,
    major: profile?.major ?? "", education_level: profile?.education_level ?? "",
    team: null, project_group: "", state: "active", version: 1,
    teaching_group_id: ids.group, teaching_group_name: teachingGroup.display_name,
    activation_status: "not_activated", last_login_at: null,
    password_status: "unavailable", school_status: "unregistered",
  };
}

function roster(data: Data): Person[] {
  return data.people ??= [
    ...students.map((student, i) => ({
      ...person(student.stable_roster_key, student.display_name, {
        major: i % 2 ? "人工智能" : "计算机科学", education_level: "本科",
      }),
      roster_member_id: ids.account.slice(0, -1) + String(i + 1),
      activation_status: "active", last_login_at: time(),
      team: i < 3 ? ids.group : null, project_group: i < 3 ? "灵感实验室" : "",
    })),
    { ...person("DEMO-007", "演示同学 G"), roster_member_id: ids.account.slice(0, -1) + "7" },
  ];
}

function directoryEntry(member: Person) {
  const { roster_member_id, student_number, real_name, major, education_level, project_group,
    state, version, teaching_group_id, teaching_group_name, password_status, school_status } = member;
  return {
    account_id: roster_member_id, student_number, real_name, password_status, school_status,
    source: "legacy_roster", identity_status: "ready",
    active_course_count: Number(member.enrolled && state === "active"),
    courses: member.enrolled ? [{
      course_id: ids.course, course_name: course.display_name, roster_member_id, major,
      education_level, project_group, state, version, teaching_group_id, teaching_group_name,
    }] : [],
  };
}

function teams(method: string, body: Data, data: Data, members: Person[]) {
  const groups: Team[] = data.teams ??= [{
    group_id: ids.group, name: "灵感实验室", project_title: "校园灵感收集站",
    description: "把日常遇到的小问题，变成值得尝试的创意。", revision: 1,
  }];
  const capacity = data.capacity ??= { mode: "unified", revision: 1, max_members: 6 };
  const invitations: ProjectTeamsView["invitations"] = data.invites ??= [];
  const audit: ProjectTeamsView["audit"] = data.teamAudit ??= [];
  const occupants = (g: Team) => members.filter(m => m.team === g.group_id);
  if (method === "GET") return {
    groups: groups.map(g => {
      const enrolled = occupants(g);
      return {
        ...g, max_members: capacity.max_members,
        state: enrolled.filter(m => m.state === "active").length >= 3 ? "formed" : "assembling",
        members: enrolled.map(m => ({
          roster_member_id: m.roster_member_id, display_name: m.real_name, active: m.state === "active",
        })),
      };
    }),
    candidates: members.filter(m => !m.team && m.state === "active").map(m => ({
      roster_member_id: m.roster_member_id, display_name: m.real_name, login_id: m.student_number,
    })),
    invitations, capacity_policy: capacity, audit, notices: [], self_roster_member_id: null,
  };
  if (method !== "POST") return;
  const { action, expected_revision, roster_member_id, name, project_title, description, max_members } = body;
  const target = groups.find(g => g.group_id === (body.group_id ?? body.to_group_id));
  const member = members.find(m => m.roster_member_id === roster_member_id);
  if (target && expected_revision != null && target.revision !== expected_revision) return fail();
  const full = target && capacity.max_members != null && occupants(target).length >= capacity.max_members;
  let group_id = target?.group_id ?? null;
  let detail: Data = { name: target?.name };
  switch (action) {
    case "set_course_capacity": {
      if (expected_revision !== capacity.revision) return fail();
      const conflicts = groups.filter(g => max_members != null && occupants(g).length > max_members);
      if (conflicts.length) return fail("project_group_capacity_below_members", 409, {
        over_capacity_groups: conflicts.map(g => ({
          group_id: g.group_id, name: g.name, member_count: occupants(g).length,
        })),
      });
      detail = { before: { max_members: capacity.max_members }, after: { max_members } };
      capacity.max_members = max_members;
      capacity.revision++;
      break;
    }
    case "create": case "edit":
      if (groups.some(g => g !== target && g.name === name)) return fail("member_conflict");
      detail = { before: { name: target?.name }, after: { name } };
      if (action === "create") {
        group_id = uid();
        groups.push({ group_id, name, project_title, description, revision: 1 });
      } else {
        if (!target) return fail();
        for (const invitation of invitations) if (invitation.group_id === target.group_id) invitation.group_name = name;
        Object.assign(target, { name, project_title, description, revision: target.revision + 1 });
      }
      break;
    case "move": {
      if (!member || member.team !== body.from_group_id || (body.to_group_id && !target)) return fail();
      if (full) return fail("project_group_full");
      const from = groups.find(g => g.group_id === member.team);
      if ((from?.revision ?? null) !== body.from_revision || (target?.revision ?? null) !== body.to_revision) return fail();
      detail = { name: member.real_name, from_name: from?.name, to_name: target?.name ?? "未组队" };
      member.team = group_id;
      if (from) from.revision++;
      if (target) target.revision++;
      data.invites = invitations.filter(i => i.roster_member_id !== roster_member_id);
      break;
    }
    case "dissolve":
      if (!target) return fail();
      for (const m of occupants(target)) m.team = null;
      groups.splice(groups.indexOf(target), 1);
      data.invites = invitations.filter(i => i.group_id !== group_id);
      break;
    case "invite":
      if (!target || !member || member.team || invitations.some(i =>
        i.roster_member_id === roster_member_id && i.group_id === group_id)) return fail();
      if (full) return fail("project_group_full");
      invitations.push({
        invitation_id: uid(), group_id: target.group_id,
        group_name: target.name, roster_member_id, invitee_name: member.real_name
      });
      break;
    case "cancel_invitation": {
      const invitation = invitations.find(i => i.invitation_id === body.invitation_id);
      if (!invitation) return fail();
      group_id = invitation.group_id;
      detail = { name: invitation.group_name, to_name: invitation.invitee_name };
      invitations.splice(invitations.indexOf(invitation), 1);
      break;
    }
    default: return;
  }
  audit.unshift({ event_id: uid(), group_id, action, detail, created_at: time(), actor_name: "演示教师" });
  return { group_id };
}

// Keep both downloads local. Spreadsheet cells are text, including any leading zeroes.
function exportRoster(members: Person[], format: string) {
  const rows = [
    ["演示学号", "姓名", "专业", "本／研", "历史分组备注", "班级状态"],
    ...members.map(m => [m.student_number, m.real_name, m.major, m.education_level,
    m.project_group, m.state === "active" ? "在班" : "已移出"]),
  ];
  return exportRows(rows, format);
}

export function exportRows(rows: string[][], format: string) {
  if (format === "csv") {
    const csv = rows.map(row => row.map(value => {
      const text = /^\s*[=+@-]/.test(value) ? "'" + value : value;
      return '"' + text.replaceAll('"', '""') + '"';
    }).join(",")).join("\r\n");
    return new Response("\uFEFF" + csv, { headers: { "Content-Type": "text/csv;charset=utf-8" } });
  }
  const xml = (text: string) => text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const sheet = rows.map(row => "<row>" + row.map(v =>
    '<c t="inlineStr"><is><t xml:space="preserve">' + xml(v) + "</t></is></c>"
  ).join("") + "</row>").join("");
  const base = "http://schemas.openxmlformats.org/";
  const rel = base + "officeDocument/2006/relationships";
  const ns = base + "spreadsheetml/2006/main";
  const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
  const relationship = (type: string, target: string) => strToU8(
    `<Relationships xmlns="${base}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/${type}" Target="${target}"/></Relationships>`
  );
  const file = zipSync({
    "[Content_Types].xml": strToU8(`<Types xmlns="${base}package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="${mime}sheet.main+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="${mime}worksheet+xml"/></Types>`),
    "_rels/.rels": relationship("officeDocument", "xl/workbook.xml"),
    "xl/workbook.xml": strToU8(`<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="合成演示数据" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": relationship("worksheet", "worksheets/sheet1.xml"),
    "xl/worksheets/sheet1.xml": strToU8(`<worksheet xmlns="${ns}"><sheetData>${sheet}</sheetData></worksheet>`),
  });
  return new Response(new Uint8Array(file), { headers: { "Content-Type": mime + "sheet" } });
}

export function management(
  path: string, method: string, body: Data, data: Data, empty: boolean, query: URLSearchParams,
): unknown {
  if (path.includes("/history-classes")) return historyRequest(path, method, body, data, empty);
  const directory = "/v1/operator/student-directory/students";
  const prefix = "/v1/operator/courses/" + ids.course + "/";
  const route = path.startsWith(prefix) ? path.slice(prefix.length) : "";
  if (!path.startsWith(directory) && !/^(members|member-audit|roster|student-enrollments|project-teams|project-groups)(\/|$)/.test(route)) return;
  const people = empty && method === "GET" ? [] : roster(data);
  const members = people.filter(m => m.enrolled);
  const audit = data.memberAudit ??= [];
  const log = (m: Person, action: string) => {
    audit.unshift({
      audit_id: uid(), roster_member_id: m.roster_member_id, student_number: m.student_number,
      real_name: m.real_name, actor: "演示教师", action, created_at: time(),
    });
  };
  if (route === "project-teams") return teams(method, body, empty && method === "GET" ? { teams: [] } : data, members);
  if (method === "GET") {
    if (route === "members") return { members };
    if (route === "roster") return {
      course, members: members.filter(m => m.state === "active")
        .map(m => ({ stable_roster_key: m.student_number, display_name: m.real_name }))
    };
    if (route === "member-audit") return { entries: empty ? [] : audit };
    if (path === directory) {
      const term = (query.get("query") ?? "").toLowerCase();
      const all = people.map(directoryEntry);
      const unassigned = all.filter(m => !m.active_course_count);
      const pool = query.get("state") === "unassigned" ? unassigned : all;
      return {
        students: pool.filter(m => (m.student_number + " " + m.real_name).toLowerCase().includes(term)),
        total: all.length, unassigned: unassigned.length, next_cursor: null,
      };
    }
    if (path.startsWith(directory + "/")) {
      const found = people.find(m => m.roster_member_id === path.split("/").at(-1));
      return found ? directoryEntry(found) : fail("resource_not_found", 404);
    }
    return;
  }
  if (method === "POST" && route === "members/export" && body.confirmed_real_name_access)
    return exportRoster(members, body.format);
  if (method === "POST" && path === directory) {
    if (people.some(m => m.student_number === body.student_number)) return fail("student_identity_conflict");
    const enrollment = body.enrollments?.[0];
    if (enrollment && (enrollment.course_id !== ids.course || enrollment.teaching_group_id !== ids.group))
      return fail("student_teaching_group_required", 422);
    const member = person(body.student_number, body.real_name, enrollment);
    people.unshift(member);
    if (member.enrolled) log(member, "create");
    return directoryEntry(member);
  }
  if (method === "POST" && route === "student-enrollments") {
    const member = people.find(m => m.roster_member_id === body.student_account_id);
    if (!member || member.enrolled) return fail("student_restore_required");
    if (body.teaching_group_id !== ids.group) return fail("student_teaching_group_required", 422);
    member.enrolled = true;
    member.major = body.major;
    member.education_level = body.education_level;
    log(member, "create");
    return member;
  }
  if (method === "POST" && route === "project-groups/import") {
    // Only adjust the group labels of existing demonstration members.
    const updates = (body.rows as Data[]).map(row => ({
      member: members.find(m => m.student_number === row.student_number && m.version === row.version),
      label: row.project_group,
    }));
    if (updates.some(change => !change.member)) return fail();
    for (const { member, label } of updates) {
      member!.project_group = label;
      member!.version++;
      log(member!, "update");
    }
    return { updated: updates.length };
  }
  const [, id, action] = route.split("/");
  if (route.startsWith("members/") && ((method === "PATCH" && !action) || (method === "POST" && action === "state"))) {
    const member = members.find(m => m.roster_member_id === id);
    if (!member || body.version !== member.version) return fail();
    if (action === "state") {
      member.state = body.state;
      log(member, member.state === "active" ? "restore" : "remove");
    } else {
      member.real_name = body.real_name;
      member.major = body.major;
      member.education_level = body.education_level;
      log(member, "update");
    }
    member.version++;
    return member;
  }
}
