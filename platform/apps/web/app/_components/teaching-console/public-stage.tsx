"use client";
import { ClassroomAttachmentProjection } from "../classroom-materials";
import {
  useMaterialsSnapshot,
  type MaterialsSource,
  type MaterialsData,
} from "../classroom-materials-client";
import { QuizDisplay } from "../quiz/display";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ApiClientError,
  type TeachingConsolePublicState,
} from "@classroom-tool/api-client";
import { useI18n } from "../i18n";
import {
  TeachingConsoleAssetCache,
  type TeachingConsoleAssetLoader,
} from "../../../lib/teaching-console/assets";
import { Notice, Button } from "../ui";
import { LivePollDisplay } from "../../display/live-poll-display";
import { surveyResultsPublished } from "../../../lib/surveys/presentation";
import { SurveyWallDisplay } from "../../display/survey-wall-display";
import { ProfileGraphDisplay } from "../../display/profile-graph-display";
import {
  matchesTeachingConsoleFrame,
  teachingConsoleDocument,
  teachingConsoleProtocol,
  type TeachingConsoleFrameIdentity,
} from "../../../lib/teaching-console/protocol";
import styles from "./teaching-console.module.css";

type Applied = (
  revision: number,
  error: "load_failed" | "protocol_error" | "autoplay_blocked" | null,
) => void;
export function TeachingConsolePublicStage({
  state,
  onApplied,
  assetLoader,
  role = "teacher",
  localPreview = false,
  onMediaProgress,
  onPreviewKey,
  checkIn,
  attachmentSource,
  attachmentSnapshot,
  attachmentReadOnly = false,
}: {
  readonly attachmentSource?: MaterialsSource;
  readonly attachmentSnapshot?: MaterialsData;
  readonly attachmentReadOnly?: boolean;
  readonly state: TeachingConsolePublicState;
  readonly onApplied?: Applied;
  readonly assetLoader?: TeachingConsoleAssetLoader;
  readonly role?: "teacher" | "display";
  readonly localPreview?: boolean;
  readonly checkIn?: ReactNode;
  readonly onPreviewKey?: (key: string) => void;
  readonly onMediaProgress?: (progress: TeachingConsoleMediaProgress) => void;
}) {
  const materials = useMaterialsSnapshot(
    attachmentSnapshot ? undefined : attachmentSource,
  );
  const attachmentData = attachmentSnapshot ?? materials.data;
  const attachmentActive = !!attachmentSource && !!attachmentData?.presentation;
  const lastSlides = useRef<TeachingConsolePublicState | null>(null);
  const owner = useRef({ classId: state.class_session_id, assetLoader });
  if (
    owner.current.classId !== state.class_session_id ||
    owner.current.assetLoader !== assetLoader
  )
    lastSlides.current = null;
  owner.current = { classId: state.class_session_id, assetLoader };
  if (state.mode === "slides" && state.deck) lastSlides.current = state;
  const slideState = lastSlides.current;
  const active = !attachmentActive && state.mode === "slides" && !!state.deck;
  useEffect(() => {
    if (state.mode !== "slides")
      onApplied?.(
        state.revision,
        state.mode !== "legacy" && state.mode !== "check_in" && !state.activity
          ? "load_failed"
          : null,
      );
  }, [state.mode, state.revision, state.activity, onApplied]);
  return (
    <>
      {slideState?.deck ? (
        <SlideFrame
          key={`${slideState.class_session_id}:${slideState.deck.deck_id}`}
          state={slideState}
          active={active}
          onApplied={onApplied}
          assetLoader={assetLoader}
          role={role}
          localPreview={localPreview}
          onMediaProgress={onMediaProgress}
          onPreviewKey={onPreviewKey}
        />
      ) : null}
      {attachmentActive && attachmentData && attachmentSource ? (
        <ClassroomAttachmentProjection
          source={attachmentSource}
          data={attachmentData}
          readOnly={attachmentReadOnly}
          onRefresh={materials.refresh}
          onAccept={materials.accept}
        />
      ) : !active ? (
        <ActivityStage state={state} checkIn={checkIn} />
      ) : null}
    </>
  );
}
function ActivityStage({
  state,
  checkIn,
}: {
  state: TeachingConsolePublicState;
  checkIn?: ReactNode;
}) {
  const { t } = useI18n();
  if (state.mode === "check_in")
    return checkIn ?? <Notice>{t("operator.session.checkInClosed")}</Notice>;
  if (state.mode === "legacy")
    return <Notice>{t("teachingConsole.legacy")}</Notice>;
  const activity = state.activity;
  if (!activity)
    return <Notice>{t("teachingConsole.activityUnavailable")}</Notice>;
  if (activity.kind === "quiz")
    return <QuizDisplay snapshot={activity.snapshot} />;
  if (activity.kind === "networking")
    return (
      <ProfileGraphDisplay
        checkedInCount={activity.checked_in_count}
        onDeadlineElapsed={() => {}}
        recovering={false}
        snapshot={activity.snapshot}
      />
    );
  const snapshot = activity.snapshot;
  if (activity.kind === "poll")
    return <LivePollDisplay snapshot={activity.snapshot} />;

  return (
    <SurveyWallDisplay
      historical={snapshot.historical}
      resultsVisible={surveyResultsPublished(snapshot)}
      teacherControl={snapshot.teacher_control}
      title={snapshot.title}
      phaseLabel={t("teachingConsole.results")}
      responseCount={snapshot.response_count}
      questions={snapshot.questions}
      wall={snapshot.wall}
      open={snapshot.state === "open"}
      closesAt={snapshot.closes_at}
      serverTime={snapshot.wall?.server_time ?? new Date().toISOString()}
      activityKind="exit_pulse"
    />
  );
}

export interface TeachingConsoleMediaProgress {
  media_id: string;
  position_seconds: number;
  duration_seconds: number;
  playing: boolean;
}
function SlideFrame({
  state,
  active,
  onApplied,
  assetLoader,
  role,
  localPreview,
  onMediaProgress,
  onPreviewKey,
}: {
  readonly state: TeachingConsolePublicState;
  readonly active: boolean;
  readonly onApplied: Applied | undefined;
  readonly assetLoader: TeachingConsoleAssetLoader | undefined;
  readonly role: "teacher" | "display";
  readonly localPreview: boolean;
  readonly onPreviewKey: ((key: string) => void) | undefined;
  readonly onMediaProgress:
    | ((progress: TeachingConsoleMediaProgress) => void)
    | undefined;
}) {
  const { t, locale } = useI18n();
  const iframe = useRef<HTMLIFrameElement>(null);
  const [retryGeneration, setRetryGeneration] = useState(0);
  const current = useRef({
    state,
    active,
    onApplied,
    role,
    localPreview,
    onMediaProgress,
    onPreviewKey,
    receivedAt: performance.now(),
  });
  current.current = {
    state,
    active,
    onApplied,
    role,
    localPreview,
    onMediaProgress,
    onPreviewKey,
    receivedAt:
      current.current.state === state
        ? current.current.receivedAt
        : performance.now(),
  };
  const [frame, setFrame] = useState<{
    identity: TeachingConsoleFrameIdentity;
    document: string;
    cache?: TeachingConsoleAssetCache;
  } | null>(null);
  const [listeningFrame, setListeningFrame] = useState<string | null>(null);
  const [error, setError] = useState<
    "load_failed" | "protocol_error" | "autoplay_blocked" | null
  >(null);
  const [loading, setLoading] = useState(true);
  const ready = useRef(false),
    send = useRef<() => void>(() => {}),
    suspend = useRef<() => void>(() => {});
  const deck = state.deck!;
  useEffect(() => {
    const identity = {
      instance: crypto.randomUUID(),
      class_session_id: state.class_session_id,
      deck_id: deck.deck_id,
    };
    const cache =
      deck.package.version === 2 && assetLoader
        ? new TeachingConsoleAssetCache(deck.deck_id, deck.package, assetLoader)
        : undefined;
    setFrame({
      identity,
      document: teachingConsoleDocument(
        deck.package.html,
        identity,
        crypto.randomUUID(),
      ),
      ...(cache ? { cache } : {}),
    });
    ready.current = false;
    setError(null);
    setLoading(true);
    return () => cache?.dispose();
  }, [
    deck.deck_id,
    deck.package.html,
    state.class_session_id,
    assetLoader,
    state.reload_revision,
    retryGeneration,
  ]);
  useEffect(() => {
    if (!frame) return;
    let timeout: ReturnType<typeof setTimeout> | undefined,
      retryTimeout: ReturnType<typeof setTimeout> | undefined,
      request = 0,
      loadedSlide = "",
      retryTarget = "",
      retries = 0;
    const fail = (
      revision: number,
      reason: "load_failed" | "protocol_error" | "autoplay_blocked",
    ) => {
      setError(reason);
      setLoading(false);
      current.current.onApplied?.(revision, reason);
    };
    const apply = async () => {
      const snapshot = current.current.state,
        position = snapshot.deck;
      if (!ready.current || !position || !current.current.active) return;
      const ticket = ++request;
      clearTimeout(timeout);
      clearTimeout(retryTimeout);
      const target = `${snapshot.revision}:${position.slide_id}:${position.step}`;
      if (target !== retryTarget) {
        retryTarget = target;
        retries = 0;
      }
      if (loadedSlide !== position.slide_id) {
        setLoading(true);
        iframe.current?.contentWindow?.postMessage(
          {
            protocol: teachingConsoleProtocol,
            ...frame.identity,
            type: "suspend",
          },
          "*",
        );
      }
      // The cache bounds idle network reads; active downloads may take longer.
      let assets: Record<string, Blob> = {};
      try {
        if (position.package.version === 2) {
          if (!frame.cache) throw new Error("asset_loader_missing");
          assets = await frame.cache.forSlide(position.slide_id);
        }
      } catch (error) {
        if (ticket !== request) return;
        clearTimeout(timeout);
        // A healthy same-revision poll does not reapply the slide. Retry only
        // transient reads here, before a single network failure becomes sticky.
        const transient =
          error instanceof TypeError ||
          (error instanceof DOMException && error.name === "TimeoutError") ||
          (error instanceof ApiClientError &&
            [429, 500, 502, 503, 504].includes(error.status));
        if (transient && retries < 2) {
          retryTimeout = setTimeout(
            () => {
              if (ticket === request) void apply();
            },
            500 * 2 ** retries++,
          );
        } else fail(snapshot.revision, "load_failed");
        return;
      }
      if (ticket !== request) return;
      clearTimeout(timeout);
      setError(null);
      loadedSlide = position.slide_id;
      const now = current.current;
      const media = (position.media ?? [])
        .filter((item) => item.slide_id === position.slide_id)
        .map((item) => ({
          ...item,
          playing: !now.localPreview && item.playing,
          position_seconds:
            item.position_seconds +
            (item.playing && !now.localPreview
              ? Math.max(
                  0,
                  (Date.parse(snapshot.server_time ?? item.updated_at) -
                    Date.parse(item.updated_at)) /
                    1000,
                ) + Math.max(0, (performance.now() - now.receivedAt) / 1000)
              : 0),
        }));
      iframe.current?.contentWindow?.postMessage(
        {
          protocol: teachingConsoleProtocol,
          ...frame.identity,
          type: "apply",
          revision: snapshot.revision,
          slide_id: position.slide_id,
          step: position.step,
          assets,
          media,
          role: now.role,
          local_preview: now.localPreview,
          keyboard_navigation: !!now.onPreviewKey && now.role === "teacher",
        },
        "*",
      );
      timeout = setTimeout(
        () => fail(snapshot.revision, "load_failed"),
        position.package.version === 2 ? 20000 : 4000,
      );
    };
    send.current = () => void apply();
    suspend.current = () => {
      request++;
      clearTimeout(timeout);
      clearTimeout(retryTimeout);
      frame.cache?.cancelPending();
      iframe.current?.contentWindow?.postMessage(
        {
          protocol: teachingConsoleProtocol,
          ...frame.identity,
          type: "suspend",
        },
        "*",
      );
    };
    if (current.current.active)
      timeout = setTimeout(
        () => fail(current.current.state.revision, "load_failed"),
        4000,
      );
    const receive = (event: MessageEvent) => {
      if (
        event.source !== iframe.current?.contentWindow ||
        event.origin !== "null" ||
        !matchesTeachingConsoleFrame(event.data, frame.identity)
      )
        return;
      const message = event.data;
      if (
        message.type === "ready" &&
        Array.isArray(message.capabilities) &&
        message.capabilities.includes("absolute-position") &&
        message.capabilities.includes("steps")
      ) {
        ready.current = true;
        void apply();
        return;
      }
      if (!current.current.active) return;
      const snapshot = current.current.state;
      if (message.revision !== snapshot.revision) return;
      if (
        message.type === "preview-key" &&
        !!current.current.onPreviewKey &&
        current.current.role === "teacher" &&
        typeof message.key === "string" &&
        (current.current.localPreview ||
          ["ArrowLeft", "ArrowRight"].includes(message.key)) &&
        [
          "ArrowRight",
          "ArrowLeft",
          "PageDown",
          "PageUp",
          "Home",
          "End",
          "f",
          "r",
        ].includes(message.key)
      ) {
        current.current.onPreviewKey?.(message.key);
        return;
      }
      if (
        message.type === "ack" &&
        message.slide_id === snapshot.deck?.slide_id &&
        message.step === snapshot.deck?.step
      ) {
        clearTimeout(timeout);
        setError(null);
        setLoading(false);
        current.current.onApplied?.(snapshot.revision, null);
      }
      if (message.type === "error") {
        clearTimeout(timeout);
        fail(
          snapshot.revision,
          message.error === "autoplay_blocked"
            ? "autoplay_blocked"
            : message.error === "load_failed"
              ? "load_failed"
              : "protocol_error",
        );
      }
      if (
        message.type === "media-progress" &&
        snapshot.deck?.package.version === 2 &&
        snapshot.deck.package.slides
          .find((slide) => slide.id === snapshot.deck?.slide_id)
          ?.media.some((media) => media.id === message.media_id) &&
        typeof message.position_seconds === "number" &&
        Number.isFinite(message.position_seconds) &&
        message.position_seconds >= 0 &&
        typeof message.duration_seconds === "number" &&
        Number.isFinite(message.duration_seconds) &&
        message.duration_seconds > 0 &&
        message.duration_seconds <= 43200 &&
        typeof message.playing === "boolean"
      )
        current.current.onMediaProgress?.({
          media_id: String(message.media_id),
          position_seconds: message.position_seconds,
          duration_seconds: message.duration_seconds,
          playing: message.playing,
        });
    };
    window.addEventListener("message", receive);
    setListeningFrame(frame.identity.instance);
    return () => {
      request++;
      clearTimeout(timeout);
      clearTimeout(retryTimeout);
      send.current = () => {};
      suspend.current = () => {};
      window.removeEventListener("message", receive);
    };
  }, [frame]);
  useEffect(() => {
    if (active) send.current();
    else suspend.current();
  }, [
    active,
    state.revision,
    deck.slide_id,
    deck.step,
    localPreview,
    !!onPreviewKey,
  ]);
  return (
    <div
      className={styles.slideStage}
      hidden={!active}
      data-teaching-console-revision={state.revision}
      data-teaching-console-slide={deck.slide_id}
      data-teaching-console-step={deck.step}
    >
      {error && error !== "autoplay_blocked" ? (
        <Notice tone="error" announce>
          {role === "teacher" || localPreview
            ? locale === "zh-CN"
              ? "此预览加载失败；这不代表独立大屏的状态。"
              : "This preview failed to load. The independent display may still be working."
            : t("teachingConsole.loadFailed")}
          <Button
            variant="secondary"
            onClick={() => setRetryGeneration((value) => value + 1)}
          >
            {locale === "zh-CN"
              ? role === "teacher" || localPreview
                ? "重新加载预览"
                : "重试课件"
              : "Reload"}
          </Button>
        </Notice>
      ) : null}
      {loading ? (
        <div className={styles.slideLoading}>
          <Notice>{t("teachingConsole.loading")}</Notice>
        </div>
      ) : null}
      {frame && listeningFrame === frame.identity.instance ? (
        <iframe
          ref={iframe}
          title={deck.package.title}
          sandbox="allow-scripts"
          allow="autoplay"
          referrerPolicy="no-referrer"
          srcDoc={frame.document}
          className={styles.slideFrame}
          style={{
            visibility:
              loading || (error && error !== "autoplay_blocked")
                ? "hidden"
                : "visible",
          }}
        />
      ) : null}
    </div>
  );
}
