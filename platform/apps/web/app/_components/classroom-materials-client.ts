"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as api from "@classroom-tool/api-client";
import { readOwnedQuiz, quizClientOptions } from "../../lib/quiz/client";
import { subscribeAnonymousInvalidation } from "../../lib/anonymous/session-vault";
import { subscribeSessionBoundary } from "./auth/session-boundary";
import {
  assertSessionWriteLease,
  type SessionWriteLease,
} from "./auth/write-lease";
import {
  readStoredIdempotentCommands,
  runStoredIdempotentCommand,
  StoredCommandConflictError,
  RecoveryStorageUnavailableError,
  type StoredIdempotentCommand,
} from "./auth/session-client";
import { useSessionWriteLease } from "./auth/use-write-lease";

export type MaterialsSource =
  | { kind: "deck"; accountId: string; courseId: string; deckId: string }
  | {
      kind: "class";
      accountId: string;
      courseId: string;
      classId: string;
      student?: boolean;
      canPresent?: boolean;
    }
  | {
      kind: "history";
      accountId: string;
      courseId: string;
      historyId: string;
      teacher?: boolean;
    }
  | {
      kind: "display";
      classId: string;
      grant: string;
      options?: api.ApiClientOptions;
      onDenied?: () => void;
    };
export type MaterialsData = api.CourseAttachmentList &
  Partial<Omit<api.ClassroomAttachmentsSnapshot, "attachments">>;
export const ATTACHMENT_ACCEPT =
  ".pdf,.png,.jpg,.jpeg,.webp,.gif,.mp4,.webm,.csv,.md";
export const ATTACHMENT_MAX_BYTES = 128 * 1024 * 1024;
const changeEvent = "pulse-classroom-materials-changed";
type MaterialsChange = { owner: string; data: MaterialsData };
export function materialsChanged(change?: MaterialsChange) {
  window.dispatchEvent(
    change
      ? new CustomEvent(changeEvent, { detail: change })
      : new Event(changeEvent),
  );
}
export type MaterialsSnapshotAccept = (next: MaterialsData) => boolean;
type MaterialsReadTicket = { owner: string; generation: number };

/** A mounted read scope never rolls back a committed command or adopts another scope's reply. */
export class MaterialsSnapshotOwner {
  private generation = 0;
  private revision = -1;
  private closed = false;
  constructor(
    readonly owner: string,
    private readonly apply: (next: MaterialsData) => void,
  ) {}
  beginRead(): MaterialsReadTicket {
    return { owner: this.owner, generation: this.generation };
  }
  ownsRead(ticket: MaterialsReadTicket): boolean {
    return (
      !this.closed &&
      ticket.owner === this.owner &&
      ticket.generation === this.generation
    );
  }
  accept(
    owner: string,
    next: MaterialsData,
    read?: MaterialsReadTicket,
  ): boolean {
    if (this.closed || owner !== this.owner || (read && !this.ownsRead(read)))
      return false;
    if (next.revision !== undefined && next.revision < this.revision)
      return false;
    // A command result is already durable; older reads cannot resurrect its prior projection.
    if (!read) this.generation += 1;
    this.revision = next.revision ?? this.revision;
    this.apply(next);
    return true;
  }
  invalidateReads() {
    this.generation += 1;
  }
  close() {
    this.closed = true;
    this.invalidateReads();
  }
}
export function materialsSourceKey(
  source: MaterialsSource | undefined,
): string {
  if (!source) return "none";
  if (source.kind === "display")
    return `${source.kind}:${source.classId}:${source.grant}`;
  return `${source.kind}:${source.accountId}:${source.courseId}:${source.kind === "deck" ? source.deckId : source.kind === "class" ? `${source.classId}:${!!source.student}` : `${source.historyId}:${!!source.teacher}`}`;
}
async function readMaterials(
  source: MaterialsSource,
  signal: AbortSignal,
): Promise<MaterialsData> {
  if (source.kind === "display")
    return api.loadDisplayAttachments(source.classId, source.grant, {
      ...source.options,
      signal,
    });
  return readOwnedQuiz(source.accountId, signal, async (options) => {
    if (source.kind === "deck")
      return api.loadCourseAttachments(source.courseId, source.deckId, options);
    if (source.kind === "class")
      return source.student
        ? api.loadStudentClassroomAttachments(
            source.courseId,
            source.classId,
            options,
          )
        : api.loadClassroomAttachments(
            source.courseId,
            source.classId,
            options,
          );
    if (!source.teacher)
      return api.loadStudentHistoryAttachments(
        source.courseId,
        source.historyId,
        options,
      );
    const history = await api.getHistoryManagement(
      source.courseId,
      source.historyId,
      options,
    );
    if (!history.source_class_id) return { attachments: [] };
    return api.loadClassroomAttachments(
      source.courseId,
      history.source_class_id,
      options,
    );
  });
}
export function useMaterialsSnapshot(source: MaterialsSource | undefined) {
  const [data, setData] = useState<MaterialsData>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const sourceRef = useRef(source);
  sourceRef.current = source;
  const key = materialsSourceKey(source);
  const [dataOwner, setDataOwner] = useState(key);
  const refreshRef = useRef<() => Promise<void>>(async () => {});
  const acceptRef = useRef<(owner: string, next: MaterialsData) => boolean>(
    () => false,
  );
  useEffect(() => {
    const current = sourceRef.current;
    const abort = new AbortController();
    let reading = false,
      again = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const snapshots = new MaterialsSnapshotOwner(key, (next) => {
      setData(next);
      setDataOwner(key);
      setError(false);
    });
    acceptRef.current = (owner, next) =>
      !abort.signal.aborted && snapshots.accept(owner, next);
    setData(undefined);
    setDataOwner(key);
    setError(false);
    const clear = () => {
      abort.abort();
      snapshots.close();
      setData(undefined);
      setError(true);
      clearTimeout(timer);
    };
    const privateSession = current && current.kind !== "display";
    const remove = privateSession ? subscribeSessionBoundary(clear) : () => {},
      cross = privateSession ? subscribeAnonymousInvalidation(clear) : () => {};
    const refresh = async () => {
      if (!current || abort.signal.aborted) return;
      if (reading) {
        again = true;
        return;
      }
      reading = true;
      clearTimeout(timer);
      const ticket = snapshots.beginRead();
      try {
        const next = await readMaterials(current, abort.signal);
        if (!abort.signal.aborted) snapshots.accept(key, next, ticket);
      } catch (failure) {
        const denial =
          failure instanceof api.ApiClientError &&
          [401, 403, 404].includes(failure.status);
        if (!abort.signal.aborted && (denial || snapshots.ownsRead(ticket))) {
          snapshots.invalidateReads();
          setData(undefined);
          setError(true);
          if (
            current.kind === "display" &&
            failure instanceof api.ApiClientError &&
            [401, 403, 404].includes(failure.status)
          ) {
            clear();
            current.onDenied?.();
          }
        }
      } finally {
        reading = false;
        if (!abort.signal.aborted) {
          timer = setTimeout(() => void refresh(), again ? 0 : 2000);
          again = false;
        }
      }
    };
    refreshRef.current = refresh;
    const changed = (event: Event) => {
      const change = (event as CustomEvent<MaterialsChange | undefined>).detail;
      if (change) acceptRef.current(change.owner, change.data);
      void refresh();
    };
    window.addEventListener(changeEvent, changed);
    void refresh();
    return () => {
      abort.abort();
      snapshots.close();
      clearTimeout(timer);
      remove();
      cross();
      window.removeEventListener(changeEvent, changed);
      refreshRef.current = async () => {};
      acceptRef.current = () => false;
    };
  }, [key, retry]);
  const refresh = useCallback(() => refreshRef.current(), []);
  const accept = useCallback(
    (next: MaterialsData) => acceptRef.current(key, next),
    [key],
  );
  return {
    data: dataOwner === key ? data : undefined,
    error: dataOwner === key && error,
    refresh,
    accept,
    retry: () => setRetry((value) => value + 1),
  };
}
export function materialFailure(error: unknown): string {
  if (
    error instanceof StoredCommandConflictError ||
    error instanceof RecoveryStorageUnavailableError
  )
    return "原操作恢复记录不可用或会话已改变，已停止重发。请核对原课堂资料状态后恢复原记录。";
  if (error instanceof api.ApiClientError) {
    if (error.code === "attachment_in_use")
      return "该附件仍在课堂大屏展示。请先结束所有课堂中该附件的展示，再删除。";
    if (error.code === "attachment_limit_reached")
      return "每份课件最多 20 个附件，请先删除不再需要的附件。";
    if (error.status === 409) return "资料状态已改变，请核对最新列表后重试。";
    if ([401, 403, 404].includes(error.status))
      return "资料不可访问，可能已撤回或权限已改变。";
    if (error.status === 413) return "文件超过 128 MB，请选择较小的文件。";
    if (error.code === "attachment_limit_exceeded")
      return "每份课件最多 20 个附件，请先删除不再需要的附件。";
    if ([400, 415, 422].includes(error.status))
      return "文件格式或内容无法识别，请选择 PDF、图片、MP4 / WebM、CSV 或 MD。";
  }
  return "操作尚未确认，请重试原操作。";
}
export function validateAttachmentFiles(
  files: readonly File[],
  existing = 0,
): string | undefined {
  if (files.length + existing > 20) return "每份课件最多 20 个附件。";
  if (files.some((file) => file.size > ATTACHMENT_MAX_BYTES))
    return "单个附件不能超过 128 MB。";
  if (
    files.some(
      (file) =>
        !/\.(pdf|png|jpe?g|webp|gif|mp4|webm|csv|md)$/iu.test(file.name),
    )
  )
    return "支持 PDF、图片、MP4 / WebM、CSV 和 MD 文件。";
  if (files.some((file) => !file.size)) return "不能上传空文件。";
}
export function pendingAttachmentUploads(
  accountId: string,
  courseId: string,
  deckId: string,
) {
  return readStoredIdempotentCommands(
    `classroom-attachment-upload:${accountId}:${courseId}:${deckId}:`,
  )
    .filter((record) => record.ownerAccount === accountId)
    .map((record) => record.payload as { filename?: string; size?: number })
    .filter(
      (payload): payload is { filename: string; size: number } =>
        typeof payload?.filename === "string" &&
        typeof payload.size === "number",
    );
}
export type AttachmentUploadRecovery = Map<string, StoredIdempotentCommand>;
export async function uploadAttachmentFiles(
  lease: SessionWriteLease | undefined,
  accountId: string,
  courseId: string,
  deckId: string,
  files: readonly File[],
  onSaved?: (file: File) => void,
  recovery?: AttachmentUploadRecovery,
) {
  assertSessionWriteLease(lease, accountId);
  const validation = validateAttachmentFiles(files);
  if (validation) throw new Error(validation);
  for (const file of files) {
    assertSessionWriteLease(lease, accountId);
    const digest = Array.from(
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
      ),
      (value) => value.toString(16).padStart(2, "0"),
    ).join("");
    const payload = { filename: file.name, size: file.size, sha256: digest };
    const storageKey = `classroom-attachment-upload:${accountId}:${courseId}:${deckId}:${digest}:${encodeURIComponent(file.name)}`;
    const original = recovery?.get(storageKey);
    const retained = readStoredIdempotentCommands(storageKey).find(
      (record) => record.storageKey === storageKey,
    );
    if (
      original &&
      (!retained ||
        retained.idempotencyKey !== original.idempotencyKey ||
        retained.ownerAccount !== original.ownerAccount ||
        retained.leaseId !== original.leaseId ||
        JSON.stringify(retained.payload) !== JSON.stringify(original.payload))
    )
      throw new RecoveryStorageUnavailableError(storageKey);
    try {
      await runStoredIdempotentCommand(
        lease,
        storageKey,
        payload,
        (csrf, key) => {
          const record = readStoredIdempotentCommands(storageKey).find(
            (candidate) => candidate.storageKey === storageKey,
          );
          if (!record) throw new RecoveryStorageUnavailableError(storageKey);
          recovery?.set(storageKey, record);
          return api.uploadCourseAttachment(
            courseId,
            deckId,
            file.name,
            file,
            csrf,
            key,
            quizClientOptions,
          );
        },
        () => api.loadCourseAttachments(courseId, deckId, quizClientOptions),
        {
          requireRecoveryStorage: true,
          ...(original ? { requireExistingRecord: true } : {}),
        },
      );
    } catch (failure) {
      if (
        failure instanceof api.ApiClientError &&
        failure.status >= 400 &&
        failure.status < 500 &&
        ![401, 403].includes(failure.status)
      )
        recovery?.delete(storageKey);
      throw failure;
    }
    recovery?.delete(storageKey);
    onSaved?.(file);
    materialsChanged();
  }
}
export async function materialFile(
  source: MaterialsSource,
  attachment: api.CourseAttachment,
  signal: AbortSignal,
): Promise<Blob> {
  if (source.kind === "display")
    return api.loadDisplayAttachmentFile(
      source.classId,
      attachment.attachment_id,
      source.grant,
      { ...source.options, signal },
    );
  return readOwnedQuiz(source.accountId, signal, (options) => {
    if (source.kind === "history" && !source.teacher)
      return api.loadStudentHistoryAttachmentFile(
        source.courseId,
        source.historyId,
        attachment.attachment_id,
        options,
      );
    if (source.kind === "class" && source.student)
      return api.loadStudentClassroomAttachmentFile(
        source.courseId,
        source.classId,
        attachment.attachment_id,
        options,
      );
    return api.loadOperatorAttachmentFile(
      source.courseId,
      attachment.deck_id,
      attachment.attachment_id,
      options,
    );
  });
}
export type MaterialsCommand =
  | { kind: "class"; body: api.ClassroomAttachmentCommand }
  | { kind: "delete"; attachment: api.CourseAttachment };
export function useMaterialsCommand(
  source: MaterialsSource,
  refresh: () => Promise<void>,
  accept: MaterialsSnapshotAccept,
) {
  const lease = useSessionWriteLease();
  const key = `classroom-materials:${materialsSourceKey(source)}`;
  const owned = source.kind !== "display" ? source.accountId : undefined;
  const readPending = () =>
    readStoredIdempotentCommands(key).find(
      (record) => record.storageKey === key && record.ownerAccount === owned,
    );
  const [pending, setPending] = useState<MaterialsCommand | undefined>(
    () => readPending()?.payload as MaterialsCommand | undefined,
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false),
    alive = useRef(true),
    scope = useRef(key);
  scope.current = key;
  useEffect(() => {
    alive.current = true;
    setBusy(lock.current);
    setError("");
    setPending(readPending()?.payload as MaterialsCommand | undefined);
    return () => {
      alive.current = false;
    };
  }, [key]);
  const execute = async (command: MaterialsCommand) => {
    if (lock.current || source.kind === "display") return;
    const commandScope = key;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      assertSessionWriteLease(lease, source.accountId);
      const result = await runStoredIdempotentCommand<MaterialsData>(
        lease,
        key,
        command,
        async (csrf, idempotencyKey) => {
          if (command.kind === "delete")
            return api.deleteCourseAttachment(
              source.courseId,
              command.attachment.deck_id,
              command.attachment.attachment_id,
              command.attachment.revision,
              csrf,
              idempotencyKey,
              quizClientOptions,
            );
          if (source.kind !== "class" || source.student)
            throw new Error("classroom-required");
          return api.controlClassroomAttachment(
            source.courseId,
            source.classId,
            command.body,
            csrf,
            idempotencyKey,
            quizClientOptions,
          );
        },
        refresh,
        {
          requireRecoveryStorage: true,
          ...(pending ? { requireExistingRecord: true } : {}),
        },
      );
      if (alive.current && scope.current === commandScope) {
        assertSessionWriteLease(lease, source.accountId);
        accept(result);
        setPending(undefined);
        materialsChanged({ owner: materialsSourceKey(source), data: result });
      } else materialsChanged();
      await refresh();
      return result;
    } catch (failure) {
      if (alive.current && scope.current === commandScope) {
        setPending(readPending()?.payload as MaterialsCommand | undefined);
        setError(materialFailure(failure));
      }
      await refresh();
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  };
  return {
    execute,
    pending,
    busy,
    error,
    retry: () => pending && execute(pending),
  };
}

export function useClassroomDeckReferences(
  accountId: string,
  courseId: string,
  classId: string,
  version: number,
  onChanged?: () => Promise<void>,
) {
  const lease = useSessionWriteLease();
  const [data, setData] = useState<api.ClassroomDeckReferences>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const key = `classroom-deck-references:${accountId}:${courseId}:${classId}`;
  const [dataOwner, setDataOwner] = useState(key);
  const stored = () =>
    readStoredIdempotentCommands(key).find(
      (record) =>
        record.storageKey === key && record.ownerAccount === accountId,
    );
  const [pending, setPending] = useState<
    api.ClassroomDeckReferencesCommand | undefined
  >(() => stored()?.payload as api.ClassroomDeckReferencesCommand | undefined);
  const [retry, setRetry] = useState(0);
  const lock = useRef(false),
    owner = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    const abort = new AbortController();
    owner.current = abort;
    setData(undefined);
    setDataOwner(key);
    setBusy(lock.current);
    setError("");
    if (!classId) return () => abort.abort();
    setPending(
      stored()?.payload as api.ClassroomDeckReferencesCommand | undefined,
    );
    const remove = subscribeSessionBoundary(() => {
      abort.abort();
      setData(undefined);
    });
    void readOwnedQuiz(accountId, abort.signal, (options) =>
      api.loadClassroomDeckReferences(courseId, classId, options),
    )
      .then((next) => {
        if (!abort.signal.aborted) setData(next);
      })
      .catch((failure) => {
        if (!abort.signal.aborted) setError(materialFailure(failure));
      });
    return () => {
      abort.abort();
      remove();
    };
  }, [accountId, courseId, classId, version, retry]);
  const save = async (ids: string[], recover = false) => {
    if (lock.current || (!data && !pending)) return;
    const command =
      recover && pending
        ? pending
        : { expected_version: data!.version, deck_ids: ids };
    const commandOwner = owner.current;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      assertSessionWriteLease(lease, accountId);
      const next = await runStoredIdempotentCommand(
        lease,
        key,
        command,
        (csrf, commandKey) =>
          api.bindClassroomDeckReferences(
            courseId,
            classId,
            command,
            csrf,
            commandKey,
            quizClientOptions,
          ),
        () =>
          api.loadClassroomDeckReferences(courseId, classId, quizClientOptions),
        {
          requireRecoveryStorage: true,
          ...(recover ? { requireExistingRecord: true } : {}),
        },
      );
      if (
        commandOwner &&
        !commandOwner.signal.aborted &&
        commandOwner === owner.current
      ) {
        setPending(undefined);
        setData(next);
        await onChanged?.();
      }
      materialsChanged();
      return true;
    } catch (failure) {
      if (
        commandOwner &&
        !commandOwner.signal.aborted &&
        commandOwner === owner.current
      ) {
        setPending(
          stored()?.payload as api.ClassroomDeckReferencesCommand | undefined,
        );
        setError(materialFailure(failure));
        setRetry((value) => value + 1);
      }
      return false;
    } finally {
      lock.current = false;
      if (!owner.current?.signal.aborted) setBusy(false);
    }
  };
  return {
    data: dataOwner === key ? data : undefined,
    pending: dataOwner === key ? pending : undefined,
    busy,
    error: dataOwner === key ? error : "",
    save,
    retry: () => setRetry((value) => value + 1),
  };
}
