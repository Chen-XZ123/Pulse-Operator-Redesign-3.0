"use client";
import { useEffect, useRef, useState } from "react";
import { readTeachingConsoleAsset } from "@classroom-tool/api-client";
import { clientOptions } from "./operator-client";
/** Only resources near the visible directory are fetched; class switches revoke local URLs. */
export function SlideResource({
  courseId,
  sessionId,
  deckId,
  source,
  label,
  assetLoader,
}: {
  courseId: string;
  sessionId: string;
  deckId: string;
  source: string;
  label?: string;
  assetLoader?: (assetId: string, signal: AbortSignal) => Promise<Blob>;
}) {
  const ref = useRef<HTMLSpanElement>(null),
    [url, setUrl] = useState<string>(),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    setUrl(undefined);
    setFailed(false);
    if (!source.startsWith("ct-asset:")) {
      setUrl(source);
      return;
    }
    const abort = new AbortController();
    let objectUrl: string | undefined,
      started = false;
    const load = async () => {
      if (started) return;
      started = true;
      try {
        const blob = assetLoader
          ? await assetLoader(source.slice(9), abort.signal)
          : await readTeachingConsoleAsset(
              courseId,
              sessionId,
              deckId,
              source.slice(9),
              { ...clientOptions, signal: abort.signal },
            );
        if (abort.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      } catch {
        if (!abort.signal.aborted) setFailed(true);
      }
    };
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          void load();
        }
      },
      { rootMargin: "200px" },
    );
    if (ref.current) observer.observe(ref.current);
    return () => {
      abort.abort();
      observer.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [courseId, sessionId, deckId, source, assetLoader]);
  return (
    <span ref={ref}>
      {label ? (
        url ? (
          <a href={url} target="_blank" rel="noopener noreferrer">
            {label} ↗
          </a>
        ) : (
          <span>
            {label}
            {failed ? " · unavailable" : ""}
          </span>
        )
      ) : url ? (
        <img
          src={url}
          alt=""
          width="96"
          height="54"
          style={{ objectFit: "contain", borderRadius: 4, display: "block" }}
        />
      ) : (
        <span
          style={{
            display: "block",
            width: 96,
            height: 54,
            background: "#eee9e3",
          }}
        />
      )}
    </span>
  );
}
