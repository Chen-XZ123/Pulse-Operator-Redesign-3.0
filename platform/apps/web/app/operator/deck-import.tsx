"use client";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import {
  ApiClientError,
  readTeachingConsole,
  importTeachingConsoleDeck,
  importTeachingConsoleResources,
  type TeachingConsolePackage,
  type TeachingConsoleResourceImported,
} from "@classroom-tool/api-client";
import { runStoredIdempotentCommand } from "../_components/auth/session-client";
import { useI18n } from "../_components/i18n";
import { Button, Notice } from "../_components/ui";
import { clientOptions } from "./operator-client";
import styles from "../_components/teaching-console/teaching-console.module.css";

const directoryAttributes = {
  webkitdirectory: "",
  directory: "",
} as InputHTMLAttributes<HTMLInputElement>;
const maximumBytes = 128 * 1024 * 1024;
export function DeckImport({
  accountId,
  courseId,
  classSessionId,
  disabled,
  onImported,
  onSavingChange,
}: {
  accountId: string;
  courseId: string;
  classSessionId: string;
  disabled: boolean;
  onImported: (deckId: string, slideId: string) => Promise<void>;
  onSavingChange?: (saving: boolean) => void;
}) {
  const writeLease = useSessionWriteLease();

  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState<string>(),
    [failure, setFailure] = useState(false),
    [pendingRefresh, setPendingRefresh] = useState<{
      deckId: string;
      slideId: string;
    }>();
  useEffect(() => {
    onSavingChange?.(busy);
    return () => onSavingChange?.(false);
  }, [busy, onSavingChange]);
  const locked = useRef(false),
    alive = useRef(true),
    uploadAbort = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      uploadAbort.current?.abort();
    };
  }, []);
  async function upload(files: File[], directory: boolean) {
    if (disabled || locked.current || pendingRefresh || !files.length) return;
    locked.current = true;
    const abort = new AbortController();
    uploadAbort.current = abort;
    let imported = false;
    setBusy(true);
    setFailure(false);
    setMessage(zh ? "正在检查并导入课件…" : "Checking and importing slides…");
    try {
      if (
        files.length > 512 ||
        files.reduce((n, file) => n + file.size, 0) > maximumBytes
      )
        throw new Error("deck_package_too_large");
      const first = files[0]!;
      const json =
        !directory && files.length === 1 && /\.json$/iu.test(first.name);
      let bytes: ArrayBuffer;
      let legacy: TeachingConsolePackage | undefined;
      if (json) {
        if (first.size > 524288) throw new Error("deck_package_too_large");
        legacy = JSON.parse(await first.text()) as TeachingConsolePackage;
        bytes = new TextEncoder().encode(JSON.stringify(legacy)).buffer;
      } else if (
        !directory &&
        files.length === 1 &&
        /\.zip$/iu.test(first.name)
      )
        bytes = await first.arrayBuffer();
      else {
        const entries: Record<string, Uint8Array> = Object.create(
          null,
        ) as Record<string, Uint8Array>;
        for (const file of files) {
          abort.signal.throwIfAborted();
          // The resource parser requires one index.html entry point. A standalone
          // HTML file has no directory-relative assets, so normalize its name.
          const path =
            !directory && files.length === 1 && /\.html?$/iu.test(file.name)
              ? "index.html"
              : file.webkitRelativePath || file.name;
          if (entries[path]) throw new Error("deck_package_invalid_path");
          entries[path] = new Uint8Array(await file.arrayBuffer());
        }
        const { zipSync } = await import("fflate");
        const zip = zipSync(entries, {
          level: 0,
          mtime: new Date("2000-01-01T00:00:00Z"),
        });
        if (zip.byteLength > maximumBytes)
          throw new Error("deck_package_too_large");
        bytes = Uint8Array.from(zip).buffer;
      }
      const digest = [
        ...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
      ]
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
      abort.signal.throwIfAborted();
      if (!alive.current) return;
      setMessage(zh ? "正在上传并保存课件…" : "Uploading and saving slides…");
      const result = await runStoredIdempotentCommand<
        TeachingConsoleResourceImported | { deck_id: string }
      >(
        writeLease,
        `teaching-console:${accountId}:${courseId}:${classSessionId}:import:${digest}`,
        { digest },
        (csrf, key) =>
          legacy
            ? importTeachingConsoleDeck(
                courseId,
                classSessionId,
                legacy,
                csrf,
                key,
                { ...clientOptions, signal: abort.signal },
              )
            : importTeachingConsoleResources(
                courseId,
                classSessionId,
                new Blob([bytes], { type: "application/zip" }),
                csrf,
                key,
                { ...clientOptions, signal: abort.signal },
              ),
        () => readTeachingConsole(courseId, classSessionId, clientOptions),
      );
      if (!alive.current) return;
      imported = true;
      uploadAbort.current = undefined;
      const receipt = {
        deckId: result.deck_id,
        slideId: legacy?.slides[0]?.id ?? "slide-1",
      };
      setPendingRefresh(receipt);
      setMessage(
        zh
          ? "课件已保存，正在更新预览…"
          : "Slides saved. Updating the preview…",
      );
      await onImported(receipt.deckId, receipt.slideId);
      if (alive.current) setPendingRefresh(undefined);
      if (alive.current)
        setMessage(
          zh
            ? "assets" in result
              ? `已导入 ${result.slides} 页幻灯片、${result.assets} 个媒体资源${result.notes_slides === undefined ? "" : `、${result.notes_slides} 页教师备注`}。可在课件准备区编辑备注；幻灯片内容只读。`
              : "课件已完整导入。可在课件准备区编辑备注；幻灯片内容只读。"
            : "assets" in result
              ? `Imported ${result.slides} slides, ${result.assets} media resources${result.notes_slides === undefined ? "" : ` and notes for ${result.notes_slides} slides`}. Edit notes in preparation; slide content is read-only.`
              : "The complete deck is imported. Edit notes in preparation; slide content is read-only.",
        );
    } catch (error) {
      if (!alive.current) return;
      if (imported) {
        setFailure(true);
        setMessage(
          zh
            ? "课件已导入，但预览未能更新。请刷新已导入课件，无需重新上传。"
            : "Slides were imported, but the preview could not update. Refresh the imported deck without uploading again.",
        );
        return;
      }
      if (
        abort.signal.aborted ||
        (error instanceof Error &&
          ["TimeoutError", "AbortError"].includes(error.name))
      ) {
        setFailure(true);
        setMessage(
          zh
            ? "已停止等待，导入结果尚未确认。请重新选择同一份课件重试，系统会核对原导入结果。"
            : "Waiting stopped; the import result is unconfirmed. Select the same package to retry and recover the original result.",
        );
        return;
      }
      const code =
        error instanceof ApiClientError
          ? error.code
          : error instanceof Error
            ? error.message
            : undefined;
      const reason: Record<string, [string, string]> = {
        deck_package_invalid_summaries: [
          "中文摘要未能导入。请检查 summaries.json 格式及对应幻灯片编号。",
          "Summaries could not be imported. Check summaries.json and its slide IDs.",
        ],
        deck_package_invalid_notes: [
          "教师备注未能导入。请检查 speaker-notes.html 与幻灯片的编号对应。",
          "Teacher notes could not be imported. Check the note IDs in speaker-notes.html against the slide IDs.",
        ],
        deck_package_too_large: [
          "超出课件容量：最多 128 MiB、512 个文件、100 页；旧 JSON 上限为 512 KiB。",
          "Package limit exceeded: 128 MiB, 512 files and 100 slides; legacy JSON is limited to 512 KiB.",
        ],
        deck_package_missing_resource: [
          "课件缺少引用的文件。请选择包含图片、样式和视频的完整文件夹或 ZIP。",
          "A referenced file is missing. Select the complete folder or ZIP with images, styles and videos.",
        ],
        deck_package_unsupported_script: [
          "课件中有依赖执行脚本的内容。请导出完整静态幻灯片后重试。",
          "The slides depend on executable content. Export complete static slides and retry.",
        ],
        deck_package_invalid_zip: [
          "ZIP 无法完整读取。请重新压缩课件文件夹后重试。",
          "The ZIP could not be read completely. Recreate the archive and retry.",
        ],
        deck_package_unsupported_html: [
          "尚不能导入这种 HTML 结构或样式。请使用含静态幻灯片的导出文件。",
          "This HTML structure or styling is unsupported. Use an export containing static slides.",
        ],
        deck_package_invalid_slides: [
          "没有识别到有效幻灯片，或页数超出 100 页。",
          "No valid slides were found, or the deck exceeds 100 slides.",
        ],
        deck_package_unsupported_resource: [
          "有不支持的图片、视频或链接。支持 PNG、JPEG、WebP、MP4 和 WebM。",
          "An image, video or link is unsupported. Supported media: PNG, JPEG, WebP, MP4 and WebM.",
        ],
        deck_package_invalid_path: [
          "课件资源路径无效。请保留原文件夹层级后重试。",
          "A resource path is invalid. Keep the original folder structure and retry.",
        ],
      };
      setFailure(true);
      const detail =
        error instanceof ApiClientError ? error.importDetail : undefined;
      if (detail) {
        const summaries = code === "deck_package_invalid_summaries";
        const issues = {
          missing_file: ["缺少引用的文件", "A referenced file is missing"],
          invalid_document: summaries
            ? [
                "摘要文件必须使用有效的 summaries.json 格式",
                "Use the supported summaries.json format",
              ]
            : [
                "备注文件必须包含有效的纯文本 pre 备注块",
                "Use valid pre blocks containing plain text",
              ],
          invalid_slide_id: [
            "幻灯片编号缺失、重复或不一致",
            "Slide IDs are missing, duplicated or inconsistent",
          ],
          duplicate_note: ["备注编号重复", "Duplicate note ID"],
          duplicate_summary: [
            "摘要对应的幻灯片编号重复",
            "Duplicate summary slide ID",
          ],
          unknown_slide: ["找不到对应的幻灯片", "No matching slide"],
          missing_note: [
            "缺少对应备注块；无备注的页面请保留空块",
            "Missing note block; use an empty block for a slide without notes",
          ],
          too_long: [
            "文字超出容量：每页最多 8000 字符，单个文本文件最多 2 MiB、最多100页",
            "Text exceeds the limit: 8,000 characters per slide, 2 MiB per text file, 100 pages",
          ],
          unsupported_template: [
            "备注播放器结构或行为与已支持的模板不符",
            "The notes viewer structure or behavior differs from the supported template",
          ],
        };
        setMessage(
          `${detail.file}${detail.note_id ? ` · ${detail.note_id}` : ""}${detail.slide_id ? ` · ${detail.slide_id}` : ""}：${issues[detail.issue][zh ? 0 : 1]}。`,
        );
        return;
      }
      setMessage(
        reason[code ?? ""]?.[zh ? 0 : 1] ??
          (zh
            ? "未能导入课件，请检查课堂状态与连接后重试。"
            : "Could not import the deck. Check the class status and connection, then retry."),
      );
    } finally {
      if (uploadAbort.current === abort) uploadAbort.current = undefined;
      locked.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function refreshImported() {
    if (!pendingRefresh || locked.current) return;
    locked.current = true;
    setBusy(true);
    try {
      await onImported(pendingRefresh.deckId, pendingRefresh.slideId);
      if (!alive.current) return;
      setPendingRefresh(undefined);
      setFailure(false);
      setMessage(
        zh
          ? "课件已导入，预览已更新。"
          : "Slides imported and preview updated.",
      );
    } catch {
      if (alive.current)
        setMessage(
          zh
            ? "课件已保存，预览仍未能更新，请稍后重试刷新。"
            : "Slides are saved. The preview is still unavailable; retry refreshing shortly.",
        );
    } finally {
      locked.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return (
    <div className={styles.deckImport}>
      <label>
        {zh ? "HTML 文件夹" : "HTML folder"}
        <input
          {...directoryAttributes}
          type="file"
          multiple
          disabled={disabled || busy || !!pendingRefresh}
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            void upload(files, true);
          }}
        />
      </label>
      <label>
        {zh ? "HTML、ZIP 或旧版 JSON" : "HTML, ZIP or legacy JSON"}
        <input
          type="file"
          accept=".html,.htm,.zip,.json,text/html,application/zip,application/json"
          disabled={disabled || busy || !!pendingRefresh}
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            void upload(files, false);
          }}
        />
      </label>
      <small>
        {zh
          ? "可选择单个 HTML；含图片或视频时请选择完整文件夹或 ZIP。最多 128 MiB。"
          : "Select a single HTML file, or the complete folder or ZIP when media is included. Maximum 128 MiB."}
      </small>
      {busy && uploadAbort.current ? (
        <Button
          variant="secondary"
          onClick={() => uploadAbort.current?.abort()}
        >
          {zh ? "停止等待" : "Stop waiting"}
        </Button>
      ) : null}
      {pendingRefresh ? (
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => void refreshImported()}
        >
          {zh ? "刷新已导入课件" : "Refresh imported slides"}
        </Button>
      ) : null}
      {message ? (
        <Notice tone={failure ? "error" : "info"} announce>
          {message}
        </Notice>
      ) : null}
    </div>
  );
}
