import type { MaterialReferenceInput } from "@classroom-tool/api-client";
import type { DiscussionRouteTarget } from "../after-class-discussion/routes";
export type { DiscussionRouteTarget } from "../after-class-discussion/routes";
export type DiscussionOrigin = DiscussionRouteTarget;
export type DiscussionHrefBuilder = (target: DiscussionRouteTarget) => string;
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function buildMaterialHistoryHref(
  activityId: string,
  reference: MaterialReferenceInput,
  origin?: DiscussionOrigin,
) {
  const q = new URLSearchParams({
    activity: activityId,
    material: reference.publication_id,
  });
  if (reference.locator.kind === "deck_page")
    q.set("slide", reference.locator.slide_id);
  if (reference.locator.kind === "question")
    q.set("question", reference.locator.question_id);
  if (origin) {
    if (origin.activity_id !== activityId) throw new Error("route_mismatch");
    q.set("from_audience", origin.audience);
    if (origin.thread_id) q.set("from_thread", origin.thread_id);
    if (origin.content_id) q.set("from_content", origin.content_id);
  }
  return `/student/history?${q}`;
}
export function parseMaterialHistoryRoute(url: URL) {
  const q = url.searchParams;
  const keys = [
    "activity",
    "material",
    "slide",
    "question",
    "from_audience",
    "from_thread",
    "from_content",
  ];
  if ([...q.keys()].some((k) => !keys.includes(k) || q.getAll(k).length !== 1))
    throw new Error("route_invalid");
  const activity = q.get("activity"),
    publication = q.get("material"),
    slide = q.get("slide"),
    question = q.get("question");
  if (
    !activity ||
    !publication ||
    !uuid.test(activity) ||
    !uuid.test(publication) ||
    (slide !== null && question !== null)
  )
    throw new Error("route_invalid");
  if (
    (slide !== null && (!slide || slide.length > 64)) ||
    (question !== null && (!question || question.length > 128))
  )
    throw new Error("route_invalid");
  const audience = q.get("from_audience"),
    thread = q.get("from_thread"),
    content = q.get("from_content");
  if (
    ["from_thread", "from_content"].some((k) => q.has(k) && !q.get(k)) ||
    (audience !== null &&
      !["student", "teacher", "moderator"].includes(audience)) ||
    (thread && !uuid.test(thread)) ||
    (content && (!thread || !uuid.test(content))) ||
    ((thread || content) && !audience)
  )
    throw new Error("route_invalid");
  const origin: DiscussionOrigin | undefined = audience
    ? {
        audience: audience as DiscussionOrigin["audience"],
        activity_id: activity,
        ...(thread ? { thread_id: thread } : {}),
        ...(content ? { content_id: content } : {}),
      }
    : undefined;
  return {
    activityId: activity,
    publicationId: publication,
    locator: slide
      ? { kind: "deck_page" as const, slide_id: slide }
      : question
        ? { kind: "question" as const, question_id: question }
        : { kind: "whole" as const },
    origin,
  };
}
