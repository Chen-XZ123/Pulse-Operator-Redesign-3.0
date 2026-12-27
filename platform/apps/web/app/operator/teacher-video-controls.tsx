"use client";
import { useState, useEffect, useRef } from "react";
import type {
  TeachingConsolePublicState,
  TeachingConsoleMediaCommand,
} from "@classroom-tool/api-client";
import type { TeachingConsoleMediaProgress } from "../_components/teaching-console/public-stage";
import { useI18n } from "../_components/i18n";
import { Button } from "../_components/ui";
import styles from "../_components/teaching-console/teaching-console.module.css";
export function TeacherVideoControls({
  state,
  progress,
  disabled,
  onCommand,
}: {
  state: TeachingConsolePublicState;
  progress: Record<string, TeachingConsoleMediaProgress>;
  disabled: boolean;
  onCommand: (
    command: Omit<TeachingConsoleMediaCommand, "expected_revision">,
  ) => Promise<void>;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  const [selected, setSelected] = useState<string>(),
    [seek, setSeek] = useState<number>();
  const ending = useRef<string | undefined>(undefined);
  const deck = state.deck;
  useEffect(() => {
    if (disabled || !deck) return;
    const ended = deck.media?.find((m) => {
      const p = progress[m.media_id];
      return (
        m.playing &&
        p &&
        !p.playing &&
        p.duration_seconds > 0 &&
        p.position_seconds >= p.duration_seconds - 0.15
      );
    });
    if (!ended) return;
    const key = `${state.revision}:${ended.media_id}`;
    if (ending.current === key) return;
    ending.current = key;
    void onCommand({
      deck_id: deck.deck_id,
      slide_id: deck.slide_id,
      media_id: ended.media_id,
      action: "pause",
      position_seconds: progress[ended.media_id]!.duration_seconds,
    });
  }, [deck, disabled, onCommand, progress, state.revision]);
  if (!deck || deck.package.version !== 2) return null;
  const videos =
    deck.package.slides.find((s) => s.id === deck.slide_id)?.media ?? [];
  if (!videos.length) return null;
  const video = videos.find((v) => v.id === selected) ?? videos[0]!;
  const saved = deck.media?.find((v) => v.media_id === video.id),
    measured = progress[video.id];
  const position = measured?.position_seconds ?? saved?.position_seconds ?? 0,
    duration = measured?.duration_seconds;
  const command = (
    action: TeachingConsoleMediaCommand["action"],
    positionSeconds: number,
  ) =>
    onCommand({
      deck_id: deck.deck_id,
      slide_id: deck.slide_id,
      media_id: video.id,
      action,
      position_seconds: Math.min(43200, Math.max(0, positionSeconds)),
    });
  const jump = (value: number) => {
    setSeek(undefined);
    void command("seek", value);
  };
  return (
    <div
      className={styles.videoControls}
      role="group"
      aria-label={zh ? "大屏视频控制" : "Display video controls"}
    >
      <label>
        {zh ? "视频" : "Video"}
        <select
          value={video.id}
          disabled={disabled}
          onChange={(e) => {
            setSelected(e.target.value);
            setSeek(undefined);
          }}
        >
          {videos.map((v) => (
            <option key={v.id} value={v.id}>
              {v.title}
            </option>
          ))}
        </select>
      </label>
      <Button
        disabled={disabled}
        onClick={() =>
          void command(saved?.playing ? "pause" : "play", position)
        }
      >
        {saved?.playing ? (zh ? "暂停" : "Pause") : zh ? "播放" : "Play"}
      </Button>
      <label className={styles.videoSeek}>
        {zh ? "进度" : "Position"}
        <input
          aria-label={zh ? "视频进度" : "Video position"}
          type="range"
          min={0}
          max={duration ?? Math.max(position, 1)}
          step={0.1}
          value={Math.min(seek ?? position, duration ?? Math.max(position, 1))}
          disabled={disabled || !duration}
          onChange={(e) => setSeek(Number(e.target.value))}
          onPointerUp={(e) => jump(Number(e.currentTarget.value))}
          onKeyUp={(e) => {
            if (
              [
                "ArrowLeft",
                "ArrowRight",
                "ArrowUp",
                "ArrowDown",
                "Home",
                "End",
                "PageUp",
                "PageDown",
              ].includes(e.key)
            )
              jump(Number(e.currentTarget.value));
          }}
        />
      </label>
      <span>
        {Math.floor(seek ?? position)}s /{" "}
        {duration ? `${Math.floor(duration)}s` : "—"}
      </span>
      <small>
        {zh
          ? "教师预览静音 · 大屏播放声音"
          : "Muted teacher preview · Audio on display"}
      </small>
    </div>
  );
}
