"use client";
import {
  LibraryArchiveTabs,
  libraryLifecycleConfirmation,
} from "../_components/library/library-management";
import {
  AttachmentFilePicker,
  ClassroomMaterials,
} from "../_components/classroom-materials";
import {
  uploadAttachmentFiles,
  useClassroomDeckReferences,
  type AttachmentUploadRecovery,
} from "../_components/classroom-materials-client";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import {
  deckLanguages,
  deckLanguageContent,
  deckLanguageLabel,
} from "../../lib/teaching-console/deck-language";
import type {
  ClassSessionView,
  DeckLanguage,
} from "@classroom-tool/api-client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type InputHTMLAttributes,
} from "react";
import {
  ApiClientError,
  type TeachingConsolePublicState,
} from "@classroom-tool/api-client";
import {
  StoredCommandConflictError,
  RecoveryStorageUnavailableError,
  readStoredIdempotentCommands,
} from "../_components/auth/session-client";
import { useI18n } from "../_components/i18n";
import { Button, Notice } from "../_components/ui";
import { DeckPreparationBrowser } from "./deck-preparation-browser";
import {
  loadCourseDecks,
  loadCourseDeck,
  loadClassDeck,
  readPendingBinding,
  uploadCourseDeck,
  changeCourseDeck,
  saveCourseDeckPage,
  loadCourseDeckAsset,
  readPendingPage,
  deckFailure,
  pendingDeckCommand,
  courseDeckPath,
  classDeckPath,
  reconcileCourseDeckUpload,
  type CourseDeckDetail,
  type CourseDeckSummary,
} from "./course-deck-client";
import styles from "./course-deck.module.css";
import { LibraryClassTarget, LibraryResultNotice } from "./library-workflow";
import sharedStyles from "./library-workflow.module.css";

export function CourseDeckLibrary({
  initialUploadOpen = false,
  accountId,
  courseId,
  onDirty,
  session,
  selectionDisabled = false,
  onSelect,
  onViewClass,
  onChangeClass,
  onTargetLockChange,
  onReferencesChanged,
}: {
  accountId: string;
  courseId: string;
  initialUploadOpen?: boolean;
  onReferencesChanged?: () => Promise<void>;
  onDirty?: (dirty: boolean) => void;
  session?: ClassSessionView | undefined;
  selectedDeckId?: string | undefined;
  selectionDisabled?: boolean;
  onSelect?: (deckId: string | null, recovering?: boolean) => Promise<void>;
  onViewClass?: (classSessionId: string) => void;
  onChangeClass?: () => void;
  onTargetLockChange?: (locked: boolean) => void;
}) {
  const writeLease = useSessionWriteLease();
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  const [decks, setDecks] = useState<CourseDeckSummary[]>();
  const [opened, setOpened] = useState<string>();
  const [previewOnly, setPreviewOnly] = useState(false);
  const [attachmentsOnly, setAttachmentsOnly] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(initialUploadOpen);
  const [error, setError] = useState("");
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{
    action: () => Promise<unknown>;
    done?: () => void;
    records: ReturnType<typeof readStoredIdempotentCommands>;
  }>();
  const [unrecoverable, setUnrecoverable] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [attachmentFiles, setAttachmentFiles] = useState<File[]>([]);
  const [attachmentRetry, setAttachmentRetry] = useState<{
    deckId: string;
    files: File[];
    recovery: AttachmentUploadRecovery;
  }>();
  const attachmentUploadRecovery = useRef<AttachmentUploadRecovery>(new Map());
  const references = useClassroomDeckReferences(
    accountId,
    courseId,
    session?.class_session_id ?? "",
    session?.version ?? 0,
    onReferencesChanged,
  );
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadHeading = useRef<HTMLHeadingElement>(null);
  const [directoryUpload, setDirectoryUpload] = useState(false);
  const [update, setUpdate] = useState<string>();
  const [uploadLanguage, setUploadLanguage] = useState<DeckLanguage>("zh-CN");
  const [updateRevision, setUpdateRevision] = useState<number>();
  const [search, setSearch] = useState("");
  const [archived, setArchived] = useState(false);
  const [preparationDirty, setPreparationDirty] = useState(false);
  const [preparationLocked, setPreparationLocked] = useState(false);
  const [result, setResult] = useState<{
    message: string;
    classSessionId?: string;
  }>();
  const [binding, setBinding] = useState<{
    sessionId: string;
    state: "loading" | "ready" | "error";
    detail: CourseDeckDetail | null;
  }>();
  const [bindingReload, setBindingReload] = useState(0);
  const currentBinding =
    binding?.sessionId === session?.class_session_id ? binding : undefined;
  const bindingReady = currentBinding?.state === "ready";
  const pendingBinding = session
    ? readPendingBinding(accountId, courseId, session.class_session_id)
    : undefined;
  const libraryPath = courseDeckPath(courseId);
  const commandPrefix = `course-deck:${accountId}:${libraryPath}`;
  const storedCommands = readStoredIdempotentCommands(commandPrefix).filter(
    (command) =>
      command.ownerAccount === accountId &&
      (command.storageKey === commandPrefix ||
        command.storageKey.startsWith(`${commandPrefix}/`)),
  );
  const stored = storedCommands[0];
  const bindingStorageKey = session
    ? `course-deck:${accountId}:${classDeckPath(courseId, session.class_session_id)}`
    : undefined;
  const bindingRecord =
    pendingBinding && bindingStorageKey
      ? readStoredIdempotentCommands(bindingStorageKey).find(
          (record) =>
            record.storageKey === bindingStorageKey &&
            record.ownerAccount === accountId,
        )
      : undefined;
  const storedPath = stored?.storageKey.slice(
    `course-deck:${accountId}:`.length,
  );
  const storedDeckId = storedPath?.startsWith(`${libraryPath}/`)
    ? storedPath.slice(libraryPath.length + 1).split("/")[0]
    : undefined;
  const uploadPath = `${libraryPath}${update ? `/${update}/versions` : ""}`;
  const savedUpload = pendingDeckCommand(accountId, uploadPath) as
    | { sha256?: string; language?: DeckLanguage; expectedRevision?: number }
    | undefined;
  const targetLocked =
    busy ||
    !!pending ||
    unrecoverable ||
    !!pendingBinding ||
    storedCommands.length > 0 ||
    preparationLocked ||
    references.busy ||
    !!references.pending;
  const visibleDecks = decks?.filter(
    (deck) =>
      deck.archived === archived &&
      deck.title
        .toLocaleLowerCase()
        .includes(search.trim().toLocaleLowerCase()),
  );
  const blockedReason = !session
    ? undefined
    : !bindingReady
      ? currentBinding?.state === "error"
        ? zh
          ? "当前课堂课件读取失败，请重新读取后再选用。"
          : "Could not read the classroom deck. Reload before selecting a deck."
        : zh
          ? "正在确认当前课堂课件…"
          : "Checking the current classroom deck…"
      : !["draft", "check_in_open"].includes(session.state)
        ? zh
          ? "当前课堂已开始或结束，不能更换主课件；仍可预览和管理库资源。"
          : "The current class has started or ended. Its main deck cannot change; library resources remain available."
        : undefined;
  const alive = useRef(true),
    lock = useRef(false);

  useEffect(() => {
    if (!session) return;
    const sessionId = session.class_session_id;
    const controller = new AbortController();
    setBinding({ sessionId, state: "loading", detail: null });
    void loadClassDeck(courseId, sessionId, controller.signal).then(
      (detail) => {
        if (!controller.signal.aborted)
          setBinding({ sessionId, state: "ready", detail });
      },
      () => {
        if (!controller.signal.aborted)
          setBinding({ sessionId, state: "error", detail: null });
      },
    );
    return () => controller.abort();
  }, [courseId, session?.class_session_id, session?.version, bindingReload]);

  useEffect(() => {
    if (!files.length && fileInput.current) fileInput.current.value = "";
  }, [files]);
  useEffect(() => {
    onDirty?.(
      files.length > 0 ||
        attachmentFiles.length > 0 ||
        preparationDirty ||
        targetLocked,
    );
    return () => onDirty?.(false);
  }, [
    files.length,
    attachmentFiles.length,
    preparationDirty,
    targetLocked,
    onDirty,
  ]);
  useEffect(() => {
    onTargetLockChange?.(targetLocked);
    return () => onTargetLockChange?.(false);
  }, [targetLocked, onTargetLockChange]);
  useEffect(() => {
    if (!files.length && !attachmentFiles.length) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [files.length, attachmentFiles.length]);
  useEffect(() => {
    if (uploadOpen) uploadHeading.current?.focus();
  }, [uploadOpen, update]);
  useEffect(() => {
    if (!stored || pending || opened) return;
    if (storedPath === libraryPath || storedPath?.endsWith("/versions")) {
      const payload = (
        stored.payload && typeof stored.payload === "object"
          ? stored.payload
          : {}
      ) as { language?: DeckLanguage; expectedRevision?: number };
      setUploadOpen(true);
      setUpdate(storedDeckId);
      setUpdateRevision(payload.expectedRevision);
      if (payload.language) setUploadLanguage(payload.language);
    }
  }, [
    stored?.storageKey,
    storedDeckId,
    storedPath,
    libraryPath,
    pending,
    opened,
  ]);

  const refresh = useCallback(async () => {
    try {
      const value = await loadCourseDecks(courseId);
      if (alive.current) {
        setDecks(value.decks);
        setRefreshFailed(false);
      }
    } catch (e) {
      if (alive.current) setRefreshFailed(true);
      throw e;
    }
  }, [courseId]);
  useEffect(() => {
    alive.current = true;
    void refresh().catch(() => {});
    return () => {
      alive.current = false;
    };
  }, [refresh, zh]);

  async function execute(
    action: () => Promise<unknown>,
    done?: () => void,
    writeMayHaveStarted?: () => boolean,
  ) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setResult(undefined);
    const previousPending = pending;
    let confirmed = false;
    try {
      await action();
      confirmed = true;
      if (!alive.current) return;
      setPending(undefined);
      setUnrecoverable(false);
      done?.();
      await refresh();
    } catch (e) {
      if (!alive.current) return;
      // The write was acknowledged. A failed list read must not turn it into
      // an upload error or retain an error after a later successful refresh.
      if (confirmed) return;
      const notSent = !confirmed && writeMayHaveStarted?.() === false;
      setError(
        notSent
          ? zh
            ? "课堂课件读取失败，请重试选择。此次未发送课件修改。"
            : "The current deck could not be read. Retry the selection; no deck change was sent."
          : deckFailure(e, zh),
      );
      if (e instanceof RecoveryStorageUnavailableError || notSent) {
        setPending(previousPending);
        return;
      }
      if (
        !confirmed &&
        !(
          e instanceof ApiClientError &&
          e.status >= 400 &&
          e.status < 500 &&
          ![401, 403].includes(e.status)
        )
      ) {
        const records = recoveryRecords();
        if (records.length)
          setPending({ action, ...(done ? { done } : {}), records });
        else {
          setPending(undefined);
          setUnrecoverable(true);
        }
      } else setPending(undefined);
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  function recoveryRecords() {
    const bindingKey = session
      ? `course-deck:${accountId}:${classDeckPath(courseId, session.class_session_id)}`
      : undefined;
    return readStoredIdempotentCommands(`course-deck:${accountId}:`).filter(
      (record) =>
        record.ownerAccount === accountId &&
        (record.storageKey === commandPrefix ||
          record.storageKey.startsWith(`${commandPrefix}/`) ||
          record.storageKey === bindingKey),
    );
  }
  function retryPending() {
    if (!pending) return;
    const retained = recoveryRecords();
    const intact =
      pending.records.length > 0 &&
      pending.records.every((original) =>
        retained.some(
          (record) =>
            record.storageKey === original.storageKey &&
            record.idempotencyKey === original.idempotencyKey &&
            record.ownerAccount === original.ownerAccount &&
            record.leaseId === original.leaseId &&
            JSON.stringify(record.payload) === JSON.stringify(original.payload),
        ),
      );
    if (!intact) {
      setError(
        zh
          ? "原请求恢复记录不可用，已阻止重发。请恢复原会话存储记录后再重试。"
          : "The original recovery record is unavailable. Resending is blocked until it is restored.",
      );
      return;
    }
    void execute(pending.action, pending.done);
  }
  function retainOriginalRecord(
    original:
      | ReturnType<typeof readStoredIdempotentCommands>[number]
      | undefined,
  ) {
    if (
      original &&
      recoveryRecords().some(
        (record) =>
          record.storageKey === original.storageKey &&
          record.idempotencyKey === original.idempotencyKey &&
          record.ownerAccount === original.ownerAccount &&
          record.leaseId === original.leaseId &&
          JSON.stringify(record.payload) === JSON.stringify(original.payload),
      )
    )
      return true;
    setError(
      zh
        ? "原请求恢复记录不可用，本次重试未发送。请恢复原记录后再核对结果。"
        : "The original recovery record is unavailable. This retry was not sent; restore the record before checking the result.",
    );
    setUnrecoverable(true);
    return false;
  }
  function discardFiles() {
    if (targetLocked) return false;
    return (
      (!files.length && !attachmentFiles.length) ||
      window.confirm(
        zh
          ? "已选择的课件文件尚未提交，确认放弃这些文件？"
          : "The selected deck files have not been saved. Discard them?",
      )
    );
  }
  function startUpload(deck?: CourseDeckSummary) {
    if (!discardFiles()) return;
    setFiles([]);
    setAttachmentFiles([]);
    setError("");
    setResult(undefined);
    setUpdate(deck?.deck_id);
    setUpdateRevision(deck?.revision);
    setUploadLanguage(deck?.primary_language ?? "zh-CN");
    setUploadOpen(true);
  }
  function closeUpload() {
    if (!discardFiles()) return;
    setUploadOpen(false);
    setFiles([]);
    setAttachmentFiles([]);
    setUpdate(undefined);
    setUpdateRevision(undefined);
    requestAnimationFrame(() =>
      document.getElementById("operator-selected-workspace-heading")?.focus(),
    );
  }
  function finishUpload() {
    setFiles([]);
    setAttachmentFiles([]);
    setUpdate(undefined);
    setUpdateRevision(undefined);
    setUploadOpen(false);
    setResult({
      message: zh
        ? "课件已保存到课程课件库，未自动更换当前课堂课件。"
        : "Deck saved to the course library. The current classroom deck was not changed.",
    });
  }
  async function upload() {
    if (!files.length || busy || pending || lock.current) return;
    if (
      files.length > 512 ||
      files.reduce((total, file) => total + file.size, 0) > 128 * 1024 * 1024
    ) {
      setError(
        zh ? "课件包不能超过 128 MB。" : "The package must be at most 128 MB.",
      );
      return;
    }
    const recoveringUpload = unrecoverable || !!savedUpload;
    lock.current = true;
    setBusy(true);
    try {
      let file = files[0]!;
      if (files.length !== 1 || !/\.zip$/iu.test(file.name)) {
        const entries: Record<string, Uint8Array> = Object.create(
          null,
        ) as Record<string, Uint8Array>;
        for (const source of files) {
          const path =
            source.webkitRelativePath ||
            (files.length === 1 && /\.html?$/iu.test(source.name)
              ? "index.html"
              : source.name);
          if (entries[path]) throw new Error("deck_package_invalid_path");
          entries[path] = new Uint8Array(await source.arrayBuffer());
        }
        const { zipSync } = await import("fflate");
        file = new File(
          [
            Uint8Array.from(
              zipSync(entries, {
                level: 0,
                mtime: new Date("2000-01-01T00:00:00Z"),
              }),
            ),
          ],
          "slides.zip",
          { type: "application/zip" },
        );
      }
      if (file.size > 128 * 1024 * 1024)
        throw new Error("deck_package_too_large");
      const bytes = await file.arrayBuffer();
      const digest = Array.from(
        new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
        (n) => n.toString(16).padStart(2, "0"),
      ).join("");
      if (!alive.current) return;
      const language =
        savedUpload?.sha256 === digest && savedUpload.language
          ? savedUpload.language
          : uploadLanguage;
      if (language !== uploadLanguage) setUploadLanguage(language);
      lock.current = false;
      await execute(async () => {
        const deck = await uploadCourseDeck(
          writeLease,
          accountId,
          courseId,
          update,
          file,
          digest,
          language,
          updateRevision,
          recoveringUpload,
        );
        // The deck is already committed. A later attachment failure must not re-upload it.
        const remaining = [...attachmentFiles];
        try {
          await uploadAttachmentFiles(
            writeLease,
            accountId,
            courseId,
            deck.deck_id,
            attachmentFiles,
            (saved) => {
              remaining.splice(remaining.indexOf(saved), 1);
              if (alive.current) setAttachmentFiles([...remaining]);
            },
            attachmentUploadRecovery.current,
          );
        } catch {
          if (alive.current)
            setAttachmentRetry({
              deckId: deck.deck_id,
              files: remaining,
              recovery: attachmentUploadRecovery.current,
            });
        }
        if (alive.current && remaining.length) {
          setPreviewOnly(false);
          setOpened(deck.deck_id);
        }
      }, finishUpload);
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function applyDeck(deck: CourseDeckSummary) {
    if (
      targetLocked ||
      selectionDisabled ||
      !session ||
      blockedReason ||
      deck.archived
    )
      return;
    if (references.data?.deck_ids.includes(deck.deck_id)) {
      setPreviewOnly(true);
      setOpened(deck.deck_id);
      return;
    }
    if (!references.data) return;
    const saved = await references.save([
      ...references.data.deck_ids,
      deck.deck_id,
    ]);
    if (saved && alive.current) {
      setBindingReload((value) => value + 1);
      setResult({
        message: zh
          ? `已将“${deck.title}”加入“${session.title}”。`
          : `“${deck.title}” added to “${session.title}”.`,
        classSessionId: session.class_session_id,
      });
    }
  }
  function recoverBinding() {
    if (!pendingBinding || !session || !onSelect) return;
    if (!retainOriginalRecord(bindingRecord)) return;
    const original = pendingBinding;
    const target = session;
    const select = onSelect;
    void execute(
      () => select(original.deckId, true),
      () => {
        setBindingReload((value) => value + 1);
        setResult({
          message: zh
            ? `“${target.title}”的原课件操作已确认完成。`
            : `The original deck action for “${target.title}” is confirmed.`,
          classSessionId: target.class_session_id,
        });
      },
    );
  }
  function recoverStored() {
    if (!storedPath || !stored) return;
    if (!retainOriginalRecord(stored)) return;
    if (storedPath.endsWith("/content") && storedDeckId) {
      setPreviewOnly(false);
      setOpened(storedDeckId);
      return;
    }
    const action = storedPath.endsWith("/archive")
      ? "archive"
      : storedPath.endsWith("/restore")
        ? "restore"
        : storedPath === `${libraryPath}/${storedDeckId}`
          ? "delete"
          : undefined;
    const payload = (
      stored.payload && typeof stored.payload === "object" ? stored.payload : {}
    ) as { expected_revision?: number };
    if (
      action &&
      storedDeckId &&
      typeof payload.expected_revision === "number"
    ) {
      void execute(() =>
        changeCourseDeck(
          writeLease,
          accountId,
          courseId,
          storedDeckId,
          payload.expected_revision!,
          action,
        ),
      );
    }
  }
  const notices = (
    <>
      {references.error && (
        <Notice tone="error">
          {references.error}
          <Button onClick={references.retry}>重新读取课堂课件</Button>
        </Notice>
      )}
      {references.pending && (
        <Notice tone="warning">
          课堂课件选择尚未确认。
          <Button
            disabled={references.busy}
            onClick={() => void references.save([], true)}
          >
            重试原选择
          </Button>
        </Notice>
      )}
      {result ? (
        <LibraryResultNotice
          message={result.message}
          onView={
            result.classSessionId && onViewClass && !targetLocked
              ? () => onViewClass(result.classSessionId!)
              : undefined
          }
        />
      ) : null}
      {pendingBinding && session && !pending ? (
        <Notice tone="warning">
          <p>
            {zh
              ? `“${session.title}”的课件操作尚未确认：${
                  pendingBinding.deckId
                    ? (decks?.find(
                        (deck) => deck.deck_id === pendingBinding.deckId,
                      )?.title ?? pendingBinding.deckId)
                    : "移除课堂课件"
                }。请先重试原请求，再切换课堂或选用其他课件。`
              : `The original deck action for “${session.title}” is unconfirmed. Retry it before changing classrooms or selecting another deck.`}
          </p>
          <Button disabled={busy || !onSelect} onClick={recoverBinding}>
            {zh ? "重试原课件请求" : "Retry original deck request"}
          </Button>
        </Notice>
      ) : null}
      {savedUpload && !busy ? (
        <Notice tone="warning">
          {zh
            ? `上次${savedUpload.language === "en" ? "英文" : "中文"}上传尚未确认。请先核对结果；若未完成，重新选择原文件重试。`
            : "The previous upload is unconfirmed. Check its result, or select the original files to retry."}
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              let stillAvailable = false;
              void execute(
                async () => {
                  const value = await reconcileCourseDeckUpload(
                    writeLease,
                    accountId,
                    courseId,
                    update,
                    true,
                  );
                  if (!value.completed)
                    throw new StoredCommandConflictError(uploadPath);
                  stillAvailable = !!value.deck;
                },
                () => {
                  finishUpload();
                  if (!stillAvailable)
                    setResult({
                      message: zh
                        ? "上次上传结果已核对，请以课件库最新内容为准。"
                        : "The previous upload is settled. Check the current library contents.",
                    });
                },
              );
            }}
          >
            {zh ? "核对上次上传结果" : "Check previous upload"}
          </Button>
        </Notice>
      ) : null}
      {stored && !savedUpload && !pending && !busy ? (
        <Notice tone="warning">
          {zh
            ? "有一项课件操作尚未确认。请先恢复原操作，再切换课堂或执行其他操作。"
            : "A deck action is unconfirmed. Recover it before changing classrooms or making another change."}
          <Button disabled={busy} onClick={recoverStored}>
            {storedPath?.endsWith("/content")
              ? zh
                ? "恢复原页面保存"
                : "Recover original page save"
              : zh
                ? "重试原操作"
                : "Retry original operation"}
          </Button>
        </Notice>
      ) : null}
      {error ? (
        <Notice tone="error" announce>
          {error}
        </Notice>
      ) : null}
      {refreshFailed ? (
        <Notice tone="warning" announce>
          {zh
            ? "课件库列表刷新失败，已确认保存的课件不受影响。请刷新列表查看最新内容。"
            : "The library list could not refresh. Confirmed saves are unaffected. Refresh the list to see the latest content."}
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void refresh().catch(() => {})}
          >
            {zh ? "刷新课件库列表" : "Refresh library list"}
          </Button>
        </Notice>
      ) : null}
      {pending ? (
        <Notice tone="warning">
          <p>
            {zh
              ? "操作结果尚未确认，当前课堂和原请求已保留。请重试原操作。"
              : "The result is unconfirmed. The original classroom and request are retained."}
          </p>
          <Button disabled={busy} onClick={retryPending}>
            {zh ? "重试原操作" : "Retry original operation"}
          </Button>
        </Notice>
      ) : null}
      {unrecoverable ? (
        <Notice tone="warning">
          {zh
            ? "操作结果尚未确认，原请求恢复记录不可用，已停止重发。请先核对原课堂或课件库的结果。"
            : "The result is unconfirmed and its original recovery record is unavailable. Resending is blocked; check the original classroom or library."}
        </Notice>
      ) : null}
    </>
  );
  if (opened)
    return (
      <CourseDeckPreparation
        accountId={accountId}
        courseId={courseId}
        deckId={opened}
        readOnly={previewOnly}
        attachmentsOnly={attachmentsOnly || attachmentRetry?.deckId === opened}
        initialAttachmentFiles={
          attachmentRetry?.deckId === opened ? attachmentRetry.files : undefined
        }
        initialUploadRecovery={
          attachmentRetry?.deckId === opened
            ? attachmentRetry.recovery
            : undefined
        }
        onDirty={setPreparationDirty}
        onTargetLockChange={setPreparationLocked}
        onBack={() => {
          setOpened(undefined);
          setAttachmentsOnly(false);
          setAttachmentRetry(undefined);
          void refresh().catch(() => {});
        }}
      />
    );
  if (uploadOpen)
    return (
      <section
        className={sharedStyles.library}
        aria-label={zh ? "课件上传" : "Deck upload"}
      >
        <header className={sharedStyles.editorHeading}>
          <Button variant="quiet" disabled={targetLocked} onClick={closeUpload}>
            {zh ? "返回课件库" : "Back to deck library"}
          </Button>
          <span className={styles.uploadState}>
            {busy
              ? zh
                ? "正在保存…"
                : "Saving…"
              : savedUpload || pending
                ? zh
                  ? "原上传尚未确认"
                  : "Upload unconfirmed"
                : files.length
                  ? zh
                    ? "已选文件，尚未保存"
                    : "Files selected, not saved"
                  : zh
                    ? "尚未选择文件"
                    : "No files selected"}
          </span>
        </header>
        {notices}
        <section
          className={styles.uploadCard}
          aria-labelledby="deck-upload-heading"
        >
          <div className={styles.uploadHeading}>
            <h2 id="deck-upload-heading" ref={uploadHeading} tabIndex={-1}>
              {update
                ? zh
                  ? "更新中英文课件"
                  : "Update language files"
                : zh
                  ? "上传课件"
                  : "Upload deck"}
            </h2>
            {update ? (
              <span className={styles.updateTitle}>
                {decks?.find((deck) => deck.deck_id === update)?.title}
              </span>
            ) : null}
          </div>
          <p>
            {zh
              ? "选择语言和文件，校验后保存到课程课件库。保存到库与选为课堂课件是两个操作。"
              : "Choose the language and files, then validate and save to the library. Selecting a classroom deck is a separate action."}
          </p>
          <div className={styles.uploadTools}>
            <label>
              {zh ? "课件语言" : "Deck language"}
              <select
                aria-label={zh ? "上传课件语言" : "Upload language"}
                value={uploadLanguage}
                disabled={busy || !!pending || !!savedUpload}
                onChange={(event) =>
                  setUploadLanguage(event.target.value as DeckLanguage)
                }
              >
                <option value="zh-CN">中文</option>
                <option value="en">English</option>
              </select>
            </label>
            <label>
              {zh ? "导入格式" : "Import format"}
              <select
                aria-label={zh ? "导入格式" : "Import format"}
                value={directoryUpload ? "folder" : "file"}
                disabled={busy || !!pending}
                onChange={(event) => {
                  if (
                    files.length &&
                    !window.confirm(
                      zh
                        ? "更换导入格式会清除已选文件，确认继续？"
                        : "Changing the format clears the selected files. Continue?",
                    )
                  )
                    return;
                  setDirectoryUpload(event.target.value === "folder");
                  setFiles([]);
                }}
              >
                <option value="file">HTML / ZIP</option>
                <option value="folder">
                  {zh ? "完整文件夹" : "Complete folder"}
                </option>
              </select>
            </label>
            <label className={styles.packageInput}>
              {zh ? "课件文件" : "Deck file"}
              <input
                key={String(directoryUpload)}
                ref={fileInput}
                aria-label={zh ? "选择课件包" : "Select deck package"}
                type="file"
                accept={
                  directoryUpload
                    ? undefined
                    : ".zip,.html,.htm,application/zip,text/html"
                }
                {...(directoryUpload
                  ? ({
                      webkitdirectory: "",
                      directory: "",
                    } as InputHTMLAttributes<HTMLInputElement>)
                  : {})}
                disabled={busy || !!pending}
                onChange={(event) => setFiles([...(event.target.files ?? [])])}
              />
            </label>
          </div>
          {files.length ? (
            <p className={styles.selectedFiles}>
              {zh
                ? `已选择 ${files.length} 个文件`
                : `${files.length} files selected`}
            </p>
          ) : null}
          {!update ? (
            <AttachmentFilePicker
              files={attachmentFiles}
              onChange={setAttachmentFiles}
              disabled={busy || !!pending}
            />
          ) : null}
          <footer className={sharedStyles.editorFooter}>
            <p className={styles.uploadHelp}>
              {zh
                ? "支持 HTML、ZIP 或完整文件夹，最多 128 MB。课件名称来自文件内容。"
                : "HTML, ZIP or a complete folder, up to 128 MB. The package supplies its title."}
            </p>
            <div className={sharedStyles.headingActions}>
              <Button
                variant="secondary"
                disabled={targetLocked}
                onClick={closeUpload}
              >
                {update
                  ? zh
                    ? "取消更新"
                    : "Cancel update"
                  : zh
                    ? "取消上传"
                    : "Cancel upload"}
              </Button>
              <Button
                disabled={!files.length || busy || !!pending}
                onClick={() =>
                  void upload().catch((e) => setError(deckFailure(e, zh)))
                }
              >
                {busy
                  ? zh
                    ? "正在保存…"
                    : "Saving…"
                  : zh
                    ? "校验并保存到课件库"
                    : "Validate and save to library"}
              </Button>
            </div>
          </footer>
        </section>
      </section>
    );
  return (
    <section
      className={sharedStyles.library}
      aria-label={zh ? "课程课件库" : "Course deck library"}
    >
      <header className={sharedStyles.heading}>
        <div>
          <h2 id="operator-selected-workspace-heading" tabIndex={-1}>
            {zh ? "课件库" : "Deck library"}
          </h2>
          <p className={sharedStyles.introduction}>
            {zh
              ? "管理课程资源，准备好后选为当前课堂课件。"
              : "Manage course resources, then select the current classroom deck."}
          </p>
        </div>
        <div className={sharedStyles.headingActions}>
          <Button
            variant="quiet"
            disabled={busy}
            onClick={() => void refresh().catch(() => {})}
          >
            {zh ? "刷新课件库" : "Refresh library"}
          </Button>
          <Button disabled={targetLocked} onClick={() => startUpload()}>
            {zh ? "上传课件" : "Upload deck"}
          </Button>
        </div>
      </header>
      <LibraryClassTarget
        session={session}
        blockedReason={blockedReason}
        onChangeClass={targetLocked ? undefined : onChangeClass}
      >
        {session && currentBinding?.state === "error" ? (
          <Button
            variant="quiet"
            disabled={targetLocked}
            onClick={() => setBindingReload((value) => value + 1)}
          >
            {zh ? "重新读取课堂课件" : "Reload classroom deck"}
          </Button>
        ) : null}
      </LibraryClassTarget>
      {notices}
      <div className={sharedStyles.toolbar}>
        <div className={sharedStyles.search}>
          <label htmlFor="course-deck-search">
            {zh ? "搜索课件" : "Search decks"}
          </label>
          <input
            id="course-deck-search"
            type="search"
            placeholder={zh ? "搜索课件名称" : "Search deck titles"}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <LibraryArchiveTabs
          archived={archived}
          onChange={setArchived}
          disabled={busy || !!pending}
          {...(decks
            ? {
                counts: [
                  decks.filter((deck) => !deck.archived).length,
                  decks.filter((deck) => deck.archived).length,
                ] as const,
              }
            : {})}
        />
        <span className={sharedStyles.spacer} />
        <span className={sharedStyles.count}>
          {zh
            ? `共 ${visibleDecks?.length ?? 0} 份课件`
            : `${visibleDecks?.length ?? 0} decks`}
        </span>
      </div>
      {archived ? (
        <p className={styles.archiveHelp}>
          {zh
            ? "已归档课件仅可预览；恢复后可继续选用。已有课堂引用保留。"
            : "Archived decks are read-only. Restore them to select them again; existing classroom references remain."}
        </p>
      ) : null}
      {!decks && !error ? (
        <p role="status">{zh ? "正在读取课件库…" : "Loading decks…"}</p>
      ) : !decks ? null : !visibleDecks?.length ? (
        <p className={sharedStyles.empty}>
          {zh ? "没有符合当前条件的课件。" : "No decks match these filters."}
        </p>
      ) : (
        <ul className={sharedStyles.list}>
          {visibleDecks.map((deck) => (
            <li className={sharedStyles.row} key={deck.deck_id}>
              <span className={sharedStyles.resourceIcon} aria-hidden="true">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                >
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                  <path d="M3 9h18M9 9v11" />
                </svg>
              </span>
              <div className={sharedStyles.info}>
                <h3 className={sharedStyles.resourceTitle}>{deck.title}</h3>
                <p className={sharedStyles.meta}>
                  {zh ? "版本" : "Revision"} {deck.revision} ·{" "}
                  {(deck.languages ?? [deck.primary_language ?? "zh-CN"])
                    .map(deckLanguageLabel)
                    .join(" / ")}
                  {deck.archived ? (zh ? " · 已归档" : " · Archived") : ""}
                </p>
                <p className={sharedStyles.references}>
                  {deck.used_in_sessions
                    ? deck.used_in_sessions.length
                      ? `${zh ? "引用课堂：" : "Used by: "}${deck.used_in_sessions
                          .map(
                            (reference) =>
                              `${reference.title}${
                                reference.class_session_id ===
                                session?.class_session_id
                                  ? zh
                                    ? " · 当前课堂"
                                    : " · Current class"
                                  : ""
                              }`,
                          )
                          .join("、")}`
                      : zh
                        ? "尚未被课堂选用"
                        : "Not selected by a classroom"
                    : zh
                      ? "引用状态待确认，请刷新课件库。"
                      : "Usage unavailable. Refresh the library."}
                </p>
              </div>
              <div className={sharedStyles.actions}>
                {deck.archived ? (
                  <Button
                    variant="quiet"
                    disabled={targetLocked}
                    onClick={() => {
                      setPreviewOnly(true);
                      setAttachmentsOnly(false);
                      setOpened(deck.deck_id);
                    }}
                  >
                    {zh ? "查看课件" : "View deck"}
                  </Button>
                ) : null}
                {!deck.archived ? (
                  <>
                    <Button
                      variant="quiet"
                      disabled={targetLocked}
                      onClick={() => {
                        setPreviewOnly(false);
                        setAttachmentsOnly(false);
                        setOpened(deck.deck_id);
                      }}
                    >
                      {zh ? "编辑" : "Edit"}
                    </Button>
                    <Button
                      variant={
                        references.data?.deck_ids.includes(deck.deck_id)
                          ? "secondary"
                          : "primary"
                      }
                      disabled={
                        targetLocked ||
                        selectionDisabled ||
                        !references.data ||
                        (!references.data.deck_ids.includes(deck.deck_id) &&
                          (!session || !!blockedReason))
                      }
                      onClick={() => void applyDeck(deck)}
                    >
                      {references.data?.deck_ids.includes(deck.deck_id)
                        ? zh
                          ? "已加入本节课"
                          : "Added to class"
                        : zh
                          ? "加入本节课"
                          : "Add to class"}
                    </Button>
                  </>
                ) : null}
                {!deck.archived ? (
                  <Button
                    variant="secondary"
                    disabled={targetLocked}
                    onClick={() => {
                      setPreviewOnly(false);
                      setAttachmentsOnly(true);
                      setOpened(deck.deck_id);
                    }}
                  >
                    {zh ? "添加附件" : "Add attachments"}
                  </Button>
                ) : null}
                {!deck.archived ? (
                  <Button
                    variant="quiet"
                    disabled={targetLocked}
                    onClick={() => startUpload(deck)}
                  >
                    {zh ? "更新中英文课件" : "Update language files"}
                  </Button>
                ) : null}
                <Button
                  variant="quiet"
                  disabled={targetLocked}
                  onClick={() => {
                    const action = deck.archived ? "restore" : "archive";
                    if (libraryLifecycleConfirmation(action, deck.title, zh))
                      void execute(() =>
                        changeCourseDeck(
                          writeLease,
                          accountId,
                          courseId,
                          deck.deck_id,
                          deck.revision,
                          action,
                        ),
                      );
                  }}
                >
                  {deck.archived
                    ? zh
                      ? "恢复未归档"
                      : "Restore to unarchived"
                    : zh
                      ? "归档"
                      : "Archive"}
                </Button>
                {deck.archived ? (
                  <Button
                    variant="destructive"
                    disabled={
                      targetLocked ||
                      !deck.used_in_sessions ||
                      deck.used_in_sessions.length > 0
                    }
                    title={
                      deck.used_in_sessions?.length
                        ? zh
                          ? "仍被课堂引用，请先移除引用"
                          : "Remove classroom references first"
                        : !deck.used_in_sessions
                          ? zh
                            ? "引用状态待确认"
                            : "Usage is unconfirmed"
                          : undefined
                    }
                    onClick={() => {
                      if (
                        libraryLifecycleConfirmation("delete", deck.title, zh)
                      )
                        void execute(() =>
                          changeCourseDeck(
                            writeLease,
                            accountId,
                            courseId,
                            deck.deck_id,
                            deck.revision,
                            "delete",
                          ),
                        );
                    }}
                  >
                    {zh ? "删除" : "Delete"}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CourseDeckPreparation({
  accountId,
  courseId,
  deckId,
  onBack,
  onDirty,
  onTargetLockChange,
  readOnly = false,
  attachmentsOnly = false,
  initialAttachmentFiles,
  initialUploadRecovery,
}: {
  accountId: string;
  courseId: string;
  deckId: string;
  initialAttachmentFiles?: readonly File[] | undefined;
  initialUploadRecovery?: AttachmentUploadRecovery | undefined;
  readOnly?: boolean;
  attachmentsOnly?: boolean;
  onBack: () => void;
  onDirty?: ((dirty: boolean) => void) | undefined;
  onTargetLockChange?: ((locked: boolean) => void) | undefined;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  const [storedDetail, setDetail] = useState<CourseDeckDetail>();
  const [languageChoice, setLanguageChoice] = useState<
    DeckLanguage | undefined
  >(() => readPendingPage(accountId, courseId, deckId)?.language);
  const language =
    languageChoice ?? storedDetail?.deck.primary_language ?? "zh-CN";
  const detail = storedDetail
    ? {
        ...storedDetail,
        deck: deckLanguageContent(storedDetail.deck, language),
        notes:
          language === (storedDetail.deck.primary_language ?? "zh-CN")
            ? storedDetail.notes
            : (storedDetail.variant_notes?.[language] ?? {}),
      }
    : undefined;
  const [slideId, setSlideId] = useState(
    () => readPendingPage(accountId, courseId, deckId)?.slide_id ?? "",
  );
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [attachmentDirty, setAttachmentDirty] = useState(false),
    [attachmentBusy, setAttachmentBusy] = useState(false),
    [pageBusy, setPageBusy] = useState(false);
  const [contentKey, setContentKey] = useState(0);
  useEffect(() => {
    onDirty?.(dirty || attachmentDirty);
    return () => onDirty?.(false);
  }, [dirty, attachmentDirty, onDirty]);
  useEffect(() => {
    onTargetLockChange?.(attachmentBusy || pageBusy);
    return () => onTargetLockChange?.(false);
  }, [attachmentBusy, pageBusy, onTargetLockChange]);
  const alive = useRef(true);
  const refresh = useCallback(async () => {
    const result = await loadCourseDeck(courseId, deckId);
    if (alive.current) {
      setDetail(result);
      setSlideId((id) =>
        result.deck.package.slides.some((s) => s.id === id)
          ? id
          : result.deck.package.slides[0]!.id,
      );
    }
  }, [courseId, deckId]);
  useEffect(() => {
    alive.current = true;
    void refresh().catch((e) => setError(deckFailure(e, zh)));
    return () => {
      alive.current = false;
    };
  }, [refresh, zh]);
  useEffect(() => {
    if (!dirty) return;
    const prevent = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty]);
  const assetLoader = useCallback(
    async (
      _deck: string,
      asset: string,
      signal: AbortSignal,
      onProgress: () => void,
    ) => {
      if (!detail) throw new Error("Deck unavailable");
      onProgress();
      const blob = await loadCourseDeckAsset(
        courseId,
        deckId,
        detail.deck.version_id,
        asset,
        signal,
      );
      onProgress();
      return blob;
    },
    [courseId, deckId, detail?.deck.version_id],
  );
  const slide = detail?.deck.package.slides.find((s) => s.id === slideId);
  const state: TeachingConsolePublicState | undefined =
    detail && slide
      ? {
          class_session_id: deckId,
          revision: detail.deck.revision,
          mode: "slides",
          deck_id: deckId,
          activity_kind: null,
          activity_id: null,
          activity: null,
          deck: {
            deck_id: deckId,
            package: detail.deck.package,
            slide_id: slide.id,
            step,
          },
        }
      : undefined;
  const canLeave = () =>
    !readPendingPage(accountId, courseId, deckId) &&
    !attachmentBusy &&
    !pageBusy &&
    (!(dirty || attachmentDirty) ||
      window.confirm(
        zh
          ? "仍有未保存内容，确认放弃并离开？"
          : "Discard unsaved changes and leave?",
      ));
  return (
    <section
      className={styles.library}
      data-attachments-workspace={attachmentsOnly || undefined}
    >
      <header className={styles.heading}>
        <Button
          variant="secondary"
          onClick={() => {
            if (canLeave()) onBack();
          }}
        >
          {zh ? "返回课件库" : "Back to library"}
        </Button>
        <h2>
          {attachmentsOnly
            ? zh
              ? "课件附件"
              : "Deck attachments"
            : detail?.deck.package.title ?? (zh ? "课件备课工作区" : "Deck preparation")}
        </h2>
        {!attachmentsOnly &&
        storedDetail &&
        deckLanguages(storedDetail.deck).length > 1 ? (
          <label>
            {zh ? "编辑语言" : "Edit language"}
            <select
              aria-label={zh ? "编辑课件语言" : "Edit deck language"}
              value={language}
              disabled={dirty}
              onChange={(event) => {
                setLanguageChoice(event.target.value as DeckLanguage);
                setContentKey((value) => value + 1);
              }}
            >
              {deckLanguages(storedDetail.deck).map((value) => (
                <option key={value} value={value}>
                  {deckLanguageLabel(value)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </header>
      {error ? (
        <Notice tone="error">
          {error}
          <Button
            onClick={() =>
              void refresh().catch((e) => setError(deckFailure(e, zh)))
            }
          >
            {zh ? "重新读取" : "Reload"}
          </Button>
        </Notice>
      ) : null}
      {attachmentsOnly ? (
        <div className={styles.currentDeck}>
          <span>{zh ? "当前课件：" : "Current deck: "}</span>
          <strong>
            {storedDetail?.deck.package.title ??
              (error ? (zh ? "读取失败" : "Unavailable") : (zh ? "正在读取…" : "Loading…"))}
          </strong>
        </div>
      ) : detail && state && slide ? (
        <DeckPreparationBrowser
          state={state}
          versionId={detail.deck.version_id}
          assetLoader={assetLoader}
          dirty={dirty}
          onPosition={(id, nextStep) => {
            if (id !== slideId && !canLeave()) return false;
            if (id !== slideId) setDirty(false);
            setSlideId(id);
            setStep(nextStep);
            return true;
          }}
          notes={
            readOnly ? (
              <p>
                {detail.deck.pages.find((p) => p.slide_id === slideId)
                  ?.summary ?? ""}
              </p>
            ) : (
              <DeckPageContentEditor
                key={`${deckId}:${slideId}:${contentKey}`}
                accountId={accountId}
                courseId={courseId}
                detail={detail}
                language={language}
                slideId={slideId}
                onDirty={setDirty}
                onTargetLockChange={setPageBusy}
                onSaved={async () => {
                  await refresh();
                  setContentKey((k) => k + 1);
                }}
              />
            )
          }
        />
      ) : !error ? (
        <p role="status">{zh ? "正在读取课件…" : "Loading deck…"}</p>
      ) : null}
      {detail && (attachmentsOnly || readOnly || initialUploadRecovery) && (
        <ClassroomMaterials
          key={deckId}
          source={{ kind: "deck", accountId, courseId, deckId }}
          allowUpload={!readOnly}
          showHint={!attachmentsOnly}
          disabled={pageBusy}
          onDirtyChange={setAttachmentDirty}
          onBusyChange={setAttachmentBusy}
          {...(initialUploadRecovery ? { initialUploadRecovery } : {})}
          {...(initialAttachmentFiles
            ? { initialFiles: initialAttachmentFiles }
            : {})}
        />
      )}
    </section>
  );
}

export function DeckPageContentEditor({
  accountId,
  courseId,
  detail,
  language,
  slideId,
  onDirty,
  onTargetLockChange,
  onSaved,
}: {
  accountId: string;
  courseId: string;
  detail: CourseDeckDetail;
  language?: DeckLanguage;
  slideId: string;
  onDirty: (dirty: boolean) => void;
  onTargetLockChange?: ((locked: boolean) => void) | undefined;
  onSaved: () => Promise<void>;
}) {
  const writeLease = useSessionWriteLease();

  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  // A pending save belongs to the deck command slot, not the currently
  // displayed page. A new version may have removed that page entirely.
  const restored = useRef(
    readPendingPage(accountId, courseId, detail.deck.deck_id),
  );
  const targetSlideId = restored.current?.slide_id ?? slideId;
  const original = {
    notes: detail.notes[targetSlideId] ?? "",
    summary:
      detail.deck.pages.find((p) => p.slide_id === targetSlideId)?.summary ??
      "",
  };
  const [text, setText] = useState(() =>
    restored.current
      ? { notes: restored.current.notes, summary: restored.current.summary }
      : original,
  );
  const [revision, setRevision] = useState(
    restored.current?.expected_revision ?? detail.deck.revision,
  );
  const [busy, setBusy] = useState(false),
    [unknown, setUnknown] = useState(!!restored.current),
    [conflict, setConflict] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false);
  const dirty =
    text.notes !== original.notes || text.summary !== original.summary;
  const targetAvailable = detail.deck.package.slides.some(
    (slide) => slide.id === targetSlideId,
  );
  useEffect(() => {
    onDirty(dirty || busy || unknown);
    return () => onDirty(false);
  }, [dirty, busy, unknown, onDirty]);
  useEffect(() => {
    onTargetLockChange?.(busy || unknown);
    return () => onTargetLockChange?.(false);
  }, [busy, unknown, onTargetLockChange]);
  async function save() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await saveCourseDeckPage(
        writeLease,
        accountId,
        courseId,
        detail.deck.deck_id,
        {
          expected_revision: revision,
          slide_id: targetSlideId,
          ...((restored.current?.language ?? language)
            ? { language: restored.current?.language ?? language }
            : {}),
          ...text,
        },
        unknown,
      );
      setUnknown(false);
      setConflict(false);
      await onSaved().catch(() =>
        setError(
          zh
            ? "本页已保存，但重新读取失败。返回课件库后重新打开即可读取。"
            : "Page saved, but refresh failed. Reopen this deck from the library.",
        ),
      );
    } catch (e) {
      setError(deckFailure(e, zh));
      if (e instanceof RecoveryStorageUnavailableError) return;
      setUnknown(
        !(
          e instanceof ApiClientError &&
          e.status >= 400 &&
          e.status < 500 &&
          ![401, 403].includes(e.status)
        ),
      );
      setConflict(e instanceof ApiClientError && e.status === 409);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className={styles.fields}>
      {targetSlideId !== slideId ? (
        <Notice tone="info">
          {zh
            ? `正在恢复原页面 ${targetSlideId} 的保存。下方保留原备注与摘要；服务端确认结果后再编辑当前页。`
            : `Recovering the save for page ${targetSlideId}. The original notes and summary remain below until the server confirms the outcome.`}
        </Notice>
      ) : null}
      <label>
        {zh ? "教师备注 · 仅教师可见" : "Speaker notes · Teachers only"}
        <textarea
          maxLength={8000}
          rows={5}
          aria-label={
            zh ? "教师备注 · 仅教师可见" : "Speaker notes · Teachers only"
          }
          value={text.notes}
          disabled={busy || unknown || detail.archived || !targetAvailable}
          onChange={(e) => setText({ ...text, notes: e.target.value })}
        />
      </label>
      <details className={styles.summary}>
        <summary>
          {zh
            ? "中文摘要 · 师生可见"
            : "Chinese summary · Shared with students"}
          {!original.summary ? (zh ? " · 待补写" : " · Missing") : ""}
        </summary>
        <div>
          <label>
            {zh ? "本页中文摘要" : "Summary for this page"}
            <textarea
              maxLength={8000}
              rows={5}
              aria-label={zh ? "本页中文摘要" : "Summary for this page"}
              value={text.summary}
              disabled={busy || unknown || detail.archived || !targetAvailable}
              onChange={(e) => setText({ ...text, summary: e.target.value })}
            />
          </label>
        </div>
      </details>
      <Button
        disabled={
          busy ||
          (!unknown &&
            (detail.archived || !targetAvailable || conflict || !dirty))
        }
        onClick={() => void save()}
      >
        {unknown
          ? zh
            ? "重试原保存"
            : "Retry original save"
          : zh
            ? "保存本页备注和摘要"
            : "Save page notes and summary"}
      </Button>
      {dirty ? (
        <p role="status">{zh ? "本页有未保存内容" : "Unsaved page changes"}</p>
      ) : null}
      {detail.archived ? (
        <p>{zh ? "已归档课件只读。" : "Archived deck is read-only."}</p>
      ) : null}
      {error ? (
        <Notice tone="error" announce>
          {error}
        </Notice>
      ) : null}
      {conflict && targetAvailable && !detail.archived ? (
        <Button
          onClick={async () => {
            try {
              const canonicalLatest = await loadCourseDeck(
                courseId,
                detail.deck.deck_id,
              );
              const targetLanguage =
                restored.current?.language ??
                language ??
                canonicalLatest.deck.primary_language ??
                "zh-CN";
              const latest = {
                ...canonicalLatest,
                deck: deckLanguageContent(canonicalLatest.deck, targetLanguage),
                notes:
                  targetLanguage ===
                  (canonicalLatest.deck.primary_language ?? "zh-CN")
                    ? canonicalLatest.notes
                    : (canonicalLatest.variant_notes?.[targetLanguage] ?? {}),
              };
              if (
                window.confirm(
                  zh
                    ? `最新备注：${latest.notes[targetSlideId] ?? ""}\n最新摘要：${latest.deck.pages.find((p) => p.slide_id === targetSlideId)?.summary ?? ""}\n确认保留你的内容并以最新版本重试？`
                    : "Review the latest version. Keep your draft and retry against that revision?",
                )
              ) {
                setRevision(latest.deck.revision);
                setConflict(false);
              }
            } catch (e) {
              setError(deckFailure(e, zh));
            }
          }}
        >
          {zh ? "核对最新内容，保留草稿" : "Review latest and keep draft"}
        </Button>
      ) : null}
    </div>
  );
}
