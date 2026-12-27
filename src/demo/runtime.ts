import { teacher, studioEdit, reflectLesson } from "./teacher";
import { demoMaterials, resetMaterials } from "./materials";
import contracts from "./contracts.json";
import { catalog } from "./catalog";
import {
  ids,
  csrf,
  course,
  students,
  teachingGroup,
  initialState,
  classSession,
  time,
  future,
  attendance,
  publicConsole,
  publicDeck,
  deckPackage,
  profile,
  projectionScope,
  accessCode,
  type DemoState,
  type Scene,
} from "./fixtures";
const stateKey = "pulse-visual-state-v1";
const scene = (): Scene =>
  (new URLSearchParams(location.search).get("scene") as Scene) || "ready";
export function readState(): DemoState {
  try {
    const state: DemoState = {
      ...initialState,
      ...JSON.parse(localStorage.getItem(stateKey) || "{}"),
    };
    reflectLesson(state);
    return state;
  } catch {
    return { ...initialState };
  }
}
export function saveState(state: DemoState) {
  studioEdit(state);
  persist(state);
}
function persist(state: DemoState, notify = true) {
  if (state.trial) delete state.trial.management.resources;
  reflectLesson(state);
  localStorage.setItem(stateKey, JSON.stringify(state));
  if (notify) window.dispatchEvent(new Event("pulse-demo-state"));
}
export function resetDemo() {
  resetMaterials();
  localStorage.removeItem(stateKey);
  for (const storage of [sessionStorage, localStorage])
    for (const key of Object.keys(storage))
      if (
        key.startsWith("classroom-tool") ||
        key.startsWith("course-deck:") ||
        key.startsWith("preparation:") ||
        key.startsWith("workspace:")
      )
        storage.removeItem(key);
}
export interface DemoRequest {
  method: string;
  path: string;
  status: number;
  kind: "mock" | "blocked" | "unsupported";
}
export const requests: DemoRequest[] = [];
function response(body: unknown, status = 200) {
  return new Response(
    [204, 205, 304].includes(status) ? null : JSON.stringify(body),
    {
      status,
      headers: {
        "Content-Type": "application/json",
        "X-Pulse-Visual": "synthetic-only",
      },
    },
  );
}
function log(
  method: string,
  path: string,
  status: number,
  kind: DemoRequest["kind"] = "mock",
) {
  requests.push({ method, path, status, kind });
  if (requests.length > 300) requests.shift();
}
const routes = contracts.map((route) => ({
  ...route,
  pattern: new RegExp(
    "^" +
    route.path
      .replace(/[.*+?^$()|[\]\\]/g, "\\$&")
      .replace(/\{[^}]+\}/g, "[^/]+") +
    "$",
  ),
}));
// Keep this synthetic session stable across focus checks so the workspace stays mounted.
const demoSessionExpiresAt = future();
function fallback(schema: string, example: unknown, state: DemoState): unknown {
  const session = classSession(state);
  const empty = scene() === "empty";
  const curated = catalog(schema, state, empty);
  if (curated !== undefined) return curated;
  const auth = {
    authenticated: true,
    account_id: ids.account,
    issued_at: "2026-10-24T00:00:00.000Z",
    expires_at: demoSessionExpiresAt,
    password_available: false,
  };
  const deckSummary = {
    deck_id: ids.deck,
    title: "从想法到原型",
    revision: 1,
    version_id: ids.version,
    archived: false,
    missing_summary_slides: [],
    used_in_sessions: [
      { class_session_id: ids.classroom, title: session.title },
    ],
    primary_language: "zh-CN",
    languages: ["zh-CN"],
  };
  switch (schema) {
    case "SessionView":
      return auth;
    case "SessionWriteContext":
      return { session: auth, csrf_token: csrf };
    case "CsrfBootstrap":
      return { csrf_token: csrf };
    case "AuthenticationMethod":
      return { method: "password" };
    case "OperatorCourseList":
    case "StudentCourseList":
      return { courses: empty ? [] : [course] };
    case "OperatorCourseDetail":
      return { course };
    case "OperatorCourseRoster":
      return { course, members: empty ? [] : students };
    case "StudentRosterSelfResponse":
      return {
        course,
        roster_member: { ...students[0], project_group: "灵感实验室" },
      };
    case "TeachingGroupList":
      return { teaching_groups: [teachingGroup] };
    case "ClassSessionView":
      return session;
    case "ClassSessionList":
      return {
        class_sessions: empty
          ? []
          : [
            session,
            {
              ...session,
              class_session_id: "20000000-0000-4000-8000-000000000002",
              title: "第 2 周 · 与 AI 一起拆解问题",
              state: "completed",
              completed_at: "2026-10-17T04:00:00.000Z",
            },
            {
              ...session,
              class_session_id: "20000000-0000-4000-8000-000000000003",
              title: "第 4 周 · 让作品走向真实用户",
              state: "draft",
              activated_at: null,
            },
          ],
      };
    case "AttendanceSummary":
      return attendance;
    case "AttendanceConfirmation":
      return {
        attendance_id: ids.account,
        session_participant_id: ids.account,
        class_session_id: ids.classroom,
        course_id: ids.course,
        roster_member_id: ids.account,
        status: "present",
        recorded_at: time(),
      };
    case "JoinFlowHandle":
      return {
        join_flow_handle: "SYNTHETIC-JOIN-DEMO-ONLY",
        class_session_id: ids.classroom,
        course_id: ids.course,
        issued_at: time(),
        expires_at: future(),
      };
    case "StudentDeckCover":
      return { deck: { ...publicDeck(state) } };
    case "LaunchPackage":
      return {
        class_session: session,
        join_ticket_family_id: ids.classroom,
        rotating_join_token: "SYNTHETIC-VISUAL-DEMO-NOT-A-REAL-JOIN-TOKEN",
        classroom_access_code: accessCode,
        short_link: `/student?access_code=${accessCode}`,
        bucket: 1,
        bucket_seconds: 10,
        server_time: time(),
      };
    case "ClassroomPreparation":
      return {
        initialized: true,
        revision: 1,
        confirmed_revision: 1,
        confirmed_at: time(),
        items: [],
      };
    case "TeachingConsoleRevision":
      return { revision: state.version };
    case "TeachingConsoleSnapshot":
      return {
        public: publicConsole(state),
        decks: empty
          ? []
          : [
            {
              ...publicDeck(state),
              notes: state.notes,
              notes_revision: state.version,
            },
          ],
        receipts: [],
        activities: [],
      };
    case "TeachingConsolePublicState":
      return publicConsole(state);
    case "CourseDeckList":
      return { decks: empty ? [] : [deckSummary] };
    case "CourseDeckDetail":
      return {
        deck: { ...publicDeck(state), revision: 1 },
        notes: state.notes,
        archived: false,
      };
    case "ClassDeckBinding":
      return { class_session_id: ids.classroom, deck_id: ids.deck, version: 1 };
    case "CourseDeckPublic":
      return { ...publicDeck(state), revision: 1 };
    case "ReturnableClassSessionList":
      return {
        class_sessions: empty
          ? []
          : [
            {
              class_session_id: ids.classroom,
              course_id: ids.course,
              course_name: course.display_name,
              title: session.title,
            },
          ],
      };
    case "StudentClassroomSnapshot":
      return {
        schema_version: 1,
        projection_scope: projectionScope,
        projection_version: state.version,
        class_session: session,
        current_activity: null,
      };
    case "StudentLearningSnapshot":
      return {
        class_session_id: ids.classroom,
        state: state.phase === "completed" ? "completed" : "active",
        deck: { ...publicDeck(state), revision: 1 },
        teacher_position: { slide_id: `slide-${state.slide + 1}`, step: 0 },
        learning: {
          bookmarked: false,
          revision: state.version,
          slide_id: `slide-${state.slide + 1}`,
          saved_version_id: ids.version,
          updated: false,
        },
      };
    case "DisplaySessionProjection":
      return {
        class_session: session,
        attendance,
        current_join_entry: {
          classroom_access_code: accessCode,
          short_link: `/student?access_code=${accessCode}`,
        },
        display_grant_expires_at: future(),
        projection_scope: projectionScope,
        projection_version: state.version,
        server_time: time(),
        current_activity: null,
      };
    case "StudentProfile":
      return profile(state);
    case "StudentAssistantPolicy":
      return {
        contract_version: 1,
        status: "paused",
        policy_version: 1,
        observed_at: time(),
        projection_scope: {
          course_reference: course.stable_course_key,
          session_reference: null,
          projection: "assistant-policy.v1",
        },
        projection_version: 1,
      };
    case "ClassSessionDisplayName":
      return {
        class_session_id: ids.classroom,
        course_id: ids.course,
        display_name: state.profileName,
        version: state.version,
      };
    case "StudentLiveClassroomSurvey":
      return { kind: "none" };
    default: {
      if (example && typeof example === "object" && !Array.isArray(example)) {
        const copy = { ...example } as Record<string, unknown>;
        if ("next_cursor" in copy) copy.next_cursor = null;
        if ("total" in copy) copy.total = 0;
        return copy;
      }
      return example;
    }
  }
}
function wait(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const abort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", abort, { once: true });
  });
}
export function installDemoRuntime() {
  if (!document.cookie.includes("classroom_tool_locale="))
    document.cookie = "classroom_tool_locale=zh-CN; Path=/; SameSite=Lax";
  const selectionKey = `classroom-tool.operator-selection.v1:${ids.account}`;
  if (!sessionStorage.getItem(selectionKey))
    sessionStorage.setItem(
      selectionKey,
      JSON.stringify({ courseId: ids.course, sessionId: ids.classroom }),
    );
  window.addEventListener("storage", event => {
    if (event.key !== stateKey) return;
    // A display heartbeat updates the receipt only. It must not trigger a
    // second cycle of classroom refreshes in all the open tabs.
    if (event.oldValue && event.newValue) {
      try { if (JSON.parse(event.oldValue).version === JSON.parse(event.newValue).version) return; } catch { }
    }
    window.dispatchEvent(new Event("pulse-peer-update"));
  });
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const raw = input instanceof Request ? input.url : String(input);
    const url = new URL(raw, location.origin);
    const method = (
      init?.method || (input instanceof Request ? input.method : "GET")
    ).toUpperCase();
    const path = url.pathname.replace(/^\/api/, "");
    let state = readState();
    if (url.origin !== location.origin) {
      log(method, url.pathname, 403, "blocked");
      throw new TypeError("视觉原型已阻止外部请求");
    }
    if (!url.pathname.startsWith("/api/")) return originalFetch(input, init);
    const signal =
      init?.signal ||
      (input instanceof Request ? input.signal : undefined) ||
      undefined;
    if (signal?.aborted) throw signal.reason;
    if (
      scene() === "loading" &&
      !path.includes("/session") &&
      !path.includes("/auth/")
    )
      await wait(12_000, signal);
    if (
      scene() === "error" &&
      !path.includes("/session") &&
      !path.includes("/auth/")
    ) {
      log(method, path, 503);
      return response(
        { code: "demo_unavailable", message: "合成错误状态" },
        503,
      );
    }
    if (
      (scene() === "signed-out" || state.signedOut) &&
      path.startsWith("/v1/session") &&
      method === "GET"
    ) {
      log(method, path, 401);
      return response({ code: "unauthenticated" }, 401);
    }
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const type = headers.get("content-type") ?? "";
    let body: Record<string, any> = {};
    if (method !== "GET") {
      if (type.includes("zip") || path.includes("/attachments") && !type.includes("json") || init?.body instanceof Blob) {
        // File uploads are represented by a synthetic sample. Do not read the binary.
        body.file = { name: url.searchParams.get("filename") ?? "演示文件", type, size: init?.body instanceof Blob ? init.body.size : 0 };
      } else {
        try { body = JSON.parse(typeof init?.body === "string" ? init.body : input instanceof Request ? await input.clone().text() : "{}") ?? {}; } catch { }
      }
      // Other local writes may have completed while the request was being decoded.
      state = readState();
    }
    const route = routes.find(r => r.method === method && r.pattern.test(path));
    const result = teacher(path, method, body, state, scene() === "empty", url.searchParams, headers.get("idempotency-key") ?? "");
    if (result !== undefined) {
      const res = result instanceof Response ? result : response(result, route?.status ?? 200);
      if (res.ok && method !== "GET") {
        const receipt = path.endsWith("/teaching-console/receipt");
        if (!receipt) state.version++;
        try { persist(state, !receipt); } catch {
          log(method, path, 507);
          return response({ code: "dependency_unavailable" }, 507);
        }
      }
      log(method, path, res.status);
      return res;
    }
    if (path === "/v1/display/device-session") {
      log(method, path, method === "DELETE" ? 204 : 200);
      return method === "DELETE"
        ? response(null, 204)
        : response({
          class_session_id: ids.classroom,
          grant: "SYNTHETIC-DISPLAY-DEMO-ONLY",
          course_reference: course.stable_course_key,
          expires_at: future(),
        });
    }
    if (path === "/v1/session" && method === "DELETE") {
      state.signedOut = true;
      saveState(state);
      log(method, path, 204);
      return response(null, 204);
    }
    if (path === "/v1/auth/synthetic/session" && method === "POST") {
      state.signedOut = false;
      saveState(state);
      log(method, path, 201);
      return response(fallback("SessionView", {}, state), 201);
    }
    // In-memory stream, no persistent HTTP connection and no production service.
    if (path === "/v1/realtime/projection-invalidations") {
      let cleanup = () => { };
      const stream = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(new TextEncoder().encode(": synthetic visual demo\n\n"));
          const change = () => {
            const state = readState();
            const notice = {
              schema_version: 1,
              event_id: crypto.randomUUID(),
              scope: {
                course_reference:
                  url.searchParams.get("course_reference") || ids.course,
                session_reference:
                  url.searchParams.get("session_reference") || null,
                projection:
                  url.searchParams.get("projection") || "class-session.v1",
              },
              version: state.version,
            };
            c.enqueue(
              new TextEncoder().encode(
                "event: projection-invalidation.v1\ndata: " +
                JSON.stringify(notice) +
                "\n\n",
              ),
            );
          };
          const abort = () => {
            cleanup();
            try {
              c.close();
            } catch { }
          };
          cleanup = () => {
            window.removeEventListener("pulse-demo-state", change);
            window.removeEventListener("storage", change);
            signal?.removeEventListener("abort", abort);
          };
          window.addEventListener("pulse-demo-state", change);
          window.addEventListener("storage", change);
          signal?.addEventListener("abort", abort, { once: true });
        },
        cancel() {
          cleanup();
        },
      });
      log(method, path, 200);
      return new Response(stream, {
        headers: { "Content-Type": "text/event-stream" },
      });
    }
    const material = demoMaterials(path, method, body, scene() === "empty", state.trial);
    if (material) {
      log(method, path, material.status);
      return material;
    }
    if (!route) {
      log(method, path, 422, "unsupported");
      window.dispatchEvent(
        new CustomEvent("pulse-demo-notice", {
          detail: "此操作尚未加入视觉演示。",
        }),
      );
      return response({ code: "demo_not_implemented" }, 422);
    }
    if (method !== "GET") {
      let handled = false;
      const transition = path.split("/").at(-1);
      if (
        [
          "activate",
          "complete",
          "open-check-in",
          "close-check-in",
          "reopen-check-in",
        ].includes(transition || "")
      ) {
        if (transition === "activate") state.phase = "active";
        if (transition === "complete") state.phase = "completed";
        if (transition === "open-check-in") state.phase = "check_in_open";
        state.checkInOpen = transition !== "close-check-in";
        handled = true;
      }
      if (path.endsWith("/teaching-console/control")) {
        if (typeof body.position?.deck_id === "string") state.mode = "slides";
        if (typeof body.position?.slide_id === "string")
          state.slide = Math.min(
            2,
            Math.max(0, Number(body.position.slide_id.split("-").at(-1)) - 1),
          );
        if (body.mode === "slides" || body.mode === "check_in")
          state.mode = body.mode;
        handled = true;
      }
      if (path.endsWith("/profile") || path.endsWith("/display-name")) {
        if (typeof body.display_name === "string")
          state.profileName = body.display_name;
        handled = true;
      }
      if (
        path === "/v1/join/exchange" ||
        /\/(check-in|learning|position|bookmark|receipt|notes)$/.test(path)
      ) {
        state.checkedIn = true;
        // The editor saves one page at a time, including clearing an existing note.
        if (path.endsWith("/teaching-console/notes") &&
          typeof body.slide_id === "string" && typeof body.notes === "string") {
          state.notes = {
            ...(typeof state.notes === "object" ? state.notes : {}),
            [body.slide_id]: body.notes,
          };
        } else if (body.notes && typeof body.notes === "object") {
          state.notes = body.notes;
        }
        handled = true;
      }
      if (!handled) {
        log(method, path, 422, "unsupported");
        window.dispatchEvent(
          new CustomEvent("pulse-demo-notice", {
            detail: "此操作尚未加入视觉演示，页面内容未更改。",
          }),
        );
        return response({ code: "demo_not_implemented" }, 422);
      }
      state.version++;
      saveState(state);
    }
    if (
      [
        "ExitPulse",
        "OperatorSpeedNetworkingSnapshot",
        "TeacherA1OperatorSnapshot",
        "ContinuousNetworkingOperatorSnapshot",
        "ProfileGraphOperatorSnapshot",
        "ProfileGraphStudentSnapshot",
        "ProfileGraphDisplaySnapshot",
      ].includes(route.schema)
    ) {
      log(method, path, 404);
      return response({ code: "not_found" }, 404);
    }
    log(method, path, route.status);
    return response(fallback(route.schema, route.example, state), route.status);
  };
  class DemoEventSource extends EventTarget {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSED = 2;
    CONNECTING = 0;
    OPEN = 1;
    CLOSED = 2;
    readyState = 1;
    withCredentials = false;
    private removeChange = () => { };
    url: string;
    onopen: ((e: Event) => void) | null = null;
    onmessage: ((e: MessageEvent) => void) | null = null;
    onerror: ((e: Event) => void) | null = null;
    constructor(url: string | URL) {
      super();
      this.url = String(url);
      const change = () => {
        if (this.readyState !== 1) return;
        const query = new URL(this.url, location.origin).searchParams;
        const state = readState();
        const notice = {
          schema_version: 1,
          event_id: crypto.randomUUID(),
          scope: {
            course_reference:
              query.get("course_reference") || course.stable_course_key,
            session_reference: query.get("session_reference") || null,
            projection: query.get("projection") || "class-session.v1",
          },
          version: state.version,
        };
        this.dispatchEvent(
          new MessageEvent("projection-invalidation.v1", {
            data: JSON.stringify(notice),
          }),
        );
      };
      window.addEventListener("storage", change);
      window.addEventListener("pulse-demo-state", change);
      this.removeChange = () => {
        window.removeEventListener("storage", change);
        window.removeEventListener("pulse-demo-state", change);
      };

      queueMicrotask(() => {
        if (this.readyState !== 1) return;
        const event = new Event("open");
        this.dispatchEvent(event);
        this.onopen?.(event);
      });
    }
    close() {
      this.removeChange();
      this.readyState = 2;
    }
  }
  window.EventSource = DemoEventSource as unknown as typeof EventSource;
  Object.assign(window, {
    __PULSE_DEMO__: {
      requests,
      readState,
      saveState,
      resetDemo,
      synthetic: true,
    },
  });
}
