import {
  ApiClientError,
  getSession,
  type ApiClientOptions,
} from "@classroom-tool/api-client";
import { sessionWriteFetch } from "../../app/_components/auth/write-lease";

const baseUrl = process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim();
export const assistantPolicyClientOptions: ApiClientOptions = {
  ...(baseUrl ? { baseUrl } : {}),
  fetch: sessionWriteFetch,
};

/** A cookie change cannot lend another account's policy to a mounted page. */
export async function readOwnedAssistantPolicy<T>(
  accountId: string,
  signal: AbortSignal,
  read: (options: ApiClientOptions) => Promise<T>,
): Promise<T> {
  const options = { ...assistantPolicyClientOptions, signal };
  const verify = async () => {
    const session = await getSession(options);
    signal.throwIfAborted();
    if (session.account_id !== accountId)
      throw new ApiClientError(
        "assistantPolicyAccount",
        401,
        "unauthenticated",
      );
  };
  await verify();
  const value = await read(options);
  await verify();
  return value;
}
