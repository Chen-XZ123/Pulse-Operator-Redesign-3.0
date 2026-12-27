export interface DiscussionRouteTarget {
  readonly audience: "student" | "teacher" | "moderator";
  readonly activity_id: string;
  readonly thread_id?: string;
  readonly content_id?: string;
}
const id =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
export function buildDiscussionHref(target: DiscussionRouteTarget): string {
  const path = {
    student: "/student",
    teacher: "/operator",
    moderator: "/moderator",
  }[target.audience];
  if (
    !path ||
    !id.test(target.activity_id) ||
    (target.thread_id !== undefined && !id.test(target.thread_id)) ||
    (target.content_id !== undefined &&
      (!target.thread_id || !id.test(target.content_id)))
  )
    throw new Error("Invalid discussion route");
  const p = new URLSearchParams(
    target.audience === "moderator" ? {} : { section: "discussions" },
  );
  p.set("activity", target.activity_id);
  if (target.thread_id) p.set("thread", target.thread_id);
  if (target.content_id) p.set("content", target.content_id);
  return path + "?" + p.toString();
}
export function parseDiscussionRoute(url: URL): DiscussionRouteTarget | null {
  const audience =
    url.pathname === "/student"
      ? "student"
      : url.pathname === "/operator"
        ? "teacher"
        : url.pathname === "/moderator"
          ? "moderator"
          : null;
  if (
    !audience ||
    url.username ||
    url.password ||
    !["http:", "https:"].includes(url.protocol)
  )
    return null;
  if (typeof window !== "undefined" && url.origin !== window.location.origin)
    return null;
  const p = url.searchParams;
  if (audience !== "moderator" && p.get("section") !== "discussions")
    return null;
  for (const name of ["activity", "thread", "content", "section"])
    if (p.getAll(name).length > 1) return null;
  const activity = p.get("activity"),
    thread = p.get("thread"),
    content = p.get("content");
  if (
    !activity ||
    !id.test(activity) ||
    (thread !== null && !id.test(thread)) ||
    (content !== null && (!thread || !id.test(content)))
  )
    return null;
  return {
    audience,
    activity_id: activity,
    ...(thread ? { thread_id: thread } : {}),
    ...(content ? { content_id: content } : {}),
  };
}
export function discussionListHref(
  audience: DiscussionRouteTarget["audience"],
) {
  return audience === "moderator"
    ? "/moderator"
    : `/${audience === "teacher" ? "operator" : "student"}?section=discussions`;
}
export function navigateDiscussion(href: string) {
  window.history.pushState(null, "", href);
  window.dispatchEvent(new PopStateEvent("popstate"));
}
