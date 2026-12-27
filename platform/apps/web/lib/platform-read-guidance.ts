import {
  parsePlatformGuidanceIntent,
  type PlatformGuidanceIntent,
  type PlatformReadGuidanceItem,
} from "@classroom-tool/api-client/platform-read-guidance";
import {
  buildDiscussionHref,
  discussionListHref,
} from "../app/_components/after-class-discussion/routes";
import { buildMaterialHistoryHref } from "../app/_components/discussion-materials/routes";

/** Local binding, captured with an authenticated response; never part of model context. */
export interface PlatformGuidanceBinding {
  readonly accountId: string;
  readonly courseId: string;
  readonly classSessionId: string | null;
  readonly audience: "student" | "teacher";
  /** Increment on identity, course, classroom or role change, including away-and-back. */
  readonly generation: number;
}

/** Only booleans are needed. Draft text, pending request bodies and modal contents stay local. */
export interface PlatformGuidanceLocalGuards {
  readonly dirty: boolean;
  readonly modal: boolean;
  readonly busy: boolean;
  readonly pending: boolean;
}

export interface PlatformGuidanceCurrentContext {
  readonly binding: PlatformGuidanceBinding;
  /** Loading, denied, failed or invalidated authenticated context cannot resolve navigation. */
  readonly status: "ready" | "unavailable";
  readonly guards: PlatformGuidanceLocalGuards;
}

export type PlatformGuidanceTarget =
  | { readonly kind: "route"; readonly href: string }
  | { readonly kind: "student_lobby" }
  | {
      readonly kind: "teacher_workspace";
      readonly section: Extract<
        PlatformGuidanceIntent,
        { kind: "teacher_workspace" }
      >["section"];
    }
  | {
      readonly kind: "student_classroom";
      readonly page: "reader" | "activity";
    };

export type PlatformGuidanceResolution =
  | { readonly status: "ready"; readonly target: PlatformGuidanceTarget }
  | {
      readonly status: "blocked";
      readonly reason:
        | "context_unavailable"
        | "context_changed"
        | "server_unavailable"
        | "invalid_intent"
        | "audience_mismatch"
        | "classroom_required"
        | "pending"
        | "busy"
        | "modal"
        | "dirty";
    };

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

function sameBinding(
  expected: PlatformGuidanceBinding,
  current: PlatformGuidanceBinding,
) {
  return (
    uuid.test(expected.accountId) &&
    uuid.test(expected.courseId) &&
    (expected.classSessionId === null || uuid.test(expected.classSessionId)) &&
    ["student", "teacher"].includes(expected.audience) &&
    Number.isSafeInteger(expected.generation) &&
    expected.generation >= 0 &&
    expected.accountId === current.accountId &&
    expected.courseId === current.courseId &&
    expected.classSessionId === current.classSessionId &&
    expected.audience === current.audience &&
    expected.generation === current.generation
  );
}

/**
 * Resolves a server-issued item against the CURRENT local boundary and navigation guards.
 * This does not grant access or execute navigation. Destination reads always reauthorize.
 * Consumers must call again immediately before a user-requested navigation; do not cache
 * a ready result across drafts, modals, requests, account/course changes or logout.
 */
export function resolvePlatformReadGuidance(
  item: PlatformReadGuidanceItem,
  binding: PlatformGuidanceBinding,
  current: PlatformGuidanceCurrentContext,
): PlatformGuidanceResolution {
  const blocked = (
    reason: Extract<
      PlatformGuidanceResolution,
      { status: "blocked" }
    >["reason"],
  ): PlatformGuidanceResolution => ({ status: "blocked", reason });
  if (current.status !== "ready") return blocked("context_unavailable");
  if (!sameBinding(binding, current.binding)) return blocked("context_changed");
  if (item.availability !== "ready") return blocked("server_unavailable");
  const intent = parsePlatformGuidanceIntent(item.intent);
  if (!intent) return blocked("invalid_intent");
  // Fail closed if a caller has not supplied every current local guard.
  for (const guard of ["pending", "busy", "modal", "dirty"] as const)
    if (current.guards[guard] !== false) return blocked(guard);
  if (
    (intent.kind === "student_workspace" && binding.audience !== "student") ||
    (intent.kind === "teacher_workspace" && binding.audience !== "teacher") ||
    (intent.kind === "discussion" && intent.audience !== binding.audience)
  )
    return blocked("audience_mismatch");

  let target: PlatformGuidanceTarget;
  switch (intent.kind) {
    case "teacher_workspace":
      // These sections are local OperatorWorkspace.setActiveSection choices, not URLs.
      target = { kind: "teacher_workspace", section: intent.section };
      break;
    case "student_workspace": {
      if (intent.section === "lobby") {
        // StudentWorkspace.chooseAnotherClassroom resets the local classroom
        // selection. Changing only /student's URL would leave history/reader open.
        target = { kind: "student_lobby" };
        break;
      }
      if (
        intent.section === "classroom_reader" ||
        intent.section === "classroom_activity"
      ) {
        if (!binding.classSessionId) return blocked("classroom_required");
        // StudentWorkspace.showPage only selects the view. LearningReader.navigate
        // persists reading progress and is intentionally not a navigation target here.
        target = {
          kind: "student_classroom",
          page: intent.section === "classroom_reader" ? "reader" : "activity",
        };
        break;
      }
      if (intent.section === "discussions") {
        target = { kind: "route", href: discussionListHref("student") };
        break;
      }
      const query = new URLSearchParams();
      query.set("section", intent.section);
      if (intent.section === "history")
        query.set("history_course", binding.courseId);
      // These query sections are consumed by StudentWorkspace's location effect.
      target = {
        kind: "route",
        href: `/student?${query}`,
      };
      break;
    }
    case "discussion":
      target = { kind: "route", href: buildDiscussionHref(intent) };
      break;
    case "published_material":
      target = {
        kind: "route",
        href: buildMaterialHistoryHref(intent.activity_id, {
          publication_id: intent.publication_id,
          locator: intent.locator,
        }),
      };
      break;
  }
  return { status: "ready", target };
}
