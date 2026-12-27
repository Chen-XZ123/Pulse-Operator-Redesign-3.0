export interface WorkspaceSelection {
  readonly courseId: string;
  readonly sessionId: string;
}
const key = (accountId: string) =>
  `classroom-tool.operator-selection.v1:${accountId}`;
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
export function readWorkspaceSelection(
  accountId: string | undefined,
): WorkspaceSelection | undefined {
  if (!accountId || typeof window === "undefined") return undefined;
  try {
    const raw = window.sessionStorage.getItem(key(accountId));
    if (!raw || raw.length > 256) return undefined;
    const value: unknown = JSON.parse(raw);
    if (value === null || typeof value !== "object" || Array.isArray(value))
      return undefined;
    const selection = value as Partial<WorkspaceSelection>;
    if (
      typeof selection.courseId !== "string" ||
      !uuid.test(selection.courseId) ||
      typeof selection.sessionId !== "string" ||
      !uuid.test(selection.sessionId)
    )
      return undefined;
    return { courseId: selection.courseId, sessionId: selection.sessionId };
  } catch {
    return undefined;
  }
}
export function saveWorkspaceSelection(
  accountId: string | undefined,
  selection: WorkspaceSelection,
): void {
  if (!accountId || typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(key(accountId), JSON.stringify(selection));
  } catch {
    /* Browser storage can be disabled; current selection still works. */
  }
}
export function clearWorkspaceSelection(accountId: string | undefined): void {
  if (!accountId || typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(key(accountId));
  } catch {
    /* No persisted selection is required for current access. */
  }
}
