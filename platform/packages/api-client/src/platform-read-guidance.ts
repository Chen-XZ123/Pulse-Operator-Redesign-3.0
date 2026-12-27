/** Navigation vocabulary owned by the platform, never URLs or executable model output. */
export type PlatformGuidanceIntent =
  | {
      readonly kind: "student_workspace";
      readonly section:
        | "lobby"
        | "history"
        | "activities"
        | "profile"
        | "discussions"
        | "networking"
        | "classroom_reader"
        | "classroom_activity";
    }
  | {
      readonly kind: "teacher_workspace";
      readonly section:
        | "overview"
        | "check-in"
        | "preparation"
        | "deck-library"
        | "quiz-library"
        | "history-library"
        | "results"
        | "course-roster"
        | "long-term-activities";
    }
  | {
      readonly kind: "discussion";
      readonly audience: "student" | "teacher";
      readonly activity_id: string;
      readonly thread_id?: string;
      readonly content_id?: string;
    }
  | {
      readonly kind: "published_material";
      readonly activity_id: string;
      readonly publication_id: string;
      readonly locator:
        | { readonly kind: "whole" }
        | { readonly kind: "deck_page"; readonly slide_id: string }
        | { readonly kind: "question"; readonly question_id: string };
    };

export interface PlatformReadGuidanceItem {
  readonly intent: PlatformGuidanceIntent;
  readonly availability: "ready" | "unavailable";
  readonly reason: string | null;
  readonly steps: readonly string[];
}

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

function object(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function keys(
  value: Record<string, unknown>,
  required: readonly string[],
  optional: readonly string[] = [],
) {
  return (
    required.every((key) => Object.hasOwn(value, key)) &&
    Reflect.ownKeys(value).every(
      (key) =>
        typeof key === "string" &&
        (required.includes(key) || optional.includes(key)),
    )
  );
}

function id(value: unknown): value is string {
  return typeof value === "string" && uuid.test(value);
}

function locatorId(value: unknown, maximum: number): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= maximum &&
    !/[\u0000-\u001f\u007f]/u.test(value)
  );
}

/** Rejects unknown fields, including href, selectors and scripts. Returns a fresh value. */
export function parsePlatformGuidanceIntent(
  value: unknown,
): PlatformGuidanceIntent | null {
  if (!object(value)) return null;
  switch (value.kind) {
    case "student_workspace":
      if (
        keys(value, ["kind", "section"]) &&
        typeof value.section === "string" &&
        [
          "lobby",
          "history",
          "activities",
          "profile",
          "discussions",
          "networking",
          "classroom_reader",
          "classroom_activity",
        ].includes(value.section)
      )
        return {
          kind: value.kind,
          section: value.section as Extract<
            PlatformGuidanceIntent,
            { kind: "student_workspace" }
          >["section"],
        };
      return null;
    case "teacher_workspace":
      if (
        keys(value, ["kind", "section"]) &&
        typeof value.section === "string" &&
        [
          "overview",
          "check-in",
          "preparation",
          "deck-library",
          "quiz-library",
          "history-library",
          "results",
          "course-roster",
          "long-term-activities",
        ].includes(value.section)
      )
        return {
          kind: value.kind,
          section: value.section as Extract<
            PlatformGuidanceIntent,
            { kind: "teacher_workspace" }
          >["section"],
        };
      return null;
    case "discussion":
      if (
        !keys(
          value,
          ["kind", "audience", "activity_id"],
          ["thread_id", "content_id"],
        ) ||
        typeof value.audience !== "string" ||
        !["student", "teacher"].includes(value.audience) ||
        !id(value.activity_id) ||
        (Object.hasOwn(value, "thread_id") && !id(value.thread_id)) ||
        (Object.hasOwn(value, "content_id") &&
          (!id(value.thread_id) || !id(value.content_id)))
      )
        return null;
      return {
        kind: value.kind,
        audience: value.audience as "student" | "teacher",
        activity_id: value.activity_id,
        ...(typeof value.thread_id === "string"
          ? { thread_id: value.thread_id }
          : {}),
        ...(typeof value.content_id === "string"
          ? { content_id: value.content_id }
          : {}),
      };
    case "published_material": {
      if (
        !keys(value, ["kind", "activity_id", "publication_id", "locator"]) ||
        !id(value.activity_id) ||
        !id(value.publication_id) ||
        !object(value.locator)
      )
        return null;
      const locator = value.locator;
      const base = {
        kind: value.kind,
        activity_id: value.activity_id,
        publication_id: value.publication_id,
      } as const;
      if (locator.kind === "whole" && keys(locator, ["kind"]))
        return { ...base, locator: { kind: "whole" } };
      if (
        locator.kind === "deck_page" &&
        keys(locator, ["kind", "slide_id"]) &&
        locatorId(locator.slide_id, 64)
      )
        return {
          ...base,
          locator: { kind: "deck_page", slide_id: locator.slide_id },
        };
      if (
        locator.kind === "question" &&
        keys(locator, ["kind", "question_id"]) &&
        locatorId(locator.question_id, 128)
      )
        return {
          ...base,
          locator: { kind: "question", question_id: locator.question_id },
        };
      return null;
    }
    default:
      return null;
  }
}
