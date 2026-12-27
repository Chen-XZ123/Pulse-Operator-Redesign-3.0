import {
  getSession,
  ApiClientError,
  listDiscussionMaterials,
  listDiscussionMaterialCandidates,
  readDiscussionMaterial,
  readDiscussionMaterialAsset,
  setDiscussionMaterialPublication,
  type ApiClientOptions,
  type DiscussionMaterialPublicationCommand,
} from "@classroom-tool/api-client";
import {
  sessionWriteFetch,
  assertSessionWriteLease,
  type SessionWriteLease,
} from "../auth/write-lease";
import { readSessionCsrfToken } from "../auth/session-client";
export const materialApiBase =
  process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim() || "/api";
const options = (signal: AbortSignal): ApiClientOptions => ({
  baseUrl: materialApiBase,
  signal,
  fetch: (input, init) =>
    sessionWriteFetch(input, {
      ...init,
      signal,
      credentials: "include",
      cache: "no-store",
    }),
});
async function guarded<T>(
  account: string,
  signal: AbortSignal,
  f: () => Promise<T>,
) {
  const check = async () => {
    const s = await getSession(options(signal));
    signal.throwIfAborted();
    if (s.account_id !== account)
      throw new ApiClientError("materials", 401, "unauthenticated");
  };
  await check();
  const result = await f();
  await check();
  return result;
}
export const materialsClient = {
  list: (
    account: string,
    activity: string,
    signal: AbortSignal,
    teacher = false,
  ) =>
    guarded(account, signal, () =>
      teacher
        ? listDiscussionMaterialCandidates(activity, options(signal))
        : listDiscussionMaterials(activity, options(signal)),
    ),
  read: (
    account: string,
    activity: string,
    publication: string,
    signal: AbortSignal,
  ) =>
    guarded(account, signal, () =>
      readDiscussionMaterial(activity, publication, options(signal)),
    ),
  publish: (
    lease: SessionWriteLease | undefined,
    activity: string,
    body: DiscussionMaterialPublicationCommand,
    key: string,
    signal: AbortSignal,
  ) => {
    const valid = assertSessionWriteLease(lease);
    const csrf = readSessionCsrfToken(valid);
    return guarded(valid.accountId, signal, () => {
      assertSessionWriteLease(valid);
      return setDiscussionMaterialPublication(
        activity,
        body,
        csrf,
        key,
        options(signal),
      );
    });
  },
  asset: (
    account: string,
    activity: string,
    publication: string,
    asset: string,
    signal: AbortSignal,
  ) =>
    guarded(account, signal, () =>
      readDiscussionMaterialAsset(
        activity,
        publication,
        asset,
        options(signal),
      ),
    ),
};
