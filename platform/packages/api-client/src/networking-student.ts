import type { components } from "./generated/schema.js";
import {
  ApiClientError,
  type ApiClientOptions,
} from "@classroom-tool/api-client";
type S = components["schemas"];
export type NetworkingMe = S["LongTermNetworkingMe"];
export type NetworkingSettings = S["NetworkingSettings"];
export type NetworkingGraph = S["NetworkingGraph"];
export type NetworkingRecommendations = S["NetworkingRecommendations"];
export type NetworkingProfileDetail = S["LongTermNetworkingProfileDetail"];
export type NetworkingProfile = S["LongTermNetworkingPublicProfile"];
export type NetworkingConnection = S["LongTermNetworkingConnection"];
export type NetworkingInvitation = S["LongTermNetworkingInvitation"];
export type NetworkingNotice = S["LongTermNetworkingNotice"];
export type NetworkingBlocked = S["LongTermNetworkingBlocked"];
export type NetworkingSearchResult = S["LongTermNetworkingSearchResult"];
export type NetworkingInterest = S["LongTermNetworkingInterest"];
export type NetworkingCommand = Exclude<
  S["LongTermNetworkingCommand"],
  { op: "control" }
>;
export type NetworkingRecommenders = S["NetworkingRecommenders"];
export interface NetworkingPage<T> {
  items: T[];
  nextAfter: string | null;
}
/** Session pairing and write lease belong to the consumer. Never persist private payloads here. */
export async function networkingRequest<T>(
  suffix: string,
  options: ApiClientOptions = {},
  command?: { payload: NetworkingCommand; key: string; csrfToken: string },
): Promise<T> {
  const base = options.baseUrl ?? "/api";
  const path = base + "/v1/long-term-networking" + suffix;
  const url =
    typeof window === "undefined"
      ? path
      : new URL(path, window.location.origin).href;
  const response = await (options.fetch ?? fetch)(url, {
    method: command ? "POST" : "GET",
    credentials: "include",
    cache: "no-store",
    ...(options.signal ? { signal: options.signal } : {}),
    headers: command
      ? {
          "Content-Type": "application/json",
          "X-CSRF-Token": command.csrfToken,
          "Idempotency-Key": command.key,
        }
      : {},
    ...(command ? { body: JSON.stringify(command.payload) } : {}),
  });
  options.onResponse?.(response);
  const body: unknown = await response.json();
  if (!response.ok)
    throw new ApiClientError(
      "networkingStudent",
      response.status,
      body && typeof body === "object" && "code" in body
        ? String(body.code)
        : undefined,
    );
  return body as T;
}
export async function networkingPages<T>(
  suffix: string,
  options: ApiClientOptions,
): Promise<T[]> {
  const items: T[] = [];
  let after: string | null = null;
  const seen = new Set<string>();
  do {
    const page: NetworkingPage<T> = await networkingRequest(
      suffix +
        (after
          ? `${suffix.includes("?") ? "&" : "?"}after=${encodeURIComponent(after)}`
          : ""),
      options,
    );
    items.push(...page.items);
    after = page.nextAfter;
    if (after && seen.has(after)) throw new Error("Repeated networking cursor");
    if (after) seen.add(after);
  } while (after);
  return items;
}
