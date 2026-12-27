import {
  ApiClientError,
  getSession,
  type ApiClientOptions,
} from "@classroom-tool/api-client";
import { sessionWriteFetch } from "../../app/_components/auth/write-lease";
const baseUrl = process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim();
export const quizClientOptions: ApiClientOptions = {
  ...(baseUrl ? { baseUrl } : {}),
  fetch: sessionWriteFetch,
};
/** Both probes bind a private projection to the mounted account, including cookie changes outside this view. */
export async function readOwnedQuiz<T>(
  accountId: string,
  signal: AbortSignal,
  read: (options: ApiClientOptions) => Promise<T>,
): Promise<T> {
  const options = { ...quizClientOptions, signal };
  const assert = async () => {
    const session = await getSession(options);
    signal.throwIfAborted();
    if (session.account_id !== accountId)
      throw new ApiClientError("quizAccount", 401, "unauthenticated");
  };
  await assert();
  const value = await read(options);
  await assert();
  return value;
}

/** Replay the same command/key only for a temporary transport/admission failure. */
export async function retryQuizRequest<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      if (
        attempt >= 5 ||
        !(
          error instanceof TypeError ||
          (error instanceof ApiClientError &&
            [502, 503, 504].includes(error.status))
        )
      )
        throw error;
      await new Promise((resolve) =>
        setTimeout(
          resolve,
          Math.min(1600, 200 * 2 ** attempt) + Math.random() * 200,
        ),
      );
    }
  }
}
