import type { StudentDirectoryContext } from "@classroom-tool/api-client";
import {
  ids,
  course,
  teachingGroup,
  students,
  time,
  type DemoState,
} from "./fixtures";
export const historyId = "70000000-0000-4000-8000-000000000001";
export const surveyId = "80000000-0000-4000-8000-000000000001";
export const question = {
  question_id: "90000000-0000-4000-8000-000000000001",
  type: "free_text",
  prompt: "今天你想把哪个想法变成作品？",
  required: true,
  scale_min: null,
  scale_max: null,
  scale_step: null,
  multiple_min: null,
  multiple_max: null,
  free_text_max: 500,
  options: [],
};
export function survey() {
  return {
    survey_definition_id: surveyId,
    course_id: ids.course,
    title: "课后反思 · 今天的一个收获",
    preset_kind: null,
    default_participation_mode: "identified",
    version: 1,
    created_at: time(),
    updated_at: time(),
    questions: [question],
    teaching_group_id: ids.group,
    archived_at: null,
    used_in_sessions: [],
  };
}
export function historyClass() {
  return {
    history_id: historyId,
    course_id: ids.course,
    source_class_id: ids.classroom,
    title: "第 2 周 · 与 AI 一起拆解问题",
    published: true,
    archived: false,
    revision: 1,
    created_at: "2026-10-17T04:00:00.000Z",
    helper_enabled: false,
  };
}
export function catalog(
  schema: string,
  state: DemoState,
  empty: boolean,
): unknown | undefined {
  switch (schema) {
    case "DiscussionSnapshot":
      return {
        class_session_id: ids.classroom,
        projection_version: state.version,
        state: "open",
        messages: [],
      };
    case "OperatorHandRaiseQueue":
      return {
        hand_raise_instance_id: ids.classroom,
        class_session_id: ids.classroom,
        course_id: ids.course,
        projection_version: state.version,
        items: [],
      };
    case "StudentDirectoryContext":
      return {
        can_manage_students: true,
        can_create_students: true,
        courses: [
          {
            course_id: course.course_id,
            display_name: course.display_name,
            teaching_groups: [teachingGroup],
          },
        ],
      } satisfies StudentDirectoryContext;
    case "ExitPulseDefault":
      return {
        survey_definition_id: surveyId,
        title: survey().title,
        revision: 1,
        available: true,
      };

    case "ManagedMemberList":
      return {
        members: empty
          ? []
          : students.map((s, i) => ({
              roster_member_id: `30000000-0000-4000-8000-00000000000${i + 1}`,
              student_number: s.stable_roster_key,
              real_name: s.display_name,
              major: i % 2 ? "人工智能" : "计算机科学",
              project_group: i < 3 ? "灵感实验室" : "像素工坊",
              education_level: "本科",
              version: 1,
              state: "active",
              activation_status: "active",
              last_login_at: time(),
              password_status: "unavailable",
              school_status: "unregistered",
            })),
      };
    case "ProjectTeamsView":
      return {
        self_roster_member_id: ids.account,
        groups: empty
          ? []
          : [
              {
                group_id: ids.group,
                name: "灵感实验室",
                project_title: "校园灵感收集站",
                description: "把日常遇到的小问题，变成值得尝试的创意。",
                revision: 1,
                state: "formed",
                max_members: 6,
                members: students.slice(0, 3).map((s, i) => ({
                  roster_member_id: `30000000-0000-4000-8000-00000000000${i + 1}`,
                  display_name: s.display_name,
                  active: true,
                })),
              },
            ],
        invitations: [],
        candidates: [],
        notices: [],
        audit: [],
      };
    case "SurveyDefinitionList":
      return { surveys: empty ? [] : [survey()] };
    case "SurveyDefinition":
      return survey();
    case "HistoryClassList":
      return { classes: empty ? [] : [historyClass()] };
    case "HistoryManagement":
      return { ...historyClass(), can_manage_helper: false, items: [] };
    case "HistoryContent":
      return {
        history_id: historyId,
        title: historyClass().title,
        manual: false,
        published: true,
        archived: false,
        revision: 1,
        helper_enabled: false,
        items: [],
      };
    case "StudentLearningHistory":
      return {
        classes: empty
          ? []
          : [
              {
                class_session_id: ids.classroom,
                title: historyClass().title,
                completed_at: "2026-10-17T04:00:00.000Z",
                deck_id: ids.deck,
                bookmarked: false,
                updated: false,
                discussion_activity_id: null,
                managed: false,
              },
            ],
        answers: [],
      };
    case "StudentHandRaiseSnapshot":
      return {
        hand_raise_instance_id: null,
        class_session_id: ids.classroom,
        projection_version: state.version,
        own_item: null,
      };
    case "StudentLearningSaved":
      return {
        revision: state.version,
        bookmark_revision: state.version,
        position_revision: state.version,
      };
    case "StudentLearningState":
      return {
        bookmarked: false,
        revision: state.version,
        slide_id: `slide-${state.slide + 1}`,
        saved_version_id: ids.version,
        updated: false,
      };
    case "DiscussionProjection":
      return { messages: [], paused: false };
  }
}
