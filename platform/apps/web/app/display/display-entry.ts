import {
  getDisplaySpeedNetworking,
  type ApiClientOptions,
} from "@classroom-tool/api-client";

export const MAX_STUDENT_ENTRY_URL_LENGTH = 512;

export function normalizeStudentEntry(
  entry: string,
  accessCode: string,
  origin: string,
): string {
  const fallback = accessCode.trim()
    ? studentAccessCodeUrl(accessCode.trim(), origin)
    : "";
  const value = entry.trim();
  if (!value || value.length > MAX_STUDENT_ENTRY_URL_LENGTH) return fallback;

  try {
    const url = new URL(value, origin);
    if (
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      url.origin !== origin ||
      url.pathname !== "/student" ||
      url.href.length > MAX_STUDENT_ENTRY_URL_LENGTH
    ) {
      return fallback;
    }
    return url.href;
  } catch {
    return fallback;
  }
}

export function loadSpeedNetworkingProjection(
  classSessionId: string,
  grant: string,
  options: ApiClientOptions = {},
) {
  const transport = options.fetch ?? globalThis.fetch;
  return getDisplaySpeedNetworking(classSessionId, grant, {
    ...options,
    // The Display capability is deliberately bearer-only. The frozen API
    // rejects cookies, including the UI's harmless locale cookie.
    fetch: (input, init) => transport(input, { ...init, credentials: "omit" }),
  });
}

function studentAccessCodeUrl(accessCode: string, origin: string): string {
  try {
    const url = new URL(
      `/student?access_code=${encodeURIComponent(accessCode)}`,
      origin,
    );
    return url.href.length <= MAX_STUDENT_ENTRY_URL_LENGTH ? url.href : "";
  } catch {
    return "";
  }
}

export type DisplayDeviceSession = {
  readonly class_session_id: string;
  readonly grant: string;
  readonly course_reference: string;
  readonly expires_at: string;
};

/** Cookie authority is confined to this same-origin device endpoint. */
export async function displayDeviceSession(
  method: "GET" | "POST" | "DELETE",
  options: ApiClientOptions = {},
  body?: { readonly class_session_id: string; readonly grant: string },
): Promise<DisplayDeviceSession | undefined> {
  const base = (options.baseUrl ?? "/api").replace(/\/$/u, "");
  const endpoint = new URL(
    `${base}/v1/display/device-session`,
    window.location.origin,
  );
  if (endpoint.origin !== window.location.origin)
    throw new Error("Device session must be same-origin");
  const response = await (options.fetch ?? globalThis.fetch)(endpoint.href, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      "X-Display-Device-Session": "1",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (method === "GET" && [401, 403, 404, 410].includes(response.status))
    return undefined;
  if (!response.ok) throw new Error("Display device session unavailable");
  if (method === "DELETE") return undefined;
  const value = (await response.json()) as DisplayDeviceSession;
  if (
    !value.class_session_id ||
    !value.grant ||
    !value.course_reference ||
    !Number.isFinite(Date.parse(value.expires_at)) ||
    Date.parse(value.expires_at) <= Date.now()
  )
    throw new Error("Invalid display device session");
  return value;
}
