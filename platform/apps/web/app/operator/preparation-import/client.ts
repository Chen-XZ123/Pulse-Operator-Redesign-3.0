import * as api from "@classroom-tool/api-client";
import {
  assertSessionWriteLease,
  type SessionWriteLease,
} from "../../_components/auth/write-lease";
import { clientOptions } from "../operator-client";
export type Job = api.PreparationImportJob;
export type Selection = api.PreparationImportSelection;
export type Item = api.PreparationImportItem;
export interface Pointer {
  owner: string;
  course: string;
  leaseId: string;
  jobId?: string;
  upload?: { key: string; digest: string };
  confirm?: { key: string; selection: Selection };
}
const slot = (owner: string, course: string) =>
  `preparation-import:v1:${owner}:${course}`;
export function readPointer(
  owner: string,
  course: string,
  jobId?: string,
): Pointer | undefined {
  try {
    const p = JSON.parse(
      sessionStorage.getItem(
        jobId ? `${slot(owner, course)}:job:${jobId}` : slot(owner, course),
      ) ?? "null",
    ) as Pointer | null;
    return p?.owner === owner &&
      p.course === course &&
      typeof p.leaseId === "string"
      ? p
      : undefined;
  } catch {
    return undefined;
  }
}
export function savePointer(p: Pointer) {
  const previous = readPointer(p.owner, p.course);
  if (previous?.jobId)
    sessionStorage.setItem(
      `${slot(p.owner, p.course)}:job:${previous.jobId}`,
      JSON.stringify(previous),
    );
  if (p.jobId)
    sessionStorage.setItem(
      `${slot(p.owner, p.course)}:job:${p.jobId}`,
      JSON.stringify(p),
    );
  // An unresolved raw upload has no durable job URL yet; never erase that evidence.
  if (previous?.upload && !previous.jobId && p.jobId && !p.upload) return;
  sessionStorage.setItem(slot(p.owner, p.course), JSON.stringify(p));
}
export function clearPointer(owner: string, course: string) {
  sessionStorage.removeItem(slot(owner, course));
}
export function clearJobPointer(owner: string, course: string, jobId: string) {
  if (readPointer(owner, course)?.jobId === jobId) clearPointer(owner, course);
}
export function title(item: Item, locale: string): string {
  return typeof item.title === "string"
    ? item.title
    : (item.title?.[locale] ?? item.title?.["zh-CN"] ?? item.file);
}
export class ImportClient {
  constructor(
    readonly owner: string,
    readonly course: string,
    readonly lease: SessionWriteLease | undefined,
    readonly signal: AbortSignal,
  ) {}
  assert() {
    this.signal.throwIfAborted();
    return assertSessionWriteLease(this.lease, this.owner);
  }
  options() {
    return {
      ...clientOptions,
      signal: AbortSignal.any([this.signal, this.assert().signal]),
    };
  }
  async get(jobId: string) {
    const result = await api.getPreparationImport(
      this.course,
      jobId,
      this.options(),
    );
    this.assert();
    this.remember(result);
    return result;
  }
  async recover(p = readPointer(this.owner, this.course)) {
    if (!p) return undefined;
    const result = p.jobId
      ? await this.get(p.jobId)
      : p.upload
        ? await api.getPreparationImportByKey(
            this.course,
            p.upload.key,
            this.options(),
          )
        : undefined;
    this.assert();
    if (result) {
      if (
        p.upload &&
        result.state !== "uploading" &&
        readPointer(this.owner, this.course)?.upload?.key === p.upload.key
      )
        clearPointer(this.owner, this.course);
      this.remember(result, p);
    }
    return result;
  }
  remember(
    job: Job,
    previous = readPointer(this.owner, this.course, job.job_id),
  ) {
    this.assert();
    savePointer({
      owner: this.owner,
      course: this.course,
      leaseId: this.lease!.id,
      jobId: job.job_id,
      ...(job.state === "uploading" && previous?.upload
        ? { upload: previous.upload }
        : {}),
      ...(!job.selection && previous?.jobId === job.job_id && previous.confirm
        ? { confirm: previous.confirm }
        : {}),
    });
  }
  async upload(file: File) {
    this.assert();
    const digest = Array.from(
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
      ),
      (b) => b.toString(16).padStart(2, "0"),
    ).join("");
    this.assert();
    let p = readPointer(this.owner, this.course);
    if (p) {
      try {
        const job = await this.recover(p);
        if (job && job.state !== "uploading") return job;
      } catch (e) {
        if (!(e instanceof api.ApiClientError && e.status === 404)) throw e;
      }
      if (!p.upload || p.upload.digest !== digest)
        throw new Error("original_zip_required");
    } else {
      p = {
        owner: this.owner,
        course: this.course,
        leaseId: this.lease!.id,
        upload: { key: crypto.randomUUID(), digest },
      };
      savePointer(p); // Fail closed if storage is unavailable before dispatch.
    }
    try {
      const job = await api.inspectPreparationImport(
        this.course,
        file,
        this.assert().csrfToken,
        p.upload!.key,
        this.options(),
      );
      this.assert();
      if (readPointer(this.owner, this.course)?.upload?.key === p.upload!.key)
        clearPointer(this.owner, this.course);
      this.remember(job, p);
      return job;
    } catch (error) {
      this.assert();
      if (
        error instanceof api.ApiClientError &&
        [400, 413, 415, 422].includes(error.status)
      ) {
        // A definitive validation rejection is not an uncertain transport result.
        clearPointer(this.owner, this.course);
      }
      throw error;
    }
  }
  async confirm(jobId: string, selection: Selection) {
    const current = await this.get(jobId); // Reconcile any earlier response loss first.
    this.assert();
    if (current.selection) {
      this.remember(current);
      return current;
    }
    const p = readPointer(this.owner, this.course, jobId);
    const command = (p?.jobId === jobId ? p.confirm : undefined) ?? {
      key: crypto.randomUUID(),
      selection,
    };
    savePointer({
      owner: this.owner,
      course: this.course,
      leaseId: this.lease!.id,
      jobId,
      confirm: command,
    });
    const job = await api.confirmPreparationImport(
      this.course,
      jobId,
      command.selection,
      this.assert().csrfToken,
      command.key,
      this.options(),
    );
    this.assert();
    this.remember(job);
    return job;
  }
  async retry(jobId: string) {
    const current = await this.get(jobId);
    if (!current.selection) throw new Error("confirmation_required");
    const job = await api.retryPreparationImport(
      this.course,
      jobId,
      this.assert().csrfToken,
      crypto.randomUUID(),
      this.options(),
    );
    this.assert();
    this.remember(job);
    return job;
  }
}
