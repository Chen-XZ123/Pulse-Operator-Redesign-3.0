import { sessionWriteFetch } from "../_components/auth/write-lease";
import {
  ApiClientError,
  getSession,
  getStudentLearning,
  saveStudentLearning,
  getStudentLearningHistory,
  getStudentLearningAsset,
  type ApiClientOptions,
  type StudentLearningSnapshot,
  type StudentLearningHistory,
  type StudentLearningWrite,
} from "@classroom-tool/api-client";
import {
  assertSessionWriteLease,
  type SessionWriteLease,
} from "../_components/auth/write-lease";
import { readSessionCsrfToken } from "../_components/auth/session-client";

// CONTRACT-A a699607 + 5cbb155. All wire calls use A's generated-client boundary.
export type LearningSnapshot = StudentLearningSnapshot;
export type LearningHistory = StudentLearningHistory;
export type LearningWrite = StudentLearningWrite;
export type LearningSaved = Awaited<ReturnType<typeof saveStudentLearning>>;
export interface LearningScope {
  accountId: string;
  courseId: string;
  classSessionId: string;
}
export interface LearningClient {
  read(scope: LearningScope, signal: AbortSignal): Promise<LearningSnapshot>;
  save(
    writeLease: SessionWriteLease | undefined,
    scope: LearningScope,
    body: LearningWrite,
    key: string,
    signal: AbortSignal,
  ): Promise<LearningSaved>;
  history(
    accountId: string,
    courseId: string,
    signal: AbortSignal,
  ): Promise<LearningHistory>;
  asset(
    scope: LearningScope,
    deckId: string,
    versionId: string,
    assetId: string,
    signal: AbortSignal,
    onProgress?: () => void,
  ): Promise<Blob>;
}
const baseUrl =
  process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim() || "/api";
function options(signal: AbortSignal): ApiClientOptions {
  return {
    baseUrl,
    signal,
    fetch: (input, init) =>
      sessionWriteFetch(input, {
        ...init,
        credentials: "include",
        cache: "no-store",
        signal,
      }),
  };
}
async function assertAccount(accountId: string, signal: AbortSignal) {
  const session = await getSession(options(signal));
  signal.throwIfAborted();
  if (session.account_id !== accountId)
    throw new ApiClientError("studentLearning", 401, "unauthenticated");
}
async function guarded<T>(
  accountId: string,
  signal: AbortSignal,
  action: () => Promise<T>,
): Promise<T> {
  await assertAccount(accountId, signal);
  const value = await action();
  await assertAccount(accountId, signal);
  return value;
}
export const learningClient: LearningClient = {
  read(scope, signal) {
    return guarded(scope.accountId, signal, () =>
      getStudentLearning(scope.courseId, scope.classSessionId, options(signal)),
    );
  },
  save(writeLease, scope, body, key, signal) {
    assertSessionWriteLease(writeLease, scope.accountId);
    // Capture before probing: a replaced cookie cannot lend a new account's CSRF
    // token to a write prepared under the old account's UI.
    const csrf = readSessionCsrfToken(writeLease);
    return guarded(scope.accountId, signal, () => {
      if (csrf !== readSessionCsrfToken(writeLease))
        throw new ApiClientError("studentLearning", 401, "unauthenticated");
      return saveStudentLearning(
        scope.courseId,
        scope.classSessionId,
        body,
        csrf,
        key,
        options(signal),
      );
    });
  },
  history(accountId, courseId, signal) {
    return guarded(accountId, signal, () =>
      getStudentLearningHistory(courseId, options(signal)),
    );
  },
  asset(scope, deckId, versionId, assetId, signal, onProgress) {
    return guarded(scope.accountId, signal, () =>
      getStudentLearningAsset(
        scope.courseId,
        scope.classSessionId,
        deckId,
        versionId,
        assetId,
        { ...options(signal), ...(onProgress ? { onProgress } : {}) },
      ),
    );
  },
};
