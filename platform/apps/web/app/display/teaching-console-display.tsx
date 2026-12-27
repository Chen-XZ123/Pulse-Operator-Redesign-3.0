"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ApiClientError,
  readTeachingConsoleDisplay,
  readTeachingConsoleDisplayAsset,
  acknowledgeTeachingConsole,
  type ApiClientOptions,
  type TeachingConsolePublicState,
} from "@classroom-tool/api-client";
import { useMaterialsSnapshot } from "../_components/classroom-materials-client";
import { TeachingConsolePublicStage } from "../_components/teaching-console/public-stage";
import {
  teachingConsoleStamp,
  isOlderTeachingConsole,
  type TeachingConsoleStamp,
} from "../../lib/teaching-console/snapshot";
import { Notice } from "../_components/ui";
import { useI18n } from "../_components/i18n";

export function TeachingConsoleDisplay({
  sessionId,
  grant,
  onDenied,
  options,
  refreshVersion,
  children,
  checkIn,
  entryCorner,
}: {
  readonly sessionId: string;
  readonly grant: string;
  readonly onDenied: () => void;
  readonly options: ApiClientOptions;
  readonly refreshVersion: number;
  readonly children: ReactNode;
  readonly checkIn: ReactNode;
  readonly entryCorner?: ReactNode;
}) {
  const { t } = useI18n();
  const attachmentSource = {
    kind: "display" as const,
    classId: sessionId,
    grant,
    options,
    onDenied,
  };
  const materials = useMaterialsSnapshot(attachmentSource);
  const [snapshot, setSnapshot] = useState<TeachingConsolePublicState>();
  const watermark = useRef<TeachingConsoleStamp | undefined>(undefined);
  const refresh = useRef<() => void>(() => {});
  const applied = useRef<{
    revision: number;
    error: "load_failed" | "protocol_error" | "autoplay_blocked" | null;
  } | null>(null);
  const onApplied = useCallback(
    (
      revision: number,
      error: "load_failed" | "protocol_error" | "autoplay_blocked" | null,
    ) => {
      applied.current = { revision, error };
    },
    [],
  );
  const assetLoader = useCallback(
    (
      deckId: string,
      assetId: string,
      signal: AbortSignal,
      onProgress: () => void,
    ) =>
      readTeachingConsoleDisplayAsset(sessionId, grant, deckId, assetId, {
        ...options,
        signal,
        onProgress,
      }),
    [sessionId, grant, options],
  );
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const abort = new AbortController();
    let reading = false;
    const poll = async () => {
      if (reading) return;
      reading = true;
      clearTimeout(timer);
      let receiptStale = false;
      try {
        const state = await readTeachingConsoleDisplay(sessionId, grant, {
          ...options,
          signal: abort.signal,
        });
        if (stopped) return;
        if (isOlderTeachingConsole(watermark.current, state))
          throw new Error("stale_snapshot");
        watermark.current = teachingConsoleStamp(state);
        setSnapshot(state);
        if (state.mode === "legacy" || state.mode === "check_in")
          applied.current = { revision: state.revision, error: null };
        if (applied.current?.revision === state.revision) {
          try {
            await acknowledgeTeachingConsole(
              sessionId,
              grant,
              applied.current,
              {
                ...options,
                signal: abort.signal,
              },
            );
          } catch (error) {
            if (error instanceof ApiClientError && error.status === 409)
              receiptStale = true;
            else throw error;
          }
        }
      } catch (error) {
        if (stopped) return;
        setSnapshot(undefined);
        applied.current = null;
        if (
          error instanceof ApiClientError &&
          [401, 403, 404].includes(error.status)
        ) {
          onDenied();
          return;
        }
      }
      reading = false;
      if (!stopped)
        timer = setTimeout(() => void poll(), receiptStale ? 0 : 2000);
    };
    refresh.current = () => void poll();
    void poll();
    return () => {
      stopped = true;
      abort.abort();
      clearTimeout(timer);
      refresh.current = () => {};
      applied.current = null;
    };
  }, [sessionId, grant, onDenied, options]);
  useEffect(() => refresh.current(), [refreshVersion]);
  if (!snapshot) return <Notice>{t("teachingConsole.loading")}</Notice>;
  return (
    <>
      {materials.data?.presentation ? (
        <TeachingConsolePublicStage
          state={snapshot}
          onApplied={onApplied}
          assetLoader={assetLoader}
          role="display"
          attachmentSource={attachmentSource}
          attachmentSnapshot={materials.data}
          attachmentReadOnly
        />
      ) : snapshot.mode === "check_in" ? (
        (checkIn ?? children)
      ) : snapshot.mode === "legacy" ? (
        children
      ) : (
        <TeachingConsolePublicStage
          state={snapshot}
          onApplied={onApplied}
          assetLoader={assetLoader}
          role="display"
          attachmentSource={attachmentSource}
          {...(materials.data ? { attachmentSnapshot: materials.data } : {})}
          attachmentReadOnly
        />
      )}
      {snapshot.mode !== "check_in" ? entryCorner : null}
    </>
  );
}
