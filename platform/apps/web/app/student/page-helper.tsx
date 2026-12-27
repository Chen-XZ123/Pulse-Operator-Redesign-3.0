"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { StudentPageHelperErrorCode } from "@classroom-tool/api-client";
import { Button } from "../_components/ui";
import { useI18n } from "../_components/i18n";
import type {
  PageHelperContext,
  PageHelperPolicy,
  usePageHelper,
} from "./use-page-helper";
import styles from "./page-helper.module.css";

const messages: Record<StudentPageHelperErrorCode, readonly [string, string]> =
  {
    request_invalid: [
      "问题或当前页信息不完整。请重新打开本页后再提问。",
      "The question or page could not be checked. Reopen this page and try again.",
    ],
    unauthenticated: [
      "登录已变化，回答已清除。请核对登录后再提问。",
      "Your sign-in changed. The answer was cleared. Check your sign-in before asking again.",
    ],
    csrf_invalid: [
      "登录已变化，回答已清除。请核对登录后再提问。",
      "Your sign-in changed. The answer was cleared. Check your sign-in before asking again.",
    ],
    forbidden: [
      "当前账号无权使用这份资料。请返回课堂入口核对。",
      "This material is unavailable to your account. Check access from the classroom entrance.",
    ],
    resource_not_found: [
      "本页已不可读或访问权限已变化。请重新核对课件。",
      "This page is no longer available or access changed. Check the slides again.",
    ],
    consumer_disabled: [
      "本页助手暂未开放。你可以继续阅读课件。",
      "The page helper is not available yet. You can continue reading the slides.",
    ],
    consumer_not_allowed: [
      "本资料尚未获得平台的助手授权，请联系教师确认。你可以继续阅读课件。",
      "This material needs platform authorization for the helper. Contact your teacher to confirm. You can continue reading.",
    ],
    policy_paused: [
      "老师已暂停学生助手。恢复后可以重新提问。",
      "Student assistants are paused. You can ask a new question after they resume.",
    ],
    stale_context: [
      "课件或使用权限已变化，回答已清除。请核对当前页后重新提问。",
      "The page or access changed. The answer was cleared. Check the current page and ask again.",
    ],
    cancelled: [
      "本次讲解已停止。需要时请重新提问。",
      "This explanation was stopped. Ask again when you are ready.",
    ],
    page_too_large: [
      "本页图文超出处理范围，暂时不能完整讲解。请查看课件或向老师提问。",
      "This page exceeds the limit for complete text and image processing. Read the slides or ask your teacher.",
    ],
    page_empty: [
      "本页图文暂时无法完整读取。请查看课件或向老师提问；助手不理解音视频。",
      "The complete page could not be read. View the courseware or ask your teacher. Audio and video are not supported.",
    ],
    rate_limited: [
      "本次暂时无法受理。请稍后再试，不会自动重复发送。",
      "This question cannot be handled right now. Try again later; it will not be sent automatically.",
    ],
    model_timeout: [
      "本次讲解等待超时，没有收到完整回答。请稍后手动重试。",
      "The explanation timed out before a complete answer arrived. Try again later.",
    ],
    model_unavailable: [
      "讲解服务暂时不可用。请稍后再试，或继续阅读课件。",
      "Explanations are temporarily unavailable. Try later or continue reading.",
    ],
    model_response_invalid: [
      "本次没有收到可用的完整回答。请重新提问，或向老师求助。",
      "A usable complete answer was not received. Ask again or check with your teacher.",
    ],
    response_invalid: [
      "本次没有收到可用的完整回答。请重新提问，或向老师求助。",
      "A usable complete answer was not received. Ask again or check with your teacher.",
    ],
    unavailable: [
      "暂时无法完成讲解。请核对连接后手动重试。",
      "The explanation could not be completed. Check your connection and try again.",
    ],
  };

/** Pure view: all request and answer state is owned above the reader's portal. */
export function PageHelper({
  helper,
  context,
  policy,
}: {
  readonly helper: ReturnType<typeof usePageHelper>;
  readonly context: PageHelperContext;
  readonly policy: PageHelperPolicy;
}) {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  const id = useId();
  const launcher = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const conversation = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [mobileViewport, setMobileViewport] = useState<{
    height: number;
    top: number;
  } | null>(null);
  const { view } = helper;
  const waiting = view.status === "pending";
  const allowed = policy.state.kind === "allowed";
  useEffect(() => {
    const query = window.matchMedia("(max-width: 40rem)");
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  // Mobile keyboards can shrink only the visual viewport; dvh stays tied to
  // the layout viewport. Keep the composer inside the visible area in either mode.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!view.open || !mobile || !viewport) {
      setMobileViewport(null);
      return;
    }
    const update = () =>
      setMobileViewport({ height: viewport.height, top: viewport.offsetTop });
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, [view.open, mobile]);
  useEffect(() => {
    if (!view.open || !dialog.current) return;
    const element = dialog.current;
    element.close();
    if (expanded || mobile) element.showModal();
    else element.show();
    input.current?.focus({ preventScroll: true });
    return () => element.close();
  }, [view.open, expanded, mobile]);
  useEffect(() => {
    if (view.open && conversation.current)
      conversation.current.scrollTop = conversation.current.scrollHeight;
  }, [view.open, view.transcript.length, waiting]);
  const close = () => {
    helper.close();
    requestAnimationFrame(() =>
      launcher.current?.focus({ preventScroll: true }),
    );
  };
  const open = () => helper.open();
  const suggest = (question: string) => {
    helper.setDraft(question);
    input.current?.focus({ preventScroll: true });
  };
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void helper.send(zh ? "请讲解这一页。" : "Please explain this page.");
  }
  const policyMessage =
    policy.state.kind === "paused"
      ? zh
        ? "老师已暂停学生助手。恢复后可以重新提问。"
        : "Student assistants are paused. You can ask again after they resume."
      : !allowed
        ? zh
          ? "正在核对助手使用权限。连接恢复并核对通过后可以提问。"
          : "Checking assistant access. You can ask once the connection and access are confirmed."
        : undefined;
  const status =
    policyMessage ??
    (waiting
      ? zh
        ? `正在根据第 ${context.pageNumber} 页生成完整讲解…`
        : `Preparing a complete explanation of page ${context.pageNumber}…`
      : view.error
        ? messages[view.error][zh ? 0 : 1]
        : view.status === "stopped"
          ? messages.cancelled[zh ? 0 : 1]
          : view.status === "answered"
            ? zh
              ? "讲解已完成。"
              : "The explanation is ready."
            : "");
  return (
    <div className={styles.helper}>
      {!view.open ? (
        <Button
          ref={launcher}
          className={styles.launcher}
          aria-expanded={false}
          aria-controls={`${id}-panel`}
          onClick={open}
        >
          <ChatMark /> <span>{zh ? "学习助手" : "Learning assistant"}</span>
        </Button>
      ) : null}
      {view.open ? (
        <dialog
          ref={dialog}
          id={`${id}-panel`}
          className={styles.panel}
          data-expanded={expanded || mobile}
          style={
            mobile && mobileViewport
              ? {
                  height: mobileViewport.height,
                  top: mobileViewport.top,
                  bottom: "auto",
                }
              : undefined
          }
          aria-labelledby={`${id}-heading`}
          onCancel={(event) => {
            event.preventDefault();
            close();
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              close();
            }
          }}
        >
          <header className={styles.header}>
            <span className={styles.mark}>
              <ChatMark />
            </span>
            <div className={styles.heading}>
              <h2 id={`${id}-heading`}>
                {zh ? "学习助手" : "Learning assistant"}
              </h2>
              <span>{zh ? "课件理解 · 学习答疑" : "Understand · Explore"}</span>
            </div>
            {!mobile ? (
              <Button
                variant="quiet"
                className={styles.iconButton}
                aria-label={
                  expanded
                    ? zh
                      ? "恢复助手窗口大小"
                      : "Restore assistant size"
                    : zh
                      ? "放大学习助手"
                      : "Expand assistant"
                }
                aria-pressed={expanded}
                onClick={() => setExpanded((v) => !v)}
              >
                <span aria-hidden="true">{expanded ? "↙" : "⛶"}</span>
              </Button>
            ) : null}
            <Button
              variant="quiet"
              className={styles.iconButton}
              aria-label={zh ? "收起学习助手" : "Close learning assistant"}
              onClick={close}
            >
              <span aria-hidden="true">×</span>
            </Button>
          </header>
          <div className={styles.context}>
            <span aria-hidden="true">●</span>
            <div>
              <strong>{context.title}</strong>
              <small>
                {zh
                  ? `当前第 ${context.pageNumber} 页`
                  : `Current page ${context.pageNumber}`}{" "}
                · {context.language === "zh-CN" ? "中文" : "English"}
                {"historyId" in context
                  ? zh
                    ? " · 历史课堂"
                    : " · Class history"
                  : ""}
              </small>
            </div>
          </div>
          <div
            className={styles.conversation}
            ref={conversation}
            aria-label={zh ? "本次课堂对话" : "Classroom conversation"}
          >
            {!view.transcript.length && !waiting ? (
              <div className={styles.welcome}>
                <span className={styles.welcomeMark}>
                  <ChatMark />
                </span>
                <small>
                  {zh ? "一起把问题弄明白" : "Let’s work through it"}
                </small>
                <h3>
                  {zh
                    ? "这一页，哪里想再了解？"
                    : "What would you like to understand?"}
                </h3>
                <p>
                  {zh
                    ? "可以解释本页，也可以接着追问或换个例子。"
                    : "Explore this page, ask a follow-up, or try another example."}
                </p>
                <div
                  className={styles.suggestions}
                  aria-label={zh ? "建议问题" : "Suggested questions"}
                >
                  {[
                    zh ? "解释这一页" : "Explain this page",
                    zh ? "举个例子" : "Give me an example",
                  ].map((q, n) => (
                    <Button
                      key={q}
                      variant="secondary"
                      disabled={!allowed}
                      onClick={() => suggest(q)}
                    >
                      <span className={styles.number}>0{n + 1}</span>
                      {q}
                      <span aria-hidden="true" className={styles.arrow}>
                        ↗
                      </span>
                    </Button>
                  ))}
                </div>
              </div>
            ) : null}
            {allowed
              ? view.transcript.map((turn, n) => (
                  <article
                    key={turn.response.requestId + ":" + n}
                    className={styles.exchange}
                  >
                    <p className={styles.question}>{turn.question}</p>
                    <div className={styles.answer}>
                      <h4>
                        {zh
                          ? "依据本页的讲解"
                          : "Explanation based on this page"}
                      </h4>
                      <p>{turn.response.answer.grounded}</p>
                      {turn.response.answer.supplement ? (
                        <>
                          <h4>
                            {zh
                              ? "补充解释 / 例子（非课件原文）"
                              : "Extra explanation / example (not slide text)"}
                          </h4>
                          <p>{turn.response.answer.supplement}</p>
                        </>
                      ) : null}
                      <p
                        className={styles.source}
                        data-testid="page-helper-source"
                      >
                        {turn.response.source.title} ·{" "}
                        {zh
                          ? `第 ${turn.response.source.pageNumber} 页`
                          : `Page ${turn.response.source.pageNumber}`}{" "}
                        ·{" "}
                        {turn.response.source.language === "zh-CN"
                          ? "中文"
                          : "English"}
                      </p>
                    </div>
                  </article>
                ))
              : null}
            {waiting ? (
              <p className={styles.question}>
                {view.draft ||
                  (zh ? "请讲解这一页。" : "Please explain this page.")}
              </p>
            ) : null}
            <p
              id={`${id}-status`}
              role="status"
              aria-live="polite"
              className={styles.status}
            >
              {status}
            </p>
          </div>
          <form onSubmit={submit} className={styles.form}>
            <label className={styles.label} htmlFor={`${id}-question`}>
              {zh ? "输入本页问题" : "Ask about this page"}
            </label>
            <div className={styles.composer}>
              <textarea
                ref={input}
                id={`${id}-question`}
                value={view.draft}
                onChange={(event) => helper.setDraft(event.target.value)}
                maxLength={1000}
                rows={2}
                disabled={waiting || !allowed}
                placeholder={
                  zh
                    ? "哪里不太明白？可以接着问…"
                    : "What’s unclear? Ask a follow-up…"
                }
                aria-describedby={`${id}-hint ${id}-status`}
              />
              {waiting ? (
                <Button
                  className={styles.send}
                  variant="secondary"
                  onClick={(event) => {
                    // Stopping swaps this node back to a submit button.
                    // Cancel the click's default action before that render.
                    event.preventDefault();
                    helper.stop();
                  }}
                  aria-label={zh ? "停止讲解" : "Stop explanation"}
                >
                  <span aria-hidden="true">■</span>
                </Button>
              ) : (
                <Button
                  className={styles.send}
                  type="submit"
                  disabled={!allowed}
                  aria-label={
                    view.draft.trim()
                      ? zh
                        ? "发送问题"
                        : "Ask this question"
                      : zh
                        ? "讲解本页"
                        : "Explain this page"
                  }
                >
                  <span aria-hidden="true">↑</span>
                </Button>
              )}
            </div>
            <p id={`${id}-hint`} className={styles.hint}>
              {zh
                ? "依据本页图文及对应摘要。翻页保留记录；刷新后清空。"
                : "Uses this page’s text, images and summary. Turns stay while browsing; refresh clears them."}
            </p>
          </form>
        </dialog>
      ) : null}
    </div>
  );
}
function ChatMark() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 3v-3a2 2 0 0 1-2-2V7a3 3 0 0 1 3-3Z"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M7 11h.01M12 11h.01M17 11h.01"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
