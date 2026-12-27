"use client";

import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type UIEvent,
} from "react";
import type {
  PDFDocumentProxy,
  PDFDocumentLoadingTask,
  PDFWorker,
} from "pdfjs-dist";
import type { MaterialControls } from "@classroom-tool/api-client";

import { Button } from "./ui/button";
import styles from "./classroom-material-viewer.module.css";

export type { MaterialControls } from "@classroom-tool/api-client";

export interface AttachmentViewerProps {
  readonly attachment: {
    readonly kind: "pdf" | "image" | "video" | "csv" | "md";
    readonly filename: string;
    readonly media_type: string;
  };
  /** A parent-owned, authenticated blob URL. The parent revokes it on permission loss. */
  readonly src: string;
  /** The already authorized file paired with src; preview never performs another request. */
  readonly file: Blob;
  readonly controls?: MaterialControls | undefined;
  readonly updatedAt?: string | undefined;
  readonly serverTime?: string | undefined;
  readonly teacher?: boolean | undefined;
  /** Only the authoritative teacher stage writes the automatic end-of-video command. */
  readonly finishPlayback?: boolean | undefined;
  readonly onControl?: ((patch: Partial<MaterialControls>) => void) | undefined;
}

const DEFAULT_CONTROLS: MaterialControls = {
  page: 1,
  zoom: 1,
  scroll_x: 0,
  scroll_y: 0,
  playing: false,
  position_seconds: 0,
  volume: 1,
  muted: false,
};
const TEXT_PREVIEW_BYTES = 4 * 1024 * 1024;
const CSV_ROWS = 500;
const CSV_COLUMNS = 50;

function clamp(value: number, min: number, max: number) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
}

export function normalizeMaterialPage(value: number, maxPages: number) {
  const lastPage = Number.isFinite(maxPages)
    ? Math.max(1, Math.floor(maxPages))
    : 1;
  return clamp(Math.floor(value), 1, lastPage);
}

export function materialVideoPosition(
  controls: MaterialControls,
  updatedAt: string | undefined,
  serverTime: string | undefined,
  elapsedMilliseconds = 0,
): number {
  if (!controls.playing) return Math.max(0, controls.position_seconds);
  const updated = Date.parse(updatedAt ?? "");
  const server = Date.parse(serverTime ?? "");
  const serverElapsed =
    Number.isFinite(updated) && Number.isFinite(server)
      ? Math.max(0, server - updated)
      : 0;
  return (
    Math.max(0, controls.position_seconds) +
    (serverElapsed + Math.max(0, elapsedMilliseconds)) / 1000
  );
}

export function materialVideoPlaybackPatch(
  playing: boolean,
  positionSeconds: number,
  durationSeconds: number,
): Pick<MaterialControls, "playing" | "position_seconds"> {
  const position = Number.isFinite(positionSeconds)
    ? Math.max(0, positionSeconds)
    : 0;
  const ended =
    Number.isFinite(durationSeconds) &&
    durationSeconds > 0 &&
    position >= durationSeconds;
  return {
    playing: !playing,
    position_seconds: !playing && ended ? 0 : position,
  };
}

export interface CsvPreview {
  readonly rows: readonly (readonly string[])[];
  readonly truncatedRows: boolean;
  readonly truncatedColumns: boolean;
}

/** RFC 4180-style quoted fields; bounded storage even for very wide/long files. */
export function parseMaterialCsv(input: string): CsvPreview {
  const text = input.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let fieldStarted = false;
  let quoted = false;
  let column = 0;
  let truncatedColumns = false;
  const endField = () => {
    if (column < CSV_COLUMNS) row.push(field);
    else truncatedColumns = true;
    field = "";
    fieldStarted = false;
    column += 1;
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
    column = 0;
  };
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        if (column < CSV_COLUMNS) field += '"';
        index += 1;
      } else if (quoted || !fieldStarted) {
        quoted = !quoted;
        fieldStarted = true;
      } else if (column < CSV_COLUMNS) field += char;
    } else if (char === "," && !quoted) endField();
    else if ((char === "\n" || char === "\r") && !quoted) {
      endRow();
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      if (rows.length === CSV_ROWS) {
        return {
          rows,
          truncatedRows: index + 1 < text.length,
          truncatedColumns,
        };
      }
    } else {
      fieldStarted = true;
      if (column < CSV_COLUMNS) field += char;
    }
  }
  if (field || row.length || column || (text && !/[\r\n]$/.test(text)))
    endRow();
  return { rows, truncatedRows: false, truncatedColumns };
}

function Loading() {
  return (
    <p role="status" className={styles.message}>
      正在加载附件…
    </p>
  );
}

function Failure({ children }: { readonly children: ReactNode }) {
  return (
    <p role="alert" className={styles.message}>
      {children}
    </p>
  );
}

export function AttachmentViewer(props: AttachmentViewerProps) {
  if (!props.src.startsWith("blob:")) {
    return <Failure>附件预览地址无效，请关闭后重新打开附件。</Failure>;
  }
  return (
    <MaterialContent key={`${props.attachment.kind}:${props.src}`} {...props} />
  );
}

function MaterialContent(props: AttachmentViewerProps) {
  const [local, setLocal] = useState<MaterialControls>(DEFAULT_CONTROLS);
  const controls = props.controls ?? local;
  const interactive = props.controls === undefined || !!props.onControl;
  const change = (patch: Partial<MaterialControls>) => {
    if (props.onControl) props.onControl(patch);
    else if (props.controls === undefined)
      setLocal((value) => ({ ...value, ...patch }));
  };
  return (
    <section
      className={styles.viewer}
      aria-label={`附件预览：${props.attachment.filename}`}
    >
      {props.attachment.kind === "pdf" ? (
        <PdfViewer
          {...props}
          controls={controls}
          interactive={interactive}
          change={change}
        />
      ) : props.attachment.kind === "image" ? (
        <ImageViewer
          {...props}
          controls={controls}
          interactive={interactive}
          change={change}
        />
      ) : props.attachment.kind === "video" ? (
        <VideoViewer {...props} />
      ) : (
        <TextViewer {...props} />
      )}
    </section>
  );
}

function ZoomControls({
  zoom,
  onChange,
}: {
  readonly zoom: number;
  readonly onChange: (zoom: number) => void;
}) {
  return (
    <div className={styles.toolbar} role="group" aria-label="附件缩放">
      <Button
        variant="secondary"
        disabled={zoom <= 0.25}
        onClick={() => onChange(clamp(zoom - 0.25, 0.25, 4))}
      >
        缩小
      </Button>
      <output aria-label="缩放比例">{Math.round(zoom * 100)}%</output>
      <Button
        variant="secondary"
        disabled={zoom >= 4}
        onClick={() => onChange(clamp(zoom + 0.25, 0.25, 4))}
      >
        放大
      </Button>
      <Button variant="quiet" onClick={() => onChange(1)}>
        适合宽度
      </Button>
    </div>
  );
}

/** Scroll positions are fractions so different screen sizes follow the same place. */
function ScrollViewport({
  children,
  controls,
  onControl,
  label,
  contentVersion,
}: {
  readonly children: ReactNode;
  readonly controls?: MaterialControls | undefined;
  readonly onControl?: AttachmentViewerProps["onControl"];
  readonly label: string;
  readonly contentVersion?: unknown;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const remote = useRef({ x: 0, y: 0 });
  const callback = useRef(onControl);
  callback.current = onControl;
  useEffect(() => () => clearTimeout(pending.current), []);
  useEffect(() => {
    const element = viewport.current;
    if (!element || !controls) return;
    const apply = () => {
      const x =
        clamp(controls.scroll_x, 0, 1) *
        (element.scrollWidth - element.clientWidth);
      const y =
        clamp(controls.scroll_y, 0, 1) *
        (element.scrollHeight - element.clientHeight);
      remote.current = { x, y };
      if (Math.abs(element.scrollLeft - x) > 1) element.scrollLeft = x;
      if (Math.abs(element.scrollTop - y) > 1) element.scrollTop = y;
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return () => observer.disconnect();
  }, [controls?.scroll_x, controls?.scroll_y, contentVersion]);
  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    if (!callback.current) return;
    const element = event.currentTarget;
    if (
      Math.abs(element.scrollLeft - remote.current.x) <= 1 &&
      Math.abs(element.scrollTop - remote.current.y) <= 1
    )
      return;
    const patch = {
      scroll_x:
        element.scrollLeft /
        Math.max(1, element.scrollWidth - element.clientWidth),
      scroll_y:
        element.scrollTop /
        Math.max(1, element.scrollHeight - element.clientHeight),
    };
    clearTimeout(pending.current);
    pending.current = setTimeout(() => callback.current?.(patch), 180);
  };
  return (
    <div
      ref={viewport}
      className={styles.viewport}
      tabIndex={0}
      role="region"
      aria-label={label}
      onScroll={onScroll}
    >
      {children}
    </div>
  );
}

type ControlledViewerProps = Omit<AttachmentViewerProps, "controls"> & {
  readonly controls: MaterialControls;
  readonly interactive: boolean;
  readonly change: (patch: Partial<MaterialControls>) => void;
};

function PdfViewer(props: ControlledViewerProps) {
  const [document, setDocument] = useState<PDFDocumentProxy>();
  const [error, setError] = useState(false);
  const [rendering, setRendering] = useState(true);
  const [text, setText] = useState("");
  const [width, setWidth] = useState(640);
  const container = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const page = normalizeMaterialPage(
    props.controls.page,
    document?.numPages ?? 1,
  );
  const zoom = clamp(props.controls.zoom, 0.25, 4);
  useEffect(() => {
    let cancelled = false;
    let task: PDFDocumentLoadingTask | undefined;
    let worker: PDFWorker | undefined;
    let port: Worker | undefined;
    void (async () => {
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      if (cancelled) return;
      port = new Worker("/vendor/pdfjs/pdf.worker.mjs", { type: "module" });
      worker = pdfjs.PDFWorker.create({ port });
      const data = new Uint8Array(await props.file.arrayBuffer());
      if (cancelled) return;
      // Keep the explicit legacy eval opt-out when loading a PDF.js build that recognizes it.
      const documentOptions = {
        data,
        worker,
        enableXfa: false,
        isEvalSupported: false,
        useWasm: true,
        useWorkerFetch: false,
        wasmUrl: "/vendor/pdfjs/wasm/",
        cMapUrl: "/vendor/pdfjs/cmaps/",
        cMapPacked: true,
        standardFontDataUrl: "/vendor/pdfjs/standard_fonts/",
      };
      task = pdfjs.getDocument(documentOptions);
      const pdf = await task.promise;
      if (!cancelled) setDocument(pdf);
    })().catch(() => {
      if (!cancelled) setError(true);
    });
    return () => {
      cancelled = true;
      void task?.destroy().catch(() => {});
      worker?.destroy();
      port?.terminate();
    };
  }, [props.file]);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setWidth(Math.max(160, element.clientWidth - 24)),
    );
    observer.observe(element);
    setWidth(Math.max(160, element.clientWidth - 24));
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!document || !canvas.current) return;
    let cancelled = false;
    let render:
      | ReturnType<Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]>
      | undefined;
    setRendering(true);
    setText("");
    void (async () => {
      const pdfPage = await document.getPage(page);
      if (cancelled || !canvas.current) return;
      const base = pdfPage.getViewport({ scale: 1 });
      const viewport = pdfPage.getViewport({
        scale: (width / base.width) * zoom,
      });
      const ratio = Math.min(
        window.devicePixelRatio || 1,
        2,
        Math.sqrt(16_000_000 / Math.max(1, viewport.width * viewport.height)),
      );
      const element = canvas.current;
      element.width = Math.max(1, Math.ceil(viewport.width * ratio));
      element.height = Math.max(1, Math.ceil(viewport.height * ratio));
      element.style.width = `${viewport.width}px`;
      element.style.height = `${viewport.height}px`;
      render = pdfPage.render({
        canvas: element,
        viewport,
        transform: [ratio, 0, 0, ratio, 0, 0],
        annotationMode: 0,
      });
      const textContent = await pdfPage.getTextContent();
      if (!cancelled)
        setText(
          textContent.items
            .map((item) => ("str" in item ? item.str : ""))
            .join(" "),
        );
      await render.promise;
      if (!cancelled) setRendering(false);
    })().catch((failure: unknown) => {
      if (
        !cancelled &&
        !(
          failure instanceof Error &&
          failure.name === "RenderingCancelledException"
        )
      )
        setError(true);
    });
    return () => {
      cancelled = true;
      render?.cancel();
    };
  }, [document, page, width, zoom]);
  return (
    <>
      {props.interactive && document && (
        <div className={styles.toolbar} role="group" aria-label="PDF 翻页">
          <Button
            variant="secondary"
            disabled={page <= 1}
            onClick={() => props.change({ page: page - 1, scroll_y: 0 })}
          >
            上一页
          </Button>
          <label>
            页码{" "}
            <input
              className={styles.pageInput}
              type="number"
              min={1}
              max={document.numPages}
              step={1}
              value={page}
              onChange={(event) =>
                props.change({
                  page: normalizeMaterialPage(
                    Number(event.target.value),
                    document.numPages,
                  ),
                  scroll_y: 0,
                })
              }
            />
          </label>
          <span>共 {document.numPages} 页</span>
          <Button
            variant="secondary"
            disabled={page >= document.numPages}
            onClick={() => props.change({ page: page + 1, scroll_y: 0 })}
          >
            下一页
          </Button>
        </div>
      )}
      {props.interactive && (
        <ZoomControls
          zoom={zoom}
          onChange={(value) => props.change({ zoom: value })}
        />
      )}
      {error ? (
        <Failure>
          PDF 无法预览。请下载文件查看，或重新上传未加密的 PDF。
        </Failure>
      ) : (
        <div ref={container} className={styles.pdf}>
          {(!document || rendering) && <Loading />}
          <ScrollViewport
            controls={props.controls}
            onControl={props.onControl}
            contentVersion={`${page}:${width}:${zoom}:${rendering}`}
            label="PDF 页面，可滚动查看"
          >
            <canvas
              ref={canvas}
              role="img"
              aria-label={`PDF 第 ${page} 页${document ? `，共 ${document.numPages} 页` : ""}`}
            />
          </ScrollViewport>
          {text && <p className={styles.srOnly}>{text}</p>}
        </div>
      )}
    </>
  );
}

function ImageViewer(props: ControlledViewerProps) {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  const zoom = clamp(props.controls.zoom, 0.25, 4);
  return (
    <>
      {props.interactive && (
        <ZoomControls
          zoom={zoom}
          onChange={(value) => props.change({ zoom: value })}
        />
      )}
      {!loaded && !error && <Loading />}
      {error ? (
        <Failure>图片无法显示，请下载文件查看或重新上传图片。</Failure>
      ) : (
        <ScrollViewport
          controls={props.controls}
          onControl={props.onControl}
          contentVersion={`${loaded}:${zoom}`}
          label="图片，可滚动查看"
        >
          {/* Uploaded raster images are authenticated blob URLs; never an external resource. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className={styles.image}
            src={props.src}
            alt={props.attachment.filename}
            style={{ width: `${zoom * 100}%` }}
            onLoad={() => setLoaded(true)}
            onError={() => setError(true)}
          />
        </ScrollViewport>
      )}
    </>
  );
}

function formatTime(seconds: number) {
  const value = Number.isFinite(seconds) ? Math.floor(Math.max(0, seconds)) : 0;
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
}

function VideoViewer(props: AttachmentViewerProps) {
  const element = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const blockedRef = useRef(false);
  const anchor = useRef(0);
  const state = useRef(props);
  state.current = props;
  const sync = () => {
    const video = element.current;
    const current = state.current;
    if (!video || !current.controls || !Number.isFinite(video.duration)) return;
    video.volume = clamp(current.controls.volume, 0, 1);
    video.muted = !!current.teacher || current.controls.muted;
    const desired = Math.min(
      video.duration,
      materialVideoPosition(
        current.controls,
        current.updatedAt,
        current.serverTime,
        performance.now() - anchor.current,
      ),
    );
    if (Math.abs(video.currentTime - desired) > 0.6)
      video.currentTime = desired;
    if (!current.controls.playing) {
      video.pause();
      blockedRef.current = false;
      setBlocked(false);
    } else if (
      video.paused &&
      !blockedRef.current &&
      desired < video.duration
    ) {
      void video
        .play()
        .then(() => setBlocked(false))
        .catch(() => {
          blockedRef.current = true;
          setBlocked(true);
        });
    }
  };
  useEffect(() => {
    anchor.current = performance.now();
    blockedRef.current = false;
    setBlocked(false);
    sync();
    // Each authoritative snapshot provides a new server-time anchor.
  }, [
    props.updatedAt,
    props.serverTime,
    props.controls?.playing,
    props.controls?.position_seconds,
    props.controls?.volume,
    props.controls?.muted,
    props.teacher,
  ]);
  useEffect(() => {
    if (!props.controls) return;
    const timer = setInterval(sync, 1000);
    return () => clearInterval(timer);
  }, [!!props.controls]);
  useEffect(() => {
    const video = element.current;
    // React Strict Mode replays effects on the same element after cleanup.
    if (video) {
      video.src = props.src;
      video.load();
    }
    return () => {
      video?.pause();
      video?.removeAttribute("src");
      video?.load();
    };
  }, [props.src]);
  const command = (patch: Partial<MaterialControls>) =>
    props.onControl?.({
      position_seconds: element.current?.currentTime ?? position,
      ...patch,
    });
  return (
    <>
      {!loaded && !error && <Loading />}
      {error && (
        <Failure>
          视频无法播放，请下载文件查看，或上传 MP4 / WebM 视频。
        </Failure>
      )}
      <video
        ref={element}
        className={styles.video}
        src={props.src}
        controls={!props.controls}
        muted={!!props.teacher || !!props.controls?.muted}
        playsInline
        preload="metadata"
        aria-label={props.attachment.filename}
        onLoadedMetadata={(event) => {
          setDuration(event.currentTarget.duration);
          setLoaded(true);
          sync();
        }}
        onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
        onError={() => setError(true)}
        onEnded={() => {
          if (props.finishPlayback && props.onControl)
            command({ playing: false, position_seconds: duration });
        }}
      />
      {props.teacher && (
        <p className={styles.hint}>教师预览已静音，音量设置作用于大屏。</p>
      )}
      {blocked && props.controls?.playing && (
        <div className={styles.blocked} role="status">
          <p>浏览器暂未允许自动播放，请在此屏幕点击启用。</p>
          <Button
            onClick={() => {
              const video = element.current;
              if (!video) return;
              blockedRef.current = false;
              sync();
              void video
                .play()
                .then(() => setBlocked(false))
                .catch(() => {
                  blockedRef.current = true;
                  setBlocked(true);
                });
            }}
          >
            在此屏幕启用播放
          </Button>
        </div>
      )}
      {props.onControl && props.controls && (
        <div
          className={styles.videoControls}
          role="group"
          aria-label="大屏视频控制"
        >
          <div className={styles.toolbar}>
            <Button
              disabled={!loaded || error}
              onClick={() =>
                command(
                  materialVideoPlaybackPatch(
                    props.controls!.playing,
                    element.current?.currentTime ?? position,
                    element.current?.duration ?? duration,
                  ),
                )
              }
            >
              {props.controls.playing ? "暂停视频" : "播放视频"}
            </Button>
            <Button
              variant="secondary"
              onClick={() => command({ muted: !props.controls!.muted })}
            >
              {props.controls.muted ? "开启大屏声音" : "大屏静音"}
            </Button>
            <label>
              大屏音量{" "}
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={clamp(props.controls.volume, 0, 1)}
                onChange={(event) =>
                  command({ volume: Number(event.target.value) })
                }
              />
            </label>
          </div>
          <label className={styles.seek}>
            播放进度 {formatTime(position)} / {formatTime(duration)}
            <input
              type="range"
              min="0"
              max={Number.isFinite(duration) ? duration : 0}
              step="0.1"
              disabled={!loaded || !duration}
              value={Math.min(position, duration || 0)}
              onChange={(event) =>
                command({ position_seconds: Number(event.target.value) })
              }
            />
          </label>
        </div>
      )}
    </>
  );
}

type MarkdownBlock =
  | { readonly kind: "heading"; readonly level: number; readonly text: string }
  | { readonly kind: "paragraph" | "quote"; readonly text: string }
  | { readonly kind: "code"; readonly language: string; readonly text: string }
  | {
      readonly kind: "list";
      readonly ordered: boolean;
      readonly start: number;
      readonly items: readonly string[];
    };

const MARKDOWN_NODE_LIMIT = 2000;
const headingPattern = /^ {0,3}(#{1,6})[ \t]+(.+)$/;
const fencePattern = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const listPattern = /^ {0,3}(?:([-+*])|(\d{1,9})[.)])[ \t]+(.+)$/;
const quotePattern = /^ {0,3}>[ \t]?(.*)$/;

function markdownBlocks(text: string) {
  const lines = text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .split("\n");
  const blocks: MarkdownBlock[] = [];
  let index = 0;
  let nodes = 0;
  while (index < lines.length && nodes < MARKDOWN_NODE_LIMIT) {
    const line = lines[index] ?? "";
    if (!line.trim()) {
      index += 1;
      continue;
    }
    const fence = fencePattern.exec(line);
    if (fence) {
      const marker = fence[1]!;
      const contents: string[] = [];
      index += 1;
      while (index < lines.length) {
        const closing = fencePattern.exec(lines[index] ?? "");
        if (
          closing &&
          closing[1]![0] === marker[0] &&
          closing[1]!.length >= marker.length &&
          !closing[2]?.trim()
        ) {
          index += 1;
          break;
        }
        contents.push(lines[index] ?? "");
        index += 1;
      }
      blocks.push({
        kind: "code",
        language: fence[2]?.trim().split(/\s+/)[0]?.slice(0, 40) ?? "",
        text: contents.join("\n"),
      });
    } else if (headingPattern.test(line)) {
      const heading = headingPattern.exec(line)!;
      blocks.push({
        kind: "heading",
        level: heading[1]!.length,
        text: heading[2]!.replace(/\s+#+\s*$/, ""),
      });
      index += 1;
    } else if (quotePattern.test(line)) {
      const contents: string[] = [];
      while (index < lines.length) {
        const quote = quotePattern.exec(lines[index] ?? "");
        if (!quote) break;
        contents.push(quote[1] ?? "");
        index += 1;
      }
      blocks.push({ kind: "quote", text: contents.join("\n") });
    } else if (listPattern.test(line)) {
      const first = listPattern.exec(line)!;
      const ordered = !!first[2];
      const items: string[] = [];
      while (
        index < lines.length &&
        nodes + items.length < MARKDOWN_NODE_LIMIT
      ) {
        const item = listPattern.exec(lines[index] ?? "");
        if (!item || !!item[2] !== ordered) break;
        items.push(item[3] ?? "");
        index += 1;
      }
      blocks.push({
        kind: "list",
        ordered,
        start: Number(first[2] ?? 1),
        items,
      });
      nodes += items.length;
    } else {
      const contents = [line];
      index += 1;
      while (index < lines.length) {
        const next = lines[index] ?? "";
        if (
          !next.trim() ||
          fencePattern.test(next) ||
          headingPattern.test(next) ||
          quotePattern.test(next) ||
          listPattern.test(next)
        )
          break;
        contents.push(next);
        index += 1;
      }
      blocks.push({ kind: "paragraph", text: contents.join(" ") });
    }
    nodes += 1;
  }
  return {
    blocks,
    truncated: lines.slice(index).some((line) => !!line.trim()),
  };
}

function markdownInline(text: string) {
  const parts: ReactNode[] = [];
  // Deliberately text-only for links, images and HTML. No URL is activated here.
  const pattern =
    /`([^`\n]+)`|\*\*([^*\n]+)\*\*|(?<![\p{L}\p{N}\p{M}_])__([^_\n]+)__(?![\p{L}\p{N}\p{M}_])|\*([^*\n]+)\*|(?<![\p{L}\p{N}\p{M}_])_([^_\n]+)_(?![\p{L}\p{N}\p{M}_])/gu;
  let offset = 0;
  let match: RegExpExecArray | null;
  while (parts.length < 64 && (match = pattern.exec(text))) {
    if (match.index > offset) parts.push(text.slice(offset, match.index));
    const value =
      match[1] ?? match[2] ?? match[3] ?? match[4] ?? match[5] ?? "";
    const key = match.index;
    parts.push(
      match[1] !== undefined ? (
        <code key={key}>{value}</code>
      ) : match[2] !== undefined || match[3] !== undefined ? (
        <strong key={key}>{value}</strong>
      ) : (
        <em key={key}>{value}</em>
      ),
    );
    offset = pattern.lastIndex;
  }
  if (offset < text.length) parts.push(text.slice(offset));
  return parts;
}

/** A small, inert Markdown reader: React creates every allowed element. */
export function MaterialMarkdown({ text }: { readonly text: string }) {
  const { blocks, truncated } = markdownBlocks(text);
  return (
    <div className={styles.markdown}>
      {blocks.length ? (
        blocks.map((block, index) => {
          if (block.kind === "heading") {
            // The host page owns h1; document headings begin at h2.
            const Heading = `h${Math.min(6, block.level + 1)}` as
              | "h2"
              | "h3"
              | "h4"
              | "h5"
              | "h6";
            return <Heading key={index}>{markdownInline(block.text)}</Heading>;
          }
          if (block.kind === "code")
            return (
              <figure key={index} className={styles.codeBlock}>
                {block.language && (
                  <figcaption>代码 · {block.language}</figcaption>
                )}
                <pre>
                  <code>{block.text}</code>
                </pre>
              </figure>
            );
          if (block.kind === "list") {
            const items = block.items.map((item, itemIndex) => (
              <li key={itemIndex}>{markdownInline(item)}</li>
            ));
            return block.ordered ? (
              <ol key={index} start={block.start}>
                {items}
              </ol>
            ) : (
              <ul key={index}>{items}</ul>
            );
          }
          if (block.kind === "quote")
            return (
              <blockquote key={index}>
                <p>{markdownInline(block.text)}</p>
              </blockquote>
            );
          return <p key={index}>{markdownInline(block.text)}</p>;
        })
      ) : (
        <p>此 Markdown 文件没有内容。</p>
      )}
      {truncated && (
        <p className={styles.hint}>
          当前仅显示前 2000 个文本块或列表项。下载文件可查看全部内容。
        </p>
      )}
    </div>
  );
}

function TextViewer(props: AttachmentViewerProps) {
  const [text, setText] = useState<string>();
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void props.file
      .slice(0, TEXT_PREVIEW_BYTES)
      .text()
      .then((content) => {
        if (!cancelled) {
          setText(content);
          setTruncated(props.file.size > TEXT_PREVIEW_BYTES);
        }
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [props.file]);
  if (error)
    return <Failure>文本附件无法预览，请下载文件查看或重新打开附件。</Failure>;
  if (text === undefined) return <Loading />;
  const csv =
    props.attachment.kind === "csv" ? parseMaterialCsv(text) : undefined;
  const columns =
    csv?.rows.reduce((size, row) => Math.max(size, row.length), 0) ?? 0;
  return (
    <>
      {(truncated || csv?.truncatedRows || csv?.truncatedColumns) && (
        <p className={styles.hint}>
          当前仅显示预览内容
          {csv ? "（最多 500 行、50 列）" : "（前 4 MB 文本）"}
          。下载文件可查看全部内容。
        </p>
      )}
      <ScrollViewport
        controls={props.controls}
        onControl={props.onControl}
        contentVersion={text}
        label={csv ? "CSV 表格，可横向和纵向滚动" : "Markdown 文本，可滚动查看"}
      >
        {csv ? (
          csv.rows.length ? (
            <table className={styles.table}>
              <caption>
                {props.attachment.filename}，预览 {csv.rows.length} 行
              </caption>
              <thead>
                <tr>
                  {Array.from({ length: columns }, (_, index) => (
                    <th scope="col" key={index}>
                      第 {index + 1} 列
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {csv.rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {Array.from({ length: columns }, (_, column) => (
                      <td key={column}>{row[column] ?? ""}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className={styles.message}>此 CSV 文件没有内容。</p>
          )
        ) : (
          <MaterialMarkdown text={text} />
        )}
      </ScrollViewport>
    </>
  );
}
