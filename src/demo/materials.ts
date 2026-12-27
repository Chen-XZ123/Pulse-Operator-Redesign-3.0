import type {
  CourseAttachment, ClassroomAttachmentsSnapshot, HistoryManagement, MaterialControls,
} from "@classroom-tool/api-client";
import { ids, time } from "./fixtures";
import { historyId } from "./catalog";
import type { Trial } from "./teacher";

// Files belong to a deck; publication and presentation belong to one classroom.
const key = "pulse-visual-materials-v1";
const original = "60000000-0000-4000-8000-000000000001";
const past = "20000000-0000-4000-8000-000000000002";
const sample = "# 合成课堂资料\n\n这是一份视觉演示附件。所有操作仅保存在本浏览器。";
const notice = "已生成模拟附件。原文件内容未上传或保存，预览和下载均使用合成示例。";
const placeholder = "# 课堂附件模拟预览\n\n" + notice;
const controls: MaterialControls = {
  page: 1, zoom: 1, scroll_x: 0, scroll_y: 0, playing: false, position_seconds: 0, volume: 1, muted: false,
};
type Room = Pick<ClassroomAttachmentsSnapshot, "revision" | "presentation"> & { published: string[]; };
interface Materials {
  files: CourseAttachment[];
  rooms: Record<string, Room>;
}
function example(deckId: string, name: string, id: string): CourseAttachment {
  return {
    attachment_id: id, deck_id: deckId, course_id: ids.course, filename: name,
    media_type: "text/markdown", kind: "md", size_bytes: new Blob([id === original ? sample : placeholder]).size,
    revision: 1, created_at: id === original ? "2026-10-24T02:00:00.000Z" : time(),
  };
}
function load(): Materials {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key) ?? "null"); } catch { /* Start with the demo file. */ }
  if (Array.isArray(saved?.files) && saved?.rooms) return saved;
  // Preserve the publication toggle and preview of the older single-class demo.
  return {
    files: [example(ids.deck, "合成课堂资料.md", original)],
    rooms: {
      [ids.classroom]: {
        revision: saved?.revision ?? 1, published: saved?.published === false ? [] : [original],
        presentation: saved?.presentation ?? null,
      },
      [past]: { revision: 1, published: [original], presentation: null },
    },
  };
}
function save(state: Materials) {
  localStorage.setItem(key, JSON.stringify(state));
  window.dispatchEvent(new Event("pulse-demo-state"));
}
export function resetMaterials() { localStorage.removeItem(key); }
const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "X-Pulse-Visual": "synthetic-only" } });
const missing = () => json({ code: "resource_not_found" }, 404);
const stale = () => json({ code: "stale_version" }, 409);
const file = (id: string) => new Response(id === original ? sample : placeholder, {
  headers: { "Content-Type": "text/markdown; charset=utf-8", "X-Pulse-Visual": "synthetic-only" },
});

export function demoMaterials(
  path: string, method: string, body: Record<string, any>, empty: boolean, trial?: Trial,
): Response | undefined {
  const match = path.match(/^\/v1\/(operator|student|display)(?:\/courses\/([^/]+))?\/(decks|class-sessions|history-classes)\/([^/]+)\/attachments(?:\/([^/]+)(\/file)?)?$/);
  if (!match) return;
  const [, role, courseId, area, target, fileId, download] = match;
  const teacher = role === "operator";
  if (role !== "display" && courseId !== ids.course) return missing();
  if (method !== "GET" && (!teacher || empty)) return missing();
  const state = load();
  if (area === "decks") {
    if (!teacher || (trial ? !Object.hasOwn(trial.library, target) : target !== ids.deck)) return missing();
    const list = () => empty ? [] : state.files.filter(a => a.deck_id === target);
    if (method === "GET") {
      if (!fileId) return json({ attachments: list() });
      return download && list().some(a => a.attachment_id === fileId) ? file(fileId) : missing();
    }
    if (method !== "POST" || download) return;
    if (fileId) {
      const item = list().find(a => a.attachment_id === fileId);
      if (!item || body.action !== "delete") return missing();
      if (item.revision !== body.expected_revision) return stale();
      if (Object.entries(state.rooms).some(([id, room]) =>
        room.presentation?.attachment_id === fileId &&
        (!trial || trial.lessons.some(s => s.id === id && s.phase !== "completed" && s.decks.includes(target))),
      )) return json({ code: "attachment_in_use" }, 409);
      state.files = state.files.filter(a => a !== item);
      for (const room of Object.values(state.rooms)) {
        room.published = room.published.filter(id => id !== fileId);
        if (room.presentation?.attachment_id === fileId) room.presentation = null;
      }
      save(state);
      return json({ attachments: list() });
    }
    // The runtime passes only metadata. Never copy the selected file into browser storage.
    const meta = body.file;
    if (!meta?.name || !/\.(pdf|png|jpe?g|webp|gif|mp4|webm|csv|md)$/iu.test(meta.name))
      return json({ code: "attachment_invalid_file" }, 422);
    if (meta.size > 128 * 1024 * 1024) return json({ code: "attachment_too_large" }, 413);
    if (list().length >= 20) return json({ code: "attachment_limit_reached" }, 409);
    const item = example(target, "模拟附件 · " + meta.name.replace(/\.md$/i, "") + ".md", crypto.randomUUID());
    state.files.push(item);
    save(state);
    window.dispatchEvent(new CustomEvent("pulse-demo-notice", { detail: notice }));
    return json(item, 201);
  }
  const history = area === "history-classes";
  let session = target;
  if (history) {
    const rows: HistoryManagement[] | undefined = trial?.management.history;
    const row = rows?.find(x => x.history_id === target);
    if (role !== "student" || (row ? !row.published || row.archived : rows || target !== historyId)) return missing();
    session = row ? row.source_class_id ?? "" : past;
  }
  const lesson = trial?.lessons.find(x => x.id === session);
  const decks = lesson?.decks ?? (!trial && [past, ids.classroom].includes(session) ? [ids.deck] : []);
  if (session && trial && !lesson && !history) return missing();
  const room = state.rooms[session] ??= { revision: 1, presentation: null, published: [] };
  const linked = empty ? [] : state.files.filter(a => decks.includes(a.deck_id));
  if (method === "POST" && !fileId) {
    if (body.expected_revision !== room.revision) return stale();
    const id = body.attachment_id;
    if (body.action !== "hide" && !linked.some(a => a.attachment_id === id)) return missing();
    switch (body.action) {
      case "publish": if (!room.published.includes(id)) room.published.push(id); break;
      case "withdraw": room.published = room.published.filter(x => x !== id); break;
      case "display": room.presentation = { attachment_id: id, controls: { ...controls }, updated_at: time() }; break;
      case "hide": room.presentation = null; break;
      case "control":
        if (!room.presentation || room.presentation.attachment_id !== id) return stale();
        Object.assign(room.presentation.controls, body.controls);
        room.presentation.updated_at = time();
        break;
      default: return;
    }
    room.revision++;
    save(state);
  } else if (method !== "GET") return;
  const presentation = !history && lesson?.phase !== "completed" &&
    linked.some(a => a.attachment_id === room.presentation?.attachment_id) ? room.presentation : null;
  const attachments = linked.map(a => ({
    ...a, published: room.published.includes(a.attachment_id),
    deck_title: trial?.library[a.deck_id]?.title ?? "从想法到原型",
  })).filter(a => teacher || a.published || (role === "display" && presentation?.attachment_id === a.attachment_id));
  if (fileId) return download && attachments.some(a => a.attachment_id === fileId) ? file(fileId) : missing();
  return json({ revision: room.revision, server_time: time(), attachments, presentation: role === "student" ? null : presentation });
}
