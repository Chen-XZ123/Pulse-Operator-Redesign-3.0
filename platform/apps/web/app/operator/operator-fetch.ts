import { sessionWriteFetch } from "../_components/auth/write-lease";
const commandDeadlineMs = 30_000;
const resourceDeadlineMs = 6 * 60_000;

/** Bound headers AND response-body reads without replacing a caller's abort. */
export function operatorFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const request = input instanceof Request ? input : undefined;
  const url = request?.url ?? String(input);
  // Query parameters (including deck language) do not change the upload route.
  const path = url.split(/[?#]/u)[0] ?? "";
  const method = (init?.method ?? request?.method ?? "GET").toUpperCase();
  const importUpload =
    method === "POST" &&
    /\/v1\/operator\/courses\/[^/]+\/preparation-imports$/u.test(path);
  const resource =
    importUpload ||
    /\/(?:teaching-console\/(?:resource-import|decks\/[^/]+\/assets\/)|decks(?:\/[^/]+\/versions(?:\/[^/]+\/assets\/)?|$))/u.test(
      path,
    );
  const deadline = AbortSignal.timeout(
    resource ? resourceDeadlineMs : commandDeadlineMs,
  );
  const signals = [deadline];
  if (request?.signal) signals.push(request.signal);
  if (init?.signal) signals.push(init.signal);
  return sessionWriteFetch(input, {
    ...init,
    signal: AbortSignal.any(signals),
  });
}
