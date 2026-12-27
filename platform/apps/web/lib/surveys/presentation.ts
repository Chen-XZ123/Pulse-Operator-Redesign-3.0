/** Use the server publication fact, not nonempty prompts or a ready projection. */
export function surveyResultsPublished(value: {
  readonly state: string;
  readonly historical?: boolean;
  readonly result_visibility: string;
  readonly teacher_control?: { readonly results_revealed: boolean };
  readonly review_decision?: string | null;
  readonly published_at?: string | null;
}): boolean {
  if (value.state === "open" || value.state === "lobby") return false;
  return value.result_visibility === "display"
    ? value.teacher_control?.results_revealed === true
    : value.result_visibility === "reviewed_display" &&
        value.review_decision === "publish_aggregate" &&
        !!value.published_at;
}
