/** All names, IDs, class records and content here are synthetic demo data. */
export const ids = {
  course: "10000000-0000-4000-8000-000000000001",
  classroom: "20000000-0000-4000-8000-000000000001",
  account: "30000000-0000-4000-8000-000000000001",
  group: "40000000-0000-4000-8000-000000000001",
  deck: "50000000-0000-4000-8000-000000000001",
  version: "60000000-0000-4000-8000-000000000001",
};
export const csrf = "SYNTHETIC-VISUAL-DEMO-ONLY";
export const accessCode = "DEMO-ABCD-EFGH";
export const course = {
  course_id: ids.course,
  stable_course_key: "visual-vibe-coding",
  display_name: "Vibe Coding · 创意编程",
  operator_label: "Teacher" as const,
  permissions: ["project_groups.manage", "classroom_discussion.moderate", "classroom.assistant_policy.manage"] as NonNullable<import("@classroom-tool/api-client").OperatorCourseSummary["permissions"]>,
};
export const teachingGroup = {
  teaching_group_id: ids.group,
  display_name: "创意编程 · A 班",
  is_default: true,
};
export const students = [
  "演示同学 A",
  "演示同学 B",
  "演示同学 C",
  "演示同学 D",
  "演示同学 E",
  "演示同学 F",
].map((name, i) => ({
  stable_roster_key: `DEMO-${String(i + 1).padStart(3, "0")}`,
  display_name: name,
}));
export type Scene = "ready" | "empty" | "error" | "loading" | "signed-out";
export type Phase = "draft" | "check_in_open" | "active" | "completed";
export interface DemoState {
  trial?: import("./teacher").Trial;
  phase: Phase;
  version: number;
  slide: number;
  profileName: string;
  checkedIn: boolean;
  checkInOpen: boolean;
  mode: "slides" | "check_in";
  signedOut: boolean;
  notes: Record<string, string>;
}
export const initialState: DemoState = {
  phase: "active",
  version: 1,
  slide: 0,
  profileName: "演示同学 A",
  checkedIn: true,
  checkInOpen: true,
  mode: "slides",
  signedOut: false,
  notes: {},
};
export const time = () => new Date().toISOString();
export const future = () => new Date(Date.now() + 86_400_000).toISOString();
export function classSession(state: DemoState) {
  return {
    class_session_id: ids.classroom,
    course_id: ids.course,
    title: "第 3 周 · 从想法到可交互原型",
    state: state.phase,
    late_entry_open: state.checkInOpen && state.phase !== "completed",
    version: state.version,
    projection_version: state.version,
    synthetic: true,
    created_at: "2026-10-20T02:00:00.000Z",
    check_in_opened_at: time(),
    activated_at: state.phase === "active" ? time() : null,
    late_check_in_closes_at: null,
    completed_at: state.phase === "completed" ? time() : null,
    teaching_group_id: ids.group,
    teaching_group_name: teachingGroup.display_name,
    week: 3,
    preparation_summary: {
      deck_titles: ["从想法到原型"],
      activity_kinds: [],
      activity_count: 0,
      ready: true,
    },
  };
}
export const slideTitles = [
  "从想法到原型",
  "先描述问题，再开始创造",
  "让你的第一个版本可以被体验",
];
export const deckPackage = {
  version: 1,
  title: "从想法到原型",
  slides: slideTitles.map((title, i) => ({
    id: `slide-${i + 1}`,
    title,
    max_step: 0,
    steps: 0,
  })),
  html: `<style>section{padding:7vh 7vw;background:#f3f5ec;color:#173d31;display:flex;flex-direction:column;justify-content:center}small{font:600 16px system-ui;letter-spacing:.12em}h1{font:700 clamp(30px,5vw,72px)/1.2 system-ui;max-width:900px}p{font:400 clamp(18px,2vw,28px)/1.7 system-ui;max-width:760px}.rule{width:70px;height:5px;background:#f29b67;margin:30px 0}@media(max-width:600px){section{padding:4vh 5vw}small{font-size:9px;letter-spacing:.03em}h1{font-size:clamp(20px,6vw,32px);line-height:1.15;margin:3vh 0}p{font-size:12px;line-height:1.4;margin:1vh 0}.rule{height:3px;margin:2vh 0;width:36px}}</style>${slideTitles.map((t, i) => `<section data-slide-id="slide-${i + 1}"><small>VIBE CODING · 创意编程 / 合成演示课件</small><div class="rule"></div><h1>${t}</h1><p>${["用一个真实的问题，开启一次小而完整的创造。", "谁会使用它？他们想完成什么？如何判断它有帮助？", "用页面、反馈和状态，把抽象的想法变成共同讨论的作品。"][i]}</p><small>${i + 1} / 3</small></section>`).join("")}`,
};
export function publicDeck(state: DemoState) {
  return {
    deck_id: ids.deck,
    package: deckPackage,
    slide_id: `slide-${state.slide + 1}`,
    step: 0,
    version_id: ids.version,
    pages: slideTitles.map((summary, i) => ({
      slide_id: `slide-${i + 1}`,
      page_key: `page-${i + 1}`,
      summary,
    })),
    language: "zh-CN",
  };
}
export function publicConsole(state: DemoState) {
  return {
    class_session_id: ids.classroom,
    revision: state.version,
    mode: state.mode,
    deck_id: ids.deck,
    activity_kind: null,
    deck: publicDeck(state),
    activity_id: null,
    activity: null,
    server_time: time(),
    reload_revision: 0,
  };
}
export const attendance = {
  class_session_id: ids.classroom,
  present: 5,
  late: 1,
  total: 6,
};
export const projectionScope = {
  course_reference: course.stable_course_key,
  session_reference: ids.classroom,
  projection: "class-session.v1",
};
export function profile(state: DemoState) {
  return {
    display_name: state.profileName,
    version: state.version,
    login_id: "DEMO-001",
    attendance: [
      {
        class_session_id: ids.classroom,
        course_id: ids.course,
        course_name: course.display_name,
        title: "第 3 周 · 从想法到可交互原型",
        status: "present",
        recorded_at: time(),
      },
    ],
  };
}
