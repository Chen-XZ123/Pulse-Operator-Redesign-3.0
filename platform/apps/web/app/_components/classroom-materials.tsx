"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type {
  CourseAttachment,
  MaterialControls,
} from "@classroom-tool/api-client";
import { Button, Notice, ConfirmDialog } from "./ui";
import { useI18n } from "./i18n";
import { useSessionWriteLease } from "./auth/use-write-lease";
import { AttachmentViewer } from "./classroom-material-viewer";
import {
  ATTACHMENT_ACCEPT,
  materialFailure,
  materialFile,
  materialsSourceKey,
  pendingAttachmentUploads,
  uploadAttachmentFiles,
  useMaterialsCommand,
  useMaterialsSnapshot,
  validateAttachmentFiles,
  type MaterialsData,
  type MaterialsSource,
  type MaterialsSnapshotAccept,
  type AttachmentUploadRecovery,
} from "./classroom-materials-client";
import styles from "./classroom-materials.module.css";

export function AttachmentFilePicker({
  files,
  onChange,
  disabled = false,
  existing = 0,
}: {
  files: readonly File[];
  onChange: (files: File[]) => void;
  disabled?: boolean;
  existing?: number;
}) {
  const id = useId();
  const [error, setError] = useState("");
  return (
    <div className={styles.upload}>
      <label htmlFor={id}>课堂附件（可选）</label>
      <p id={`${id}-help`}>
        PDF、图片、MP4 / WebM、CSV 或 MD；单文件最多 128 MB，每份课件最多 20
        个附件。上传后由老师单独发布。
      </p>
      <input
        id={id}
        type="file"
        multiple
        accept={ATTACHMENT_ACCEPT}
        disabled={disabled}
        aria-describedby={`${id}-help`}
        onChange={(event) => {
          const selected = [...(event.target.files ?? [])];
          const issue = validateAttachmentFiles(selected, existing);
          setError(issue ?? "");
          if (!issue) onChange(selected);
          event.target.value = "";
        }}
      />
      {files.length > 0 && (
        <ul>
          {files.map((file, index) => (
            <li key={`${file.name}:${index}`}>
              {file.name} <span>({formatSize(file.size)})</span>
            </li>
          ))}
        </ul>
      )}
      {files.length > 0 && (
        <Button
          type="button"
          variant="quiet"
          disabled={disabled}
          onClick={() => onChange([])}
        >
          清除已选附件
        </Button>
      )}
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}
function formatSize(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.ceil(bytes / 1024))} KB`;
}

function MaterialDialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    id = useId();
  useEffect(() => {
    const element = dialog.current;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    element?.showModal();
    return () => {
      element?.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={id}
      onCancel={(event) => {
        // File inputs also emit cancel when their native picker is dismissed.
        // Only a cancel request on the dialog itself should close this modal.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
    >
      <header className={styles.heading}>
        <h2 id={id}>{title}</h2>
        <Button variant="quiet" onClick={onClose}>
          关闭
        </Button>
      </header>
      {children}
    </dialog>
  );
}
export function ClassroomMaterialsEntry({
  source,
  uploadDeck,
  disabled = false,
}: {
  source: MaterialsSource;
  uploadDeck?: { deckId: string };
  disabled?: boolean;
}) {
  const { locale } = useI18n();
  const [open, setOpen] = useState(false);
  const student =
    source.kind === "class"
      ? source.student
      : source.kind === "history"
        ? !source.teacher
        : false;
  const label = student
    ? locale === "zh-CN"
      ? "课堂资料"
      : "Class materials"
    : locale === "zh-CN"
      ? "课堂附件"
      : "Class attachments";
  const key = materialsSourceKey(source);
  useEffect(() => setOpen(false), [key]);
  return (
    <>
      <Button
        variant="secondary"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
      {open && (
        <MaterialDialog title={label} onClose={() => setOpen(false)}>
          {source.kind === "class" && !source.student && (
            <div className={styles.classUpload}>
              {uploadDeck ? (
                <>
                  <ClassroomMaterials
                    key={key + ":" + uploadDeck.deckId}
                    source={{
                      kind: "deck",
                      accountId: source.accountId,
                      courseId: source.courseId,
                      deckId: uploadDeck.deckId,
                    }}
                    allowUpload
                    uploadOnly
                    showHint={false}
                    disabled={disabled}
                  />
                </>
              ) : (
                <Notice>本节课尚无可用课件，请先加入课件后再上传附件。</Notice>
              )}
            </div>
          )}
          <ClassroomMaterials key={key} source={source} />
        </MaterialDialog>
      )}
    </>
  );
}
export function ClassroomMaterials({
  source,
  allowUpload = false,
  uploadOnly = false,
  showHint = true,
  disabled = false,
  initialFiles = [],
  onDirtyChange,
  onBusyChange,
  initialUploadRecovery,
}: {
  source: MaterialsSource;
  allowUpload?: boolean;
  uploadOnly?: boolean;
  showHint?: boolean;
  disabled?: boolean;
  initialFiles?: readonly File[];
  onDirtyChange?: (dirty: boolean) => void;
  onBusyChange?: (busy: boolean) => void;
  initialUploadRecovery?: AttachmentUploadRecovery;
}) {
  const {
    data,
    error: readError,
    refresh,
    accept,
    retry,
  } = useMaterialsSnapshot(source);
  const writer = useMaterialsCommand(source, refresh, accept);
  const controlMaterial = useMaterialControls(source, data, writer);
  const lease = useSessionWriteLease();
  const [files, setFiles] = useState<File[]>([...initialFiles]),
    [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState(""),
    [filter, setFilter] = useState("all");
  const [preview, setPreview] = useState<string>(),
    [removing, setRemoving] = useState<CourseAttachment>();
  const uploadRecovery = useRef<AttachmentUploadRecovery>(
    initialUploadRecovery ?? new Map(),
  );
  const uploadLock = useRef(false),
    owner = useRef(new AbortController());
  const sourceKey = materialsSourceKey(source);
  const teacher =
    source.kind === "deck" ||
    (source.kind === "class" && !source.student) ||
    (source.kind === "history" && source.teacher);
  const classroomControl =
    source.kind === "class" && !source.student && data?.revision !== undefined;
  const busy = disabled || writer.busy || uploading || !!writer.pending;
  const canPresent = source.kind === "class" && source.canPresent !== false;
  useEffect(() => {
    onDirtyChange?.(files.length > 0);
    return () => onDirtyChange?.(false);
  }, [files.length, onDirtyChange]);
  useEffect(() => {
    onBusyChange?.(writer.busy || uploading || !!writer.pending);
    return () => onBusyChange?.(false);
  }, [writer.busy, uploading, !!writer.pending, onBusyChange]);
  useEffect(() => {
    if (!files.length) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [files.length]);
  const attachments = data?.attachments ?? [];
  const pendingUploads =
    source.kind === "deck"
      ? pendingAttachmentUploads(
          source.accountId,
          source.courseId,
          source.deckId,
        )
      : [];
  const capacityCount = Math.max(0, attachments.length - pendingUploads.length);
  const deckIds = [
    ...new Set(attachments.map((attachment) => attachment.deck_id)),
  ];
  const effectiveFilter =
    filter === "all" || deckIds.includes(filter) ? filter : "all";
  const selected = attachments.find(
    (attachment) => attachment.attachment_id === preview,
  );
  useEffect(() => {
    owner.current = new AbortController();
    return () => owner.current.abort();
  }, [sourceKey]);
  useEffect(() => {
    if (!selected) setPreview(undefined);
  }, [selected?.attachment_id]);
  const change = (
    action: "publish" | "withdraw" | "display" | "hide" | "control",
    attachmentId: string | null,
    controls?: Partial<MaterialControls>,
  ) => {
    if (!classroomControl || data?.revision === undefined) return;
    return writer.execute({
      kind: "class",
      body: {
        action,
        attachment_id: attachmentId,
        expected_revision: data.revision,
        ...(controls ? { controls } : {}),
      },
    });
  };
  const upload = async () => {
    if (source.kind !== "deck" || uploadLock.current || busy || !files.length)
      return;
    const issue = validateAttachmentFiles(
      files,
      Math.max(
        0,
        attachments.length -
          pendingUploads.filter((pending) =>
            files.some(
              (file) =>
                file.name === pending.filename && file.size === pending.size,
            ),
          ).length,
      ),
    );
    if (issue) {
      setMessage(issue);
      return;
    }
    uploadLock.current = true;
    setUploading(true);
    setMessage("");
    try {
      await uploadAttachmentFiles(
        lease,
        source.accountId,
        source.courseId,
        source.deckId,
        files,
        (file) =>
          setFiles((previous) =>
            previous.filter((candidate) => candidate !== file),
          ),
        uploadRecovery.current,
      );
      if (!owner.current.signal.aborted)
        setMessage("附件已上传，默认未发布。可在课堂中逐份发布或展示。");
    } catch (failure) {
      if (!owner.current.signal.aborted) setMessage(materialFailure(failure));
    } finally {
      uploadLock.current = false;
      if (!owner.current.signal.aborted) {
        setUploading(false);
        await refresh();
      }
    }
  };
  const download = async (attachment: CourseAttachment) => {
    setMessage("");
    try {
      const blob = await materialFile(source, attachment, owner.current.signal);
      if (owner.current.signal.aborted) return;
      const url = URL.createObjectURL(blob),
        anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = attachment.filename;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) {
      if (!owner.current.signal.aborted) {
        setPreview(undefined);
        setMessage(materialFailure(failure));
      }
    }
  };
  return (
    <section
      className={styles.materials}
      aria-label={teacher ? "课堂附件列表" : "课堂资料列表"}
    >
      {teacher && showHint && (
        <p className={styles.hint}>
          附件与整份课件绑定。发布给学生和展示到大屏分别控制；投屏时学生继续浏览当前课件。
        </p>
      )}
      {readError ? (
        <Notice tone="error">
          资料不可读取，可能已撤回或权限已改变。
          <Button variant="secondary" onClick={retry}>
            重新读取资料
          </Button>
        </Notice>
      ) : !data ? (
        <p role="status">正在读取资料…</p>
      ) : null}
      {writer.error && <Notice tone="error">{writer.error}</Notice>}
      {writer.pending && (
        <Notice tone="warning">
          有一项资料操作尚未确认。
          <Button disabled={writer.busy} onClick={() => void writer.retry()}>
            重试原资料操作
          </Button>
        </Notice>
      )}
      {message && <Notice>{message}</Notice>}
      {initialFiles.length > 0 && files.length > 0 && (
        <Notice tone="warning">
          课件已保存，以下附件尚未全部上传。请点击“上传课堂附件”重试剩余文件，无需重新上传课件。
        </Notice>
      )}
      {allowUpload && source.kind === "deck" && data && (
        <div className={styles.uploadBox}>
          <h3>
            课堂附件 <small>{attachments.length} / 20</small>
          </h3>
          {pendingUploads.length > 0 && (
            <Notice tone="warning">
              有附件上传尚未确认：
              {pendingUploads.map((pending) => pending.filename).join("、")}
              。请重新选择原文件后重试，原请求会继续使用。
            </Notice>
          )}
          <AttachmentFilePicker
            files={files}
            onChange={setFiles}
            disabled={busy}
            existing={capacityCount}
          />
          <Button
            disabled={busy || !files.length}
            onClick={() => void upload()}
          >
            {uploading ? "正在上传附件…" : "上传课堂附件"}
          </Button>
        </div>
      )}
      {!uploadOnly && (
        <>
          {deckIds.length > 1 && (
            <label className={styles.filter}>
              所属课件{" "}
              <select
                value={effectiveFilter}
                onChange={(event) => setFilter(event.target.value)}
              >
                <option value="all">全部课件</option>
                {deckIds.map((id, index) => (
                  <option key={id} value={id}>
                    {attachments.find((attachment) => attachment.deck_id === id)
                      ?.deck_title ?? `课件 ${index + 1}`}
                  </option>
                ))}
              </select>
            </label>
          )}
          {data && attachments.length === 0 && (
            <p className={styles.empty}>
              {teacher
                ? "暂无课堂附件。可在课件库的课件详情中上传。"
                : "老师尚未发布课堂资料。"}
            </p>
          )}
          <ul className={styles.list}>
            {attachments
              .filter(
                (attachment) =>
                  effectiveFilter === "all" ||
                  attachment.deck_id === effectiveFilter,
              )
              .map((attachment) => {
                const presenting =
                  data?.presentation?.attachment_id === attachment.attachment_id;
                return (
                  <li key={attachment.attachment_id} className={styles.row}>
                    <div className={styles.info}>
                      <strong>{attachment.filename}</strong>
                      <p>
                        {attachment.kind.toUpperCase()} ·{" "}
                        {formatSize(attachment.size_bytes)}
                        {deckIds.length > 1
                          ? ` · ${attachment.deck_title ?? `课件 ${deckIds.indexOf(attachment.deck_id) + 1}`}`
                          : ""}
                      </p>
                      {teacher && source.kind !== "deck" && (
                        <p className={styles.status}>
                          {attachment.published ? "已发布给学生" : "未发布"}
                          {presenting ? " · 正在大屏展示" : ""}
                        </p>
                      )}
                    </div>
                    <div className={styles.actions}>
                      <Button
                        variant="quiet"
                        onClick={() => setPreview(attachment.attachment_id)}
                      >
                        {presenting && classroomControl ? "控制大屏" : "查看"}
                      </Button>
                      <Button
                        variant="quiet"
                        onClick={() => void download(attachment)}
                      >
                        下载
                      </Button>
                      {classroomControl && (
                        <>
                          <Button
                            variant="secondary"
                            disabled={busy}
                            onClick={() =>
                              void change(
                                attachment.published ? "withdraw" : "publish",
                                attachment.attachment_id,
                              )
                            }
                          >
                            {attachment.published ? "撤回发布" : "发布给学生"}
                          </Button>
                          {canPresent && (
                            <Button
                              disabled={busy}
                              variant={presenting ? "secondary" : "primary"}
                              onClick={() => {
                                void change(
                                  presenting ? "hide" : "display",
                                  attachment.attachment_id,
                                )?.then((result) => {
                                  if (
                                    !presenting &&
                                    result?.presentation?.attachment_id ===
                                      attachment.attachment_id
                                  )
                                    setPreview(attachment.attachment_id);
                                });
                              }}
                            >
                              {presenting ? "返回课件" : "展示到大屏"}
                            </Button>
                          )}
                        </>
                      )}
                      {source.kind === "deck" && allowUpload && (
                        <Button
                          variant="quiet"
                          disabled={busy}
                          onClick={() => setRemoving(attachment)}
                        >
                          删除
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
          </ul>
          {selected && (
            <section className={styles.preview}>
              <header className={styles.heading}>
                <h3>{selected.filename}</h3>
                <Button variant="quiet" onClick={() => setPreview(undefined)}>
                  关闭预览
                </Button>
              </header>
              <AttachmentPreview
                key={`${sourceKey}:${selected.attachment_id}:${selected.revision}`}
                source={source}
                attachment={selected}
                {...(data?.presentation?.attachment_id === selected.attachment_id &&
                classroomControl
                  ? { data, onControl: controlMaterial }
                  : {})}
              />
            </section>
          )}
        </>
      )}
      <ConfirmDialog
        open={!!removing}
        title="删除课堂附件"
        description={`删除“${removing?.filename ?? ""}”会撤回所有引用课堂及历史中的这份附件；如有课堂仍在投屏，须先结束该附件展示。已经下载的文件仍保留在下载者设备上。`}
        cancelLabel="取消"
        confirmLabel="确认删除"
        pending={writer.busy}
        onCancel={() => setRemoving(undefined)}
        onConfirm={() => {
          if (removing) {
            void writer.execute({ kind: "delete", attachment: removing });
            setRemoving(undefined);
          }
        }}
      />
    </section>
  );
}
export function AttachmentPreview({
  source,
  attachment,
  data,
  teacher = false,
  finishPlayback = false,
  onControl,
}: {
  source: MaterialsSource;
  attachment: CourseAttachment;
  data?: MaterialsData;
  teacher?: boolean;
  finishPlayback?: boolean;
  onControl?: (patch: Partial<MaterialControls>) => void;
}) {
  const [file, setFile] = useState<{
      src: string;
      blob: Blob;
      owner: string;
    }>(),
    [error, setError] = useState(false),
    [retry, setRetry] = useState(0);
  const key = materialsSourceKey(source);
  const fileOwner = `${key}:${attachment.attachment_id}:${attachment.revision}:${retry}`;
  useEffect(() => {
    const abort = new AbortController();
    let blobUrl: string | undefined;
    setFile(undefined);
    setError(false);
    void materialFile(source, attachment, abort.signal)
      .then((blob) => {
        if (!abort.signal.aborted) {
          blobUrl = URL.createObjectURL(blob);
          setFile({ src: blobUrl, blob, owner: fileOwner });
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) setError(true);
      });
    return () => {
      abort.abort();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [fileOwner]);
  if (error)
    return (
      <Notice tone="error">
        资料无法读取，可能已撤回或权限已改变。
        <Button onClick={() => setRetry((value) => value + 1)}>重试文件</Button>
      </Notice>
    );
  if (!file || file.owner !== fileOwner)
    return <p role="status">正在读取文件…</p>;
  return (
    <AttachmentViewer
      attachment={attachment}
      src={file.src}
      file={file.blob}
      teacher={teacher || !!onControl}
      finishPlayback={finishPlayback}
      {...(data?.presentation
        ? {
            controls: data.presentation.controls,
            updatedAt: data.presentation.updated_at,
            serverTime: data.server_time,
          }
        : {})}
      {...(onControl ? { onControl } : {})}
    />
  );
}
export function ClassroomAttachmentProjection({
  source,
  data,
  readOnly = false,
  onRefresh,
  onAccept,
}: {
  source: MaterialsSource;
  data: MaterialsData;
  readOnly?: boolean;
  onRefresh: () => Promise<void>;
  onAccept: MaterialsSnapshotAccept;
}) {
  const presentation = data.presentation;
  const attachment = data.attachments.find(
    (item) => item.attachment_id === presentation?.attachment_id,
  );
  const writer = useMaterialsCommand(source, onRefresh, onAccept);
  const controlMaterial = useMaterialControls(source, data, writer);
  if (!attachment || !presentation) return null;
  const controlled = !readOnly && source.kind === "class" && !source.student;
  return (
    <section className={styles.projection} aria-label="大屏课堂附件">
      {controlled && (
        <div className={styles.heading}>
          <strong>{attachment.filename}</strong>
          <Button
            disabled={writer.busy || !!writer.pending}
            variant="secondary"
            onClick={() =>
              void writer.execute({
                kind: "class",
                body: {
                  action: "hide",
                  expected_revision: data.revision!,
                  attachment_id: attachment.attachment_id,
                },
              })
            }
          >
            返回课件
          </Button>
        </div>
      )}
      {writer.error && <Notice tone="error">{writer.error}</Notice>}
      {writer.pending && (
        <Notice tone="warning">
          大屏操作尚未确认。
          <Button disabled={writer.busy} onClick={() => void writer.retry()}>
            重试原资料操作
          </Button>
        </Notice>
      )}
      <AttachmentPreview
        key={`${attachment.attachment_id}:${attachment.revision}`}
        source={source}
        attachment={attachment}
        data={data}
        teacher={source.kind !== "display"}
        finishPlayback={controlled}
        {...(controlled ? { onControl: controlMaterial } : {})}
      />
    </section>
  );
}

/** Keep the last slider/scroll change while a previous command awaits its authoritative revision. */
function useMaterialControls(
  source: MaterialsSource,
  data: MaterialsData | undefined,
  writer: ReturnType<typeof useMaterialsCommand>,
) {
  const latest = useRef({ source, data, writer });
  latest.current = { source, data, writer };
  const queue = useRef<Partial<MaterialControls> | undefined>(undefined),
    running = useRef(false),
    alive = useRef(true);
  const key = materialsSourceKey(source),
    attachmentId = data?.presentation?.attachment_id;
  const generation = useRef(0);
  const revision = useRef(0);
  revision.current = Math.max(revision.current, data?.revision ?? 0);
  useEffect(() => {
    generation.current += 1;
    alive.current = true;
    running.current = false;
    queue.current = undefined;
    revision.current = data?.revision ?? 0;
    return () => {
      alive.current = false;
      queue.current = undefined;
    };
  }, [key, attachmentId]);
  return (patch: Partial<MaterialControls>) => {
    if (latest.current.writer.busy && !running.current) return;
    queue.current = { ...queue.current, ...patch };
    if (running.current) return;
    running.current = true;
    const ownedGeneration = generation.current;
    void (async () => {
      while (
        alive.current &&
        generation.current === ownedGeneration &&
        queue.current
      ) {
        const current = latest.current;
        const presentation = current.data?.presentation;
        if (
          current.source.kind !== "class" ||
          current.source.student ||
          !presentation ||
          current.writer.pending
        )
          break;
        const controls = queue.current;
        queue.current = undefined;
        const result = await current.writer.execute({
          kind: "class",
          body: {
            action: "control",
            attachment_id: presentation.attachment_id,
            expected_revision: revision.current,
            controls,
          },
        });
        if (generation.current !== ownedGeneration) break;
        if (
          !result ||
          !("revision" in result) ||
          typeof result.revision !== "number"
        ) {
          queue.current = undefined;
          break;
        }
        revision.current = Math.max(revision.current, result.revision);
      }
    })().finally(() => {
      if (generation.current === ownedGeneration) running.current = false;
    });
  };
}
