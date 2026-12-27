import {
  createPlatformQuizClient,
  parsePlatformQuizError,
  PlatformQuizClientError,
  type PlatformQuizClientScope,
  type PlatformQuizPort,
} from "@classroom-tool/api-client/platform-capabilities";
import {
  assertSessionWriteLease,
  sessionWriteFetch,
  type SessionWriteLease,
} from "../../app/_components/auth/write-lease";

async function readJson(
  response: Response,
  signal?: AbortSignal,
): Promise<unknown> {
  if (!response.body) throw new PlatformQuizClientError("response_invalid");
  const reader = response.body.getReader();
  const cancel = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal?.addEventListener("abort", cancel, { once: true });
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    if (signal?.aborted) {
      cancel();
      throw new PlatformQuizClientError("response_invalid");
    }
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > 65536) {
        await reader.cancel();
        throw new PlatformQuizClientError("response_invalid");
      }
      chunks.push(chunk.value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new PlatformQuizClientError("response_invalid");
  } finally {
    signal?.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

/** A trusted host explicitly supplies its transport URL. Production does not
 * call this factory or register a corresponding capability HTTP controller. */
export function createPlatformQuizPort({
  endpoint,
  lease,
  signal,
  ...context
}: PlatformQuizClientScope & {
  endpoint: string;
  lease: SessionWriteLease;
  signal?: AbortSignal;
}): PlatformQuizPort {
  // A caller cannot turn the session-bearing example into an external fetch.
  if (!/^\/[A-Za-z0-9/_-]{1,255}$/.test(endpoint) || endpoint.startsWith("//"))
    throw new PlatformQuizClientError("request_invalid");
  const binding = Object.freeze({ ...context });
  const boundSignal = signal
    ? AbortSignal.any([lease.signal, signal])
    : lease.signal;
  return createPlatformQuizClient(
    async (stage, input, requestSignal) => {
      assertSessionWriteLease(lease);
      const write = [
        "propose",
        "replaceHuman",
        "confirmHuman",
        "dismissHuman",
      ].includes(stage);
      let received = false;
      try {
        const response = await sessionWriteFetch(`${endpoint}/${stage}`, {
          method: "POST",
          credentials: "include",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": lease.csrfToken,
          },
          body: JSON.stringify({ ...binding, input }),
          ...(requestSignal ? { signal: requestSignal } : {}),
        });
        received = true;
        assertSessionWriteLease(lease);
        const body = await readJson(response, requestSignal);
        assertSessionWriteLease(lease);
        if (!response.ok) {
          throw new PlatformQuizClientError(parsePlatformQuizError(body).code);
        }
        return body;
      } catch (error) {
        if (boundSignal.aborted)
          throw new PlatformQuizClientError(
            write ? "outcome_unknown" : "stale_context",
          );
        if (
          error instanceof PlatformQuizClientError &&
          error.code !== "response_invalid"
        )
          throw error;
        throw new PlatformQuizClientError(
          write
            ? "outcome_unknown"
            : received
              ? "response_invalid"
              : "unavailable",
        );
      }
    },
    binding,
    boundSignal,
  );
}
