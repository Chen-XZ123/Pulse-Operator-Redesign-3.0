import type { SurveyDefinition } from "@classroom-tool/api-client";

export type SurveyLibraryCategory = "unused" | "used" | "archived";

/** An omitted or stale reference list is not evidence that a template is unused. */
export function surveyLibraryCategory(
  template: SurveyDefinition,
  referencesFresh: boolean,
): SurveyLibraryCategory | "unknown" {
  if (template.archived_at !== null) return "archived";
  if (!referencesFresh || !Array.isArray(template.used_in_sessions))
    return "unknown";
  return template.used_in_sessions.length ? "used" : "unused";
}

export function filterSurveyLibrary(
  templates: readonly SurveyDefinition[],
  {
    search,
    group,
    category,
    referencesFresh,
  }: {
    search: string;
    group: string;
    category: SurveyLibraryCategory;
    referencesFresh: boolean;
  },
) {
  const query = search.trim().toLocaleLowerCase();
  const matching = templates.filter(
    (template) =>
      (group === "all" || (template.teaching_group_id ?? "") === group) &&
      template.title.toLocaleLowerCase().includes(query),
  );
  const counts = { unused: 0, used: 0, archived: 0, unknown: 0 };
  const visible: SurveyDefinition[] = [];
  for (const template of matching) {
    const itemCategory = surveyLibraryCategory(template, referencesFresh);
    counts[itemCategory]++;
    if (itemCategory === category) visible.push(template);
  }
  return { visible, counts };
}
