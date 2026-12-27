import {
  assertSessionWriteLease,
  sessionWriteFetch,
  type SessionWriteLease,
} from "../../app/_components/auth/write-lease";
export type LearningChanges = { bookmarked?: boolean; slide_id?: string };
export interface LearningReceipt {
  operation_ref: string;
  status:
    | "awaiting_confirmation"
    | "succeeded"
    | "conflict"
    | "expired"
    | "dismissed"
    | "invalidated";
  fields: ("bookmarked" | "position")[];
  result: {
    revision: number;
    bookmark_revision: number;
    position_revision: number;
  } | null;
  created_at: string;
  settled_at: string | null;
}
export interface LearningProposal {
  receipt: LearningReceipt;
  preview: {
    title: string;
    before: { bookmarked: boolean; slide_id: string | null };
    changes: LearningChanges;
    target_page: number | null;
    expires_at: string;
  };
}
export interface LearningProposalInput {
  classSessionId: string;
  deckId: string;
  versionId: string;
  requestRef: string;
  pageEpoch: string;
  changes: LearningChanges;
}
export interface PlatformLearningPort {
  propose(input: LearningProposalInput): Promise<LearningProposal>;
  confirm(input: {
    operationRef: string;
    pageEpoch: string;
  }): Promise<LearningReceipt>;
  dismiss(input: {
    operationRef: string;
    pageEpoch: string;
  }): Promise<LearningReceipt>;
  read(operationRef: string): Promise<LearningReceipt>;
  list(): Promise<{ items: LearningReceipt[] }>;
}
/** A trusted host supplies a transport. Production has no transport/route yet. */
export function createPlatformLearningPort(
  endpoint: string,
  courseId: string,
  lease: SessionWriteLease,
): PlatformLearningPort {
  async function call<T>(
    action: string,
    input: unknown,
    write = false,
  ): Promise<T> {
    assertSessionWriteLease(lease);
    const response = await sessionWriteFetch(`${endpoint}/${action}`, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": lease.csrfToken,
      },
      body: JSON.stringify({ courseId, input }),
      signal: lease.signal,
    });
    assertSessionWriteLease(lease);
    if (!response.ok)
      throw new Error(write ? "operation_unresolved" : "recovery_unavailable");
    const body = await response.text();
    if (body.length > 65536) throw new Error("response_invalid");
    return JSON.parse(body) as T;
  }
  return {
    propose: (i) => call("propose", i, true),
    confirm: (i) => call("confirm", i, true),
    dismiss: (i) => call("dismiss", i, true),
    read: (operationRef) => call("read", { operationRef }),
    list: () => call("list", {}),
  };
}
