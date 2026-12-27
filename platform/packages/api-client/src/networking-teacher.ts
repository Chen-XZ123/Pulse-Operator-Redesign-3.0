import type { components } from "./generated/schema.js";
import {
  ApiClientError,
  type ApiClientOptions,
} from "@classroom-tool/api-client";
type Schemas = components["schemas"];
export type NetworkingActivity = Schemas["LongTermNetworkingMe"]["activity"];
export type NetworkingStatistics = Schemas["NetworkingTeacherStatistics"];
export type NetworkingTeacherGraph = Schemas["NetworkingTeacherGraph"];
export type NetworkingTeacherLog = Schemas["NetworkingTeacherLog"];
export type NetworkingControl = Extract<
  Schemas["LongTermNetworkingCommand"],
  { op: "control" }
>;
export type NetworkingReceipt = Schemas["LongTermNetworkingReceipt"];
export const networkingTeacherRoot = "/v1/long-term-networking";
export function networkingTeacherPath(
  resource: "me" | "teacher/statistics" | "teacher/graph" | "teacher/log",
  query: Record<string, string> = {},
) {
  const params = new URLSearchParams(query).toString();
  return networkingTeacherRoot + "/" + resource + (params ? "?" + params : "");
}
/** Session ownership and write lease are enforced by the calling view. */
export async function networkingTeacherRequest<T>(
  path: string,
  options: ApiClientOptions = {},
  command?: { payload: NetworkingControl; key: string; csrfToken: string },
): Promise<T> {
  const base = options.baseUrl ?? "/api";
  const url =
    typeof window === "undefined"
      ? base + path
      : new URL(base + path, window.location.origin).href;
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
      "networkingTeacher",
      response.status,
      body && typeof body === "object" && "code" in body
        ? String(body.code)
        : undefined,
    );
  return body as T;
}
/** A result is published only when every page belongs to the same snapshot. */
export async function loadNetworkingTeacherGraph(
  read: (path: string) => Promise<NetworkingTeacherGraph>,
  query = "",
): Promise<NetworkingTeacherGraph> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const nodes = new Map<string, NetworkingTeacherGraph["nodes"][number]>();
    const edges = new Map<string, NetworkingTeacherGraph["edges"][number]>();
    const cursors = new Set<string>();
    let after: string | null = null;
    let version: string | undefined;
    try {
      do {
        const page = await read(
          networkingTeacherPath("teacher/graph", {
            ...(query ? { query } : {}),
            ...(after ? { after, version: version! } : {}),
          }),
        );
        if (version && page.version !== version)
          throw new ApiClientError(
            "networkingTeacher",
            409,
            "networking_stale_version",
          );
        version = page.version;
        for (const node of page.nodes) nodes.set(node.id, node);
        for (const edge of page.edges) edges.set(edge.id, edge);
        after = page.nextAfter;
        if (after && cursors.has(after))
          throw new Error("Repeated graph cursor");
        if (after) cursors.add(after);
      } while (after);
      return {
        nodes: [...nodes.values()],
        edges: [...edges.values()],
        version: version!,
        nextAfter: null,
      };
    } catch (e) {
      if (
        !(
          e instanceof ApiClientError &&
          e.status === 409 &&
          e.code === "networking_stale_version"
        ) ||
        attempt === 2
      )
        throw e;
    }
  }
  throw new Error("Graph snapshot unavailable");
}
