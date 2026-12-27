"use client";

import type { TeachingConsolePublicState } from "@classroom-tool/api-client";
import { useEffect, useRef, useState } from "react";
import {
  TeachingConsoleAssetCache,
  type TeachingConsoleAssetLoader,
} from "../../lib/teaching-console/assets";
import {
  matchesTeachingConsoleFrame,
  teachingConsoleDocument,
  teachingConsoleProtocol,
  type TeachingConsoleFrameIdentity,
} from "../../lib/teaching-console/protocol";
import { useI18n } from "../_components/i18n";
import { Button, Notice } from "../_components/ui";
import styles from "./learning.module.css";

/** Real server-sanitized public package, using the product's sandbox protocol and asset verification. */
export function LearningSlideStage({
  state,
  assetLoader,
  active = true,
  teacherSlideId,
  prefetchRadius = 2,
}: {
  state: TeachingConsolePublicState;
  assetLoader: TeachingConsoleAssetLoader;
  active?: boolean;
  teacherSlideId?: string | undefined;
  prefetchRadius?: number;
}) {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  const iframe = useRef<HTMLIFrameElement>(null);
  const current = useRef(state);
  current.current = state;
  const prefetchRef = useRef({ teacherSlideId, prefetchRadius });
  prefetchRef.current = { teacherSlideId, prefetchRadius };
  const updatePrefetch = useRef<() => void>(() => {});
  const activeRef = useRef(active);
  activeRef.current = active;
  const apply = useRef<() => void>(() => {});
  const suspend = useRef<() => void>(() => {});
  const [retry, setRetry] = useState(0);
  const [frame, setFrame] = useState<{
    identity: TeachingConsoleFrameIdentity;
    html: string;
  }>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const deck = state.deck!;
  useEffect(() => {
    updatePrefetch.current();
  }, [teacherSlideId, prefetchRadius]);
  useEffect(() => {
    const identity = {
      instance: crypto.randomUUID(),
      deck_id: deck.deck_id,
      class_session_id: state.class_session_id,
    };
    const cache =
      deck.package.version === 2
        ? new TeachingConsoleAssetCache(deck.deck_id, deck.package, assetLoader)
        : undefined;
    updatePrefetch.current = () => {
      if (activeRef.current)
        cache?.prefetchWindow(
          current.current.deck!.slide_id,
          prefetchRef.current.teacherSlideId,
          prefetchRef.current.prefetchRadius,
        );
    };
    let disposed = false,
      ready = false,
      sequence = 0,
      sentRevision = -1;
    let timer: ReturnType<typeof setTimeout>;
    const fail = () => {
      if (!disposed) {
        setFailed(true);
        setLoading(false);
      }
    };
    const send = async () => {
      if (!ready || disposed || !activeRef.current) return;
      const snapshot = current.current;
      const position = snapshot.deck!;
      const ticket = ++sequence;
      sentRevision = snapshot.revision;
      clearTimeout(timer);
      setLoading(true);
      setFailed(false);
      iframe.current?.contentWindow?.postMessage(
        { protocol: teachingConsoleProtocol, ...identity, type: "suspend" },
        "*",
      );
      try {
        updatePrefetch.current();
        const assets = cache ? await cache.forSlide(position.slide_id) : {};
        if (disposed || ticket !== sequence) return;
        iframe.current?.contentWindow?.postMessage(
          {
            protocol: teachingConsoleProtocol,
            ...identity,
            type: "apply",
            revision: snapshot.revision,
            slide_id: position.slide_id,
            step: position.step,
            assets,
            media: [],
            role: "student",
            local_preview: true,
          },
          "*",
        );
        timer = setTimeout(fail, 15000);
      } catch {
        if (ticket === sequence) fail();
      }
    };
    const receive = (event: MessageEvent<unknown>) => {
      if (
        event.source !== iframe.current?.contentWindow ||
        !matchesTeachingConsoleFrame(event.data, identity)
      )
        return;
      const message = event.data;
      if (message.type === "ready") {
        ready = true;
        clearTimeout(timer);
        void send();
      } else if (message.revision === sentRevision && message.type === "ack") {
        clearTimeout(timer);
        setLoading(false);
        setFailed(false);
      } else if (
        message.revision === sentRevision &&
        message.type === "error"
      ) {
        clearTimeout(timer);
        fail();
      }
    };
    window.addEventListener("message", receive);
    apply.current = () => void send();
    suspend.current = () => {
      sequence++;
      clearTimeout(timer);
      cache?.cancelPending();
      iframe.current?.contentWindow?.postMessage(
        { protocol: teachingConsoleProtocol, ...identity, type: "suspend" },
        "*",
      );
    };
    setLoading(true);
    setFailed(false);
    setFrame({
      identity,
      html: teachingConsoleDocument(
        deck.package.html,
        identity,
        crypto.randomUUID(),
      ),
    });
    if (activeRef.current) timer = setTimeout(fail, 15000);
    return () => {
      disposed = true;
      sequence++;
      cache?.dispose();
      updatePrefetch.current = () => {};
      clearTimeout(timer);
      apply.current = () => {};
      suspend.current = () => {};
      window.removeEventListener("message", receive);
    };
  }, [
    state.class_session_id,
    deck.deck_id,
    deck.package.html,
    assetLoader,
    retry,
  ]);
  useEffect(() => {
    if (active) apply.current();
    else suspend.current();
  }, [active, deck.slide_id, deck.step]);
  return (
    <div
      className={styles.slideStage}
      data-student-slide={deck.slide_id}
      data-student-step={deck.step}
    >
      {loading || failed ? (
        <div className={styles.slideStatus}>
          <Notice tone={failed ? "error" : "info"}>
            {failed
              ? zh
                ? "本页加载失败，请重试。"
                : "This page could not load. Retry."
              : zh
                ? "正在加载课件…"
                : "Loading slides…"}
            {failed ? (
              <Button
                variant="secondary"
                onClick={() => setRetry((value) => value + 1)}
              >
                {zh ? "重新加载课件" : "Reload slides"}
              </Button>
            ) : null}
          </Notice>
        </div>
      ) : null}
      {frame ? (
        <iframe
          ref={iframe}
          key={frame.identity.instance}
          title={deck.package.title}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          srcDoc={frame.html}
          style={{ visibility: loading || failed ? "hidden" : "visible" }}
        />
      ) : null}
    </div>
  );
}
