import { students, time } from "./fixtures";
import { exportRows } from "./management";
import type { Trial, Lesson } from "./teacher";
type Bag = Record<string, any>;
export function classRoster(t: Trial, s: Lesson): { key: string; name: string; status: string; }[] {
  if (s.meta.frozen) return s.meta.frozen;
  const people: { key: string; name: string; }[] = t.management.people?.filter((m: Bag) => m.enrolled && m.state === "active")
    .map((m: Bag) => ({ key: m.student_number, name: m.real_name }))
    ?? students.map(x => ({ key: x.stable_roster_key, name: x.display_name }));
  return people.map(({ key, name }, index) => ({
    key, name, status: s.meta.present ?
      (s.meta.present.find((item: Bag) => item.key === key)?.status ?? "未签到") :
      (index >= s.count ? "未签到" : index === 5 ? "迟到签到" : "按时签到")
  }));
}
export function checkIn(t: Trial, s: Lesson, key: string) {
  const roster = classRoster(t, s);
  const pupil = roster.find(p => p.key === key);
  if (!pupil || !s.checkIn || !["check_in_open", "active"].includes(s.phase)) return;
  if (pupil.status === "未签到") {
    pupil.status = s.phase === "active" ? "迟到签到" : "按时签到";
    s.meta.present = roster.filter(x => x.status !== "未签到");
    s.count = s.meta.present.length;
  }
  return pupil;
}
export function reports(path: string, method: string, b: Bag, t: Trial): unknown {
  const m = path.match(/\/(roster-reports|survey-export-artifacts)(?:\/([^/]+)\/(.+))?$/);
  if (!m) return;
  const [, area, id, op] = m;
  const exports: Bag[] = t.management.exports ??= [];
  const all = t.lessons.filter(s => s.phase === "completed").sort((a, b) => (b.completed ?? "").localeCompare(a.completed ?? "")).flatMap(s => {
    const roster = classRoster(t, s);
    const common = { class_session_id: s.id, session_title: s.title, frozen_at: s.completed, opens_at: s.opened ?? s.created };
    const list = [{
      ...common, report_id: s.id, title: "签到明细", report_kind: "attendance", activity_kind: "attendance",
      columns: ["演示学号", "姓名", "签到状态"], rows: roster.map(x => [x.key, x.name, x.status])
    }];
    for (const item of s.prep.items.filter(x => x.survey_definition_id)) {
      list.push({
        ...common, report_id: item.runtime_id, title: item.title, report_kind: "survey_completion", activity_kind: item.activity_kind,
        columns: ["演示学号", "姓名", "提交状态"], rows: roster.map(x => [x.key, x.name, "未提交"])
      });
      list.push({
        ...common, report_id: item.preparation_item_id, title: item.title, report_kind: "survey_answers", activity_kind: item.activity_kind,
        columns: ["演示学号", "姓名", "回答"], rows: []
      });
    }
    return list;
  });
  if (!id) return { reports: all.map(({ columns, rows, ...r }) => ({ ...r, row_count: rows.length })) };
  const artifact = exports.find(e => e.export_artifact_id === id);
  const r = all.find(x => x.report_id === (area === "roster-reports" ? id : artifact?.report_id));
  if (!r) return Response.json({ code: "resource_not_found" }, { status: 404 });
  if (op === "query") {
    const rows = r.rows.filter(x => !b.student_number || x[0].includes(b.student_number));
    return { report_id: id, frozen_at: r.frozen_at, columns: r.columns, rows: rows.slice(b.offset, b.offset + b.limit), total_rows: rows.length, offset: b.offset };
  }
  if (op === "export-attempts") {
    if (method === "GET") return { attempts: exports.filter(e => e.report_id === id) };
    const attempt = {
      report_id: id, export_attempt_id: crypto.randomUUID(), export_artifact_id: crypto.randomUUID(), frozen_result_revision_id: id,
      format: b.format, identity_presentation: "real_name", identity_access_audit_id: null, status: "ready", failure_code: null, created_at: time(), updated_at: time()
    };
    exports.unshift(attempt);
    return attempt;
  }
  if (op === "download-authorizations") return { download_grant: "SYNTHETIC-LOCAL-ONLY" };
  if (op === "download" && artifact) {
    const res = exportRows([r.columns, ...r.rows], artifact.format);
    res.headers.set("Content-Disposition", 'attachment; filename="classroom-' + r.activity_kind + '-' + r.report_kind + '-r1.' + artifact.format + '"');
    return res;
  }
}
