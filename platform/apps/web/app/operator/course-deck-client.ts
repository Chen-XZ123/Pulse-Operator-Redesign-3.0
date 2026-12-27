import { assertSessionWriteLease } from "../_components/auth/write-lease";
import type { SessionWriteLease } from "../_components/auth/write-lease";
import {
  ApiClientError,
  listCourseDecks,
  getCourseDeck,
  getClassDeck,
  createCourseDeck,
  getCourseDeckUploadReceipt,
  publishCourseDeck,
  archiveCourseDeck,
  restoreCourseDeck,
  deleteCourseDeck,
  editCourseDeckContent,
  bindClassDeck,
  getCourseDeckAsset,
} from "@classroom-tool/api-client";
export type {
  CourseDeckSummary,
  CourseDeckDetail,
} from "@classroom-tool/api-client";
import {
  runStoredIdempotentCommand,
  readStoredIdempotentCommands,
  StoredCommandConflictError,
  RecoveryStorageUnavailableError,
  type StoredIdempotentCommand,
} from "../_components/auth/session-client";
import { clientOptions } from "./operator-client";

export const courseDeckPath = (courseId: string) =>
  `/v1/operator/courses/${encodeURIComponent(courseId)}/decks`;
export const classDeckPath = (courseId: string, sessionId: string) =>
  `/v1/operator/courses/${encodeURIComponent(courseId)}/class-sessions/${encodeURIComponent(sessionId)}/deck`;
const commandKey = (accountId: string, path: string) =>
  `course-deck:${accountId}:${path}`;
export function pendingDeckCommand(accountId: string, path: string) {
  return readStoredIdempotentCommands(commandKey(accountId, path)).find(
    (c) => c.storageKey === commandKey(accountId, path),
  )?.payload;
}
export const loadCourseDecks = (courseId: string, signal?: AbortSignal) =>
  listCourseDecks(courseId, {
    ...clientOptions,
    ...(signal ? { signal } : {}),
  });
export const loadCourseDeck = (
  courseId: string,
  deckId: string,
  signal?: AbortSignal,
) =>
  getCourseDeck(courseId, deckId, {
    ...clientOptions,
    ...(signal ? { signal } : {}),
  });
export const loadClassDeck = (
  courseId: string,
  sessionId: string,
  signal?: AbortSignal,
) =>
  getClassDeck(courseId, sessionId, {
    ...clientOptions,
    ...(signal ? { signal } : {}),
  });
export const loadCourseDeckAsset = (
  courseId: string,
  deckId: string,
  versionId: string,
  assetId: string,
  signal: AbortSignal,
) =>
  getCourseDeckAsset(courseId, deckId, versionId, assetId, {
    ...clientOptions,
    signal,
  });
type UploadPayload = {
  sha256: string;
  language?: import("@classroom-tool/api-client").DeckLanguage;
  expectedRevision?: number;
};
function pendingUpload(storageKey: string) {
  return readStoredIdempotentCommands(storageKey).find(
    (record) => record.storageKey === storageKey,
  );
}
function assertUploadRecord(
  lease: SessionWriteLease | undefined,
  record: StoredIdempotentCommand,
) {
  assertSessionWriteLease(lease, record.ownerAccount);
  const current = pendingUpload(record.storageKey);
  if (
    !record.ownerAccount ||
    record.ownerAccount !== lease?.accountId ||
    !current ||
    current.ownerAccount !== record.ownerAccount ||
    current.idempotencyKey !== record.idempotencyKey ||
    current.leaseId !== record.leaseId ||
    JSON.stringify(current.payload) !== JSON.stringify(record.payload)
  )
    throw new StoredCommandConflictError(record.storageKey);
}
function uploadPayload(record: StoredIdempotentCommand): UploadPayload {
  const value = record.payload as UploadPayload | null;
  if (
    !value ||
    typeof value.sha256 !== "string" ||
    !/^[a-f0-9]{64}$/u.test(value.sha256) ||
    (value.language !== undefined &&
      !["zh-CN", "en"].includes(value.language)) ||
    (value.expectedRevision !== undefined &&
      (!Number.isSafeInteger(value.expectedRevision) ||
        value.expectedRevision < 1)) ||
    Object.keys(value).some(
      (key) => !["sha256", "language", "expectedRevision"].includes(key),
    )
  )
    throw new StoredCommandConflictError(record.storageKey);
  return value;
}
/** Only an authenticated durable receipt can settle an uncertain earlier attempt. */
export async function reconcileCourseDeckUpload(
  lease: SessionWriteLease | undefined,
  accountId: string,
  courseId: string,
  deckId?: string,
  recovering = false,
) {
  assertSessionWriteLease(lease, accountId);
  const path = `${courseDeckPath(courseId)}${deckId ? `/${deckId}/versions` : ""}`;
  const record = pendingUpload(commandKey(accountId, path));
  if (!record && recovering)
    throw new RecoveryStorageUnavailableError(commandKey(accountId, path));
  if (!record) return { completed: true, deck: undefined, record: undefined };
  assertUploadRecord(lease, record);
  const receipt = await getCourseDeckUploadReceipt(
    courseId,
    deckId ? "publish" : "create",
    record.idempotencyKey,
    {
      ...clientOptions,
      signal: lease!.signal,
    },
  );
  assertUploadRecord(lease, record);
  if (!receipt.completed) return { completed: false, deck: undefined, record };
  if (deckId && receipt.deck_id !== null && receipt.deck_id !== deckId)
    throw new StoredCommandConflictError(record.storageKey);
  const deck =
    receipt.deck_id === null
      ? undefined
      : (await loadCourseDecks(courseId, lease!.signal)).decks.find(
          (deck) => deck.deck_id === receipt.deck_id,
        );
  assertUploadRecord(lease, record);
  sessionStorage.removeItem(record.storageKey);
  return { completed: true, deck, record };
}
export async function uploadCourseDeck(
  writeLease: SessionWriteLease | undefined,
  accountId: string,
  courseId: string,
  deckId: string | undefined,
  zip: Blob,
  digest: string,
  language?: import("@classroom-tool/api-client").DeckLanguage,
  expectedRevision?: number,
  recovering = false,
) {
  const lease = assertSessionWriteLease(writeLease, accountId);
  const path = `${courseDeckPath(courseId)}${deckId ? `/${deckId}/versions` : ""}`;
  const storageKey = commandKey(accountId, path);
  let payload: UploadPayload = {
    sha256: digest,
    ...(language ? { language } : {}),
    ...(deckId && expectedRevision !== undefined ? { expectedRevision } : {}),
  };
  let record = pendingUpload(storageKey);
  if (!record && recovering)
    throw new RecoveryStorageUnavailableError(storageKey);
  let recoveringOriginal = !!record;
  if (record) {
    const original = uploadPayload(record);
    const settled = await reconcileCourseDeckUpload(
      lease,
      accountId,
      courseId,
      deckId,
      true,
    );
    assertSessionWriteLease(lease, accountId);
    if (settled.completed) {
      if (settled.deck && original.sha256 === digest) return settled.deck;
      if (deckId && !settled.deck)
        throw new ApiClientError("publishCourseDeck", 404, "target_not_found");
      record = undefined;
    } else {
      if (original.sha256 !== digest)
        throw new StoredCommandConflictError(storageKey);
      payload = original; // Preserve absent language/revision fields as well as their values.
    }
  }
  if (!record) {
    recoveringOriginal = false;
    assertSessionWriteLease(lease, accountId);
    if (pendingUpload(storageKey))
      throw new StoredCommandConflictError(storageKey);
    record = {
      storageKey,
      idempotencyKey: crypto.randomUUID(),
      ownerAccount: accountId,
      leaseId: lease.id,
      payload,
    };
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({
          key: record.idempotencyKey,
          payload: JSON.stringify(payload),
          ownerAccount: accountId,
          leaseId: lease.id,
        }),
      );
    } catch {
      throw new RecoveryStorageUnavailableError(storageKey);
    }
    const retained = pendingUpload(storageKey);
    if (
      !retained ||
      retained.idempotencyKey !== record.idempotencyKey ||
      retained.ownerAccount !== accountId ||
      retained.leaseId !== lease.id ||
      JSON.stringify(retained.payload) !== JSON.stringify(payload)
    )
      throw new RecoveryStorageUnavailableError(storageKey);
  }
  assertUploadRecord(lease, record);
  try {
    const options = {
      ...clientOptions,
      ...(payload.language !== undefined ? { language: payload.language } : {}),
      ...(payload.expectedRevision !== undefined
        ? { expectedRevision: payload.expectedRevision }
        : {}),
    };
    const result = deckId
      ? await publishCourseDeck(
          courseId,
          deckId,
          zip,
          lease.csrfToken,
          record.idempotencyKey,
          options,
        )
      : await createCourseDeck(
          courseId,
          zip,
          lease.csrfToken,
          record.idempotencyKey,
          options,
        );
    assertUploadRecord(lease, record);
    sessionStorage.removeItem(storageKey);
    return result;
  } catch (error) {
    assertUploadRecord(lease, record);
    if (
      !recoveringOriginal &&
      error instanceof ApiClientError &&
      ([400, 404, 413, 415, 422].includes(error.status) ||
        (error.status === 409 &&
          (error.code === "stale_version" || error.code === "invalid_state")))
    ) {
      // A fresh attempt's definitive validation rejection cannot have published.
      sessionStorage.removeItem(storageKey);
      throw error;
    }
    const settled = await reconcileCourseDeckUpload(
      lease,
      accountId,
      courseId,
      deckId,
      true,
    );
    if (settled.completed && settled.deck) return settled.deck;
    if (settled.completed)
      throw new ApiClientError(
        "uploadCourseDeck",
        409,
        "deck_upload_completed_removed",
      );
    throw error;
  }
}
export function changeCourseDeck(
  writeLease: SessionWriteLease | undefined,
  accountId: string,
  courseId: string,
  deckId: string,
  revision: number,
  action: "archive" | "restore" | "delete",
) {
  const path = `${courseDeckPath(courseId)}/${deckId}${action === "delete" ? "" : `/${action}`}`;
  const restored = pendingDeckCommand(accountId, path) as
    | { expected_revision?: unknown }
    | undefined;
  const body = {
    expected_revision:
      typeof restored?.expected_revision === "number"
        ? restored.expected_revision
        : revision,
  };
  return runStoredIdempotentCommand<unknown>(
    writeLease,
    commandKey(accountId, path),
    body,
    (csrf, key) =>
      action === "archive"
        ? archiveCourseDeck(courseId, deckId, body, csrf, key, clientOptions)
        : action === "restore"
          ? restoreCourseDeck(courseId, deckId, body, csrf, key, clientOptions)
          : deleteCourseDeck(courseId, deckId, body, csrf, key, clientOptions),
    () => loadCourseDecks(courseId),
    { requireRecoveryStorage: true },
  );
}
export type PageContentCommand = Parameters<typeof editCourseDeckContent>[2];
export function saveCourseDeckPage(
  writeLease: SessionWriteLease | undefined,
  accountId: string,
  courseId: string,
  deckId: string,
  body: PageContentCommand,
  recovering = false,
) {
  return runStoredIdempotentCommand(
    writeLease,
    commandKey(accountId, `${courseDeckPath(courseId)}/${deckId}/content`),
    body,
    (csrf, key) =>
      editCourseDeckContent(courseId, deckId, body, csrf, key, clientOptions),
    () => loadCourseDeck(courseId, deckId),
    { requireRecoveryStorage: true, requireExistingRecord: recovering },
  );
}
export function bindCourseDeck(
  writeLease: SessionWriteLease | undefined,
  accountId: string,
  courseId: string,
  sessionId: string,
  version: number,
  deckId: string | null,
  recovering = false,
) {
  const body = { expected_version: version, deck_id: deckId };
  return runStoredIdempotentCommand(
    writeLease,
    commandKey(accountId, classDeckPath(courseId, sessionId)),
    body,
    (csrf, key) =>
      bindClassDeck(courseId, sessionId, body, csrf, key, clientOptions),
    () => loadClassDeck(courseId, sessionId),
    { requireRecoveryStorage: true, requireExistingRecord: recovering },
  );
}
export function readPendingPage(
  accountId: string,
  courseId: string,
  deckId: string,
): PageContentCommand | undefined {
  const value = pendingDeckCommand(
    accountId,
    `${courseDeckPath(courseId)}/${deckId}/content`,
  ) as Partial<PageContentCommand> | undefined;
  return value &&
    typeof value.expected_revision === "number" &&
    typeof value.slide_id === "string" &&
    typeof value.notes === "string" &&
    typeof value.summary === "string"
    ? (value as PageContentCommand)
    : undefined;
}
export function readPendingBinding(
  accountId: string,
  courseId: string,
  sessionId: string,
): { version: number; deckId: string | null } | undefined {
  const value = pendingDeckCommand(
    accountId,
    classDeckPath(courseId, sessionId),
  ) as { expected_version?: unknown; deck_id?: unknown } | undefined;
  return value &&
    typeof value.expected_version === "number" &&
    (value.deck_id === null || typeof value.deck_id === "string")
    ? { version: value.expected_version, deckId: value.deck_id }
    : undefined;
}
export function deckFailure(error: unknown, zh: boolean) {
  if (error instanceof RecoveryStorageUnavailableError)
    return zh
      ? "浏览器未能保留恢复记录，本次请求未发送。请启用会话存储后重试；已有未确认请求须保留原记录。"
      : "This attempt was not sent because recovery storage is unavailable. Enable session storage before retrying; keep the original record for any unconfirmed request.";
  if (error instanceof StoredCommandConflictError)
    return zh
      ? "此课件有尚未确认的原操作。若正在重新上传，请重新选择原 ZIP 文件后重试。"
      : "This deck has an unconfirmed original operation. For uploads, select the original ZIP and retry.";
  if (error instanceof ApiClientError) {
    if (error.status === 409)
      return zh
        ? "状态或版本已变化。请重新读取并核对；未确认的修改仍保留。"
        : "State or version changed. Reload and review; unconfirmed edits are retained.";
    if (error.status === 422 && error.code === "deck_package_language_mismatch")
      return zh
        ? "两种语言的页数、页序或翻页步骤不一致。请使用逐页对应的课件；原版本未改变。"
        : "The languages must have matching pages and reveal steps. The existing version is unchanged.";
    if (error.status === 422 && error.importDetail) {
      const detail = error.importDetail;
      const summaries = error.code === "deck_package_invalid_summaries";
      const issues: Record<typeof detail.issue, [string, string]> = {
        invalid_document: summaries
          ? [
              "摘要文件格式无效，请使用下方的 summaries.json 格式",
              "Invalid summaries.json. Use the format shown below",
            ]
          : [
              "教师备注必须使用有效的纯文本备注块",
              "Teacher notes must use valid plain-text note blocks",
            ],
        invalid_slide_id: [
          "原课件的幻灯片编号缺失、重复或不一致",
          "Source slide IDs are missing, duplicated or inconsistent",
        ],
        duplicate_summary: [
          "同一页出现了多份摘要，请保留一份",
          "Keep only one summary for each slide",
        ],
        duplicate_note: ["教师备注编号重复", "Duplicate teacher note ID"],
        unknown_slide: [
          "找不到对应的幻灯片，请核对原课件编号",
          "No matching slide; check the source slide ID",
        ],
        missing_file: ["缺少引用的文件", "A referenced file is missing"],
        missing_note: ["缺少对应的备注块", "A matching note block is missing"],
        too_long: [
          "内容超出限制：每页8000字符、单个文本文件2 MiB、最多100页",
          "Limit exceeded: 8,000 characters per page, 2 MiB per text file, 100 pages",
        ],
        unsupported_template: [
          "教师备注播放器包含尚未支持的结构或行为",
          "The teacher notes viewer contains unsupported structure or behavior",
        ],
      };
      return `${detail.file}${detail.slide_id ? ` · ${detail.slide_id}` : ""}：${issues[detail.issue][zh ? 0 : 1]}。${zh ? "未发布，原版本仍可用。" : "Nothing was published; the previous version remains available."}`;
    }
    if (error.status === 422)
      return zh
        ? `课件包校验失败（${error.code ?? "格式或逐页配对错误"}），未发布，原版本仍可用。`
        : `Package validation failed (${error.code ?? "invalid package"}). Nothing was published; the previous version remains available.`;
    if (error.status === 401 || error.status === 404)
      return zh
        ? "无法访问此课件，请检查登录与课程权限。"
        : "Cannot access this deck. Check your sign-in and course access.";
  }
  return zh
    ? "操作结果尚未确认，请重试同一操作。不要重复创建或改用另一份文件。"
    : "The result is unconfirmed. Retry the same operation; do not create again or select another file.";
}
