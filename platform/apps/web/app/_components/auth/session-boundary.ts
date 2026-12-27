const sessionBoundaryEvent = "classroom-tool:session-boundary";

/** Signals a successful same-window account boundary without carrying identity. */
export function notifySessionBoundary(): void {
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event(sessionBoundaryEvent));
}

export function subscribeSessionBoundary(listener: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener(sessionBoundaryEvent, listener);
  return () => window.removeEventListener(sessionBoundaryEvent, listener);
}

const sessionRecheckEvent = "classroom-tool:session-recheck";
/** A denial requests a fresh server check; it never grants or revokes another request's session. */
export function requestSessionRecheck(): void {
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event(sessionRecheckEvent));
}
export function subscribeSessionRecheck(listener: () => void): () => void {
  window.addEventListener(sessionRecheckEvent, listener);
  return () => window.removeEventListener(sessionRecheckEvent, listener);
}
