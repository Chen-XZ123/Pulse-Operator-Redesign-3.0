"use client";

import {
  answerStudentPageHelper,
  getSession,
  parseStudentPageHelperResponse,
  StudentPageHelperError,
  studentPageHelperTimeoutMs,
  type StudentPageHelperErrorCode,
  type LearningHelperInput,
  type LearningHelperTurn,
  type LearningHelperResponse,
} from "@classroom-tool/api-client";
import {
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from "react";
import type { useStudentAssistantPolicy } from "../../lib/assistant-policy/use-student-policy";
import type { AssistantPolicyRequest } from "../../lib/assistant-policy/state";
import {
  assertSessionWriteLease,
  sessionWriteFetch,
  type SessionWriteLease,
} from "../_components/auth/write-lease";
import { readSessionCsrfToken } from "../_components/auth/session-client";
import { requestSessionRecheck } from "../_components/auth/session-boundary";

export type PageHelperPolicy = ReturnType<typeof useStudentAssistantPolicy>;
type HelperSelection<T> = T extends unknown
  ? Omit<T, "pageGeneration" | "question" | "turns">
  : never;
export type PageHelperContext = HelperSelection<LearningHelperInput> & {
  readonly accountId: string;
  readonly title: string;
  readonly pageNumber: number;
  readonly authorityRevision?: string;
};
export type PageHelperClient = (
  input: LearningHelperInput,
  context: PageHelperContext,
  lease: SessionWriteLease | undefined,
  signal: AbortSignal,
) => Promise<LearningHelperResponse>;

const baseUrl =
  process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim() || "/api";

/** Cookie changes never lend a replacement session to a mounted reader. */
const pageHelperClient: PageHelperClient = async (
  input,
  context,
  lease,
  signal,
) => {
  assertSessionWriteLease(lease, context.accountId);
  const csrf = readSessionCsrfToken(lease);
  const options = {
    baseUrl,
    signal: AbortSignal.any([
      signal,
      lease!.signal,
      AbortSignal.timeout(studentPageHelperTimeoutMs),
    ]),
    fetch: sessionWriteFetch,
  };
  const verify = async () => {
    const session = await getSession(options);
    options.signal.throwIfAborted();
    if (session.account_id !== context.accountId)
      throw new StudentPageHelperError("unauthenticated");
    assertSessionWriteLease(lease, context.accountId);
  };
  await verify();
  const response = await answerStudentPageHelper(input, csrf, options);
  await verify();
  return response;
};

export interface PageHelperView {
  readonly open: boolean;
  readonly draft: string;
  readonly status: "idle" | "pending" | "answered" | "stopped" | "failed";
  readonly answer: LearningHelperResponse | null;
  readonly error: StudentPageHelperErrorCode | null;
  readonly transcript: readonly {
    readonly question: string;
    readonly response: LearningHelperResponse;
  }[];
}
export interface PageHelperEnvironment {
  readonly context: PageHelperContext | undefined;
  readonly visible: boolean;
  readonly policy: PageHelperPolicy | undefined;
  readonly lease: SessionWriteLease | undefined;
  readonly client: PageHelperClient;
}
const empty = (open = false): PageHelperView => ({
  open,
  draft: "",
  status: "idle",
  answer: null,
  error: null,
  transcript: [],
});
const inputKeys = [
  "courseId",
  "deckId",
  "versionId",
  "slideId",
  "language",
  "pageKey",
] as const;

function binding(environment: PageHelperEnvironment) {
  const { context, visible, policy, lease } = environment;
  return JSON.stringify([
    visible,
    context?.accountId,
    context &&
      ("historyId" in context ? context.historyId : context.classSessionId),
    context?.authorityRevision,
    ...inputKeys.map((key) => context?.[key]),
    lease?.id,
    policy?.state.kind,
    policy?.state.generation,
    policy?.state.kind === "allowed" || policy?.state.kind === "paused"
      ? policy.state.snapshot.policy_version
      : null,
  ]);
}

function conversationBinding(environment: PageHelperEnvironment) {
  const { context, lease, policy, visible } = environment;
  return JSON.stringify([
    visible,
    context?.accountId,
    context?.courseId,
    context &&
      ("historyId" in context
        ? ["history", context.historyId]
        : ["class", context.classSessionId]),
    context?.deckId,
    context?.versionId,
    context?.authorityRevision,
    lease?.id,
    policy?.state.kind,
    policy?.state.generation,
    policy?.state.kind === "allowed"
      ? policy.state.snapshot.policy_version
      : null,
  ]);
}
function selection(context: PageHelperContext) {
  return {
    courseId: context.courseId,
    ...("historyId" in context
      ? { historyId: context.historyId }
      : { classSessionId: context.classSessionId }),
    deckId: context.deckId,
    versionId: context.versionId,
    slideId: context.slideId,
    language: context.language,
    pageKey: context.pageKey,
  };
}
function byteExcerpt(value: string, max: number) {
  let text = value;
  const encoder = new TextEncoder();
  while (encoder.encode(text).byteLength > max)
    text = text.slice(
      0,
      Math.max(
        0,
        text.length - Math.ceil((encoder.encode(text).byteLength - max) / 4),
      ),
    );
  // Avoid splitting a surrogate pair at the excerpt boundary.
  return text.replace(/[\uD800-\uDBFF]$/u, "");
}
function samePageTurns(
  view: PageHelperView,
  context: PageHelperContext,
): LearningHelperTurn[] {
  const bound = selection(context);
  const matches = view.transcript
    .filter((t) =>
      Object.entries(bound).every(
        ([k, v]) =>
          (t.response.source as unknown as Record<string, unknown>)[k] === v,
      ),
    )
    .slice(-2);
  const turns: LearningHelperTurn[] = [];
  for (const t of [...matches].reverse()) {
    const turn = {
      context: bound,
      question: byteExcerpt(t.question, 400),
      answer: byteExcerpt(
        [t.response.answer.grounded, t.response.answer.supplement]
          .filter(Boolean)
          .join("\n"),
        1700,
      ),
    };
    if (
      new TextEncoder().encode(JSON.stringify([turn, ...turns])).byteLength <=
      3000
    )
      turns.unshift(turn);
  }
  return turns;
}

/** One owner lives above the reader's ordinary/focus portal boundary.
 * No source text, question or answer is written to browser storage. */
export class PageHelperStateOwner {
  private view = empty();
  private environment: PageHelperEnvironment | undefined;
  private binding = "";
  private generation = 0;
  private readonly instance = crypto.randomUUID();
  private readonly listeners = new Set<() => void>();
  private run:
    | {
        readonly ticket: AssistantPolicyRequest;
        readonly controller: AbortController;
        readonly policy: PageHelperPolicy;
        readonly generation: number;
      }
    | undefined;

  current = () => this.view;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  matches(environment: PageHelperEnvironment) {
    return this.binding === binding(environment);
  }
  configure(environment: PageHelperEnvironment) {
    const next = binding(environment);
    const previous = this.environment;
    this.environment = environment;
    if (next === this.binding) return;
    this.binding = next;
    this.invalidate();
    const changedPageContent =
      previous?.context &&
      environment.context &&
      previous.context.slideId === environment.context.slideId &&
      previous.context.language === environment.context.language &&
      previous.context.pageKey !== environment.context.pageKey;
    const retain =
      !changedPageContent &&
      previous &&
      conversationBinding(previous) === conversationBinding(environment) &&
      environment.policy?.state.kind === "allowed";
    const sameClass =
      previous?.context &&
      environment.context &&
      previous.context.accountId === environment.context.accountId &&
      previous.context.courseId === environment.context.courseId &&
      ("historyId" in previous.context
        ? previous.context.historyId
        : previous.context.classSessionId) ===
        ("historyId" in environment.context
          ? environment.context.historyId
          : environment.context.classSessionId);
    this.set({
      ...empty(Boolean(this.view.open && sameClass && environment.visible)),
      transcript: retain ? this.view.transcript : [],
    });
  }
  private set(view: PageHelperView) {
    this.view = view;
    this.listeners.forEach((listener) => listener());
  }
  private invalidate() {
    this.generation++;
    const run = this.run;
    this.run = undefined;
    run?.controller.abort();
    if (run) run.policy.finishRequest(run.ticket);
  }
  release() {
    this.invalidate();
    this.binding = "";
    this.environment = undefined;
    this.set(empty());
  }
  open = () => this.set({ ...this.view, open: true });
  close = () => {
    this.invalidate();
    this.set({
      ...this.view,
      open: false,
      draft: "",
      status: "idle",
      answer: null,
      error: null,
    });
  };
  stop = () => {
    this.invalidate();
    this.set({
      ...empty(true),
      transcript: this.view.transcript,
      status: "stopped",
    });
  };
  setDraft = (draft: string) => {
    if (this.run) return;
    this.set({ ...this.view, draft: draft.slice(0, 1000), error: null });
  };
  send = async (defaultQuestion: string): Promise<void> => {
    const environment = this.environment;
    if (
      this.run ||
      !this.view.open ||
      !environment?.visible ||
      !environment.context ||
      environment.policy?.state.kind !== "allowed"
    )
      return;
    const { context, policy, lease, client } = environment;
    const ticket = policy.beginRequest();
    if (!ticket) return;
    const controller = new AbortController();
    const run = { ticket, controller, policy, generation: this.generation };
    // Reserve synchronously before the first await to suppress double clicks.
    this.run = run;
    const question = this.view.draft.trim() || defaultQuestion;
    const input: LearningHelperInput = {
      ...selection(context),
      pageGeneration: `${this.instance}:${this.generation}`,
      question,
      turns: samePageTurns(this.view, context),
    };
    this.set({ ...this.view, status: "pending", answer: null, error: null });
    const signal = AbortSignal.any([controller.signal, ticket.signal]);
    const current = () =>
      this.run === run &&
      run.generation === this.generation &&
      !signal.aborted &&
      policy.isCurrent(ticket);
    try {
      const answer = parseStudentPageHelperResponse(
        await client(input, context, lease, signal),
        input,
      );
      if (!current()) return;
      if (answer.policyVersion !== ticket.policyVersion)
        throw new StudentPageHelperError("stale_context");
      // Completed answers remain bound to configure's policy generation/version;
      // the request ticket itself is intentionally finished below.
      this.set({
        ...this.view,
        draft: "",
        status: "answered",
        answer,
        error: null,
        transcript: [...this.view.transcript, { question, response: answer }],
      });
    } catch (error) {
      if (!current()) return;
      const code =
        error instanceof StudentPageHelperError ? error.code : "unavailable";
      if (code === "unauthenticated" || code === "csrf_invalid")
        requestSessionRecheck();
      const denied = [
        "unauthenticated",
        "csrf_invalid",
        "forbidden",
        "resource_not_found",
        "consumer_disabled",
        "consumer_not_allowed",
        "policy_paused",
        "stale_context",
      ].includes(code);
      this.set({
        ...this.view,
        status: "failed",
        answer: null,
        error: code,
        transcript: denied ? [] : this.view.transcript,
      });
    } finally {
      if (this.run === run) {
        this.run = undefined;
        // A revoked ticket can finish before React applies the new policy.
        // Discard its result, but never leave a finished request generating.
        if (this.view.status === "pending")
          this.set({
            ...this.view,
            status: "failed",
            answer: null,
            error: "stale_context",
            transcript: [],
          });
      }
      policy.finishRequest(ticket);
    }
  };
}

export interface UsePageHelperOptions {
  readonly context: PageHelperContext | undefined;
  readonly visible: boolean;
  readonly policy: PageHelperPolicy | undefined;
  readonly lease: SessionWriteLease | undefined;
  readonly client?: PageHelperClient;
}

export function usePageHelper({
  client = pageHelperClient,
  ...options
}: UsePageHelperOptions) {
  const [owner] = useState(() => new PageHelperStateOwner());
  const view = useSyncExternalStore(
    owner.subscribe,
    owner.current,
    owner.current,
  );
  const environment = { ...options, client };
  useLayoutEffect(() => owner.configure(environment));
  useEffect(() => () => owner.release(), [owner]);
  // A changed render never paints the old page/account's completed answer while
  // waiting for layout-effect cleanup, even when the reader was merely hidden.
  return {
    view: owner.matches(environment) ? view : empty(),
    open: owner.open,
    close: owner.close,
    stop: owner.stop,
    setDraft: owner.setDraft,
    send: owner.send,
  };
}
