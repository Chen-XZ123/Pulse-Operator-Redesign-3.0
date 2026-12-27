import { ApiClientError, type ApiClientOptions } from "./index.js";
import type { components } from "./generated/schema.js";

type Schemas = components["schemas"];
export type CourseAttachment = Schemas["CourseAttachment"];
export type CourseAttachmentList = Schemas["CourseAttachmentList"];
export type MaterialControls = Schemas["MaterialControls"];
export type ClassroomAttachmentsSnapshot =
  Schemas["ClassroomAttachmentsSnapshot"];
export type ClassroomAttachmentCommand = Schemas["ClassroomAttachmentCommand"];
export type ClassroomDeckReferences = Schemas["ClassroomDeckReferences"];
export type ClassroomDeckReferencesCommand =
  Schemas["ClassroomDeckReferencesCommand"];

const encoded = encodeURIComponent;
const courseDeck = (courseId: string, deckId: string) =>
  `/v1/operator/courses/${encoded(courseId)}/decks/${encoded(deckId)}/attachments`;
const classroom = (
  courseId: string,
  classSessionId: string,
  role = "operator",
) =>
  `/v1/${role}/courses/${encoded(courseId)}/class-sessions/${encoded(classSessionId)}`;
const history = (courseId: string, historyId: string) =>
  `/v1/student/courses/${encoded(courseId)}/history-classes/${encoded(historyId)}/attachments`;
const display = (classSessionId: string) =>
  `/v1/display/class-sessions/${encoded(classSessionId)}/attachments`;

/** The application owns the current session/CSRF lease and command key. */
async function request(
  path: string,
  operation: string,
  options: ApiClientOptions,
  init: RequestInit = {},
): Promise<Response> {
  const response = await (options.fetch ?? globalThis.fetch)(
    `${options.baseUrl ?? "/api"}${path}`,
    {
      ...init,
      credentials: "include",
      cache: "no-store",
      ...(options.signal ? { signal: options.signal } : {}),
    },
  );
  options.onResponse?.(response);
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => undefined);
    throw new ApiClientError(
      operation,
      response.status,
      body && typeof body === "object" && "code" in body
        ? String(body.code)
        : undefined,
    );
  }
  return response;
}
async function read<T>(
  path: string,
  operation: string,
  options: ApiClientOptions,
  headers?: HeadersInit,
): Promise<T> {
  return (
    await request(path, operation, options, headers ? { headers } : {})
  ).json() as Promise<T>;
}
async function write<T>(
  path: string,
  operation: string,
  body: unknown,
  csrf: string,
  key: string,
  options: ApiClientOptions,
): Promise<T> {
  return (
    await request(path, operation, options, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrf,
        "Idempotency-Key": key,
      },
      body: JSON.stringify(body),
    })
  ).json() as Promise<T>;
}

export function loadCourseAttachments(
  courseId: string,
  deckId: string,
  options: ApiClientOptions = {},
): Promise<CourseAttachmentList> {
  return read(courseDeck(courseId, deckId), "loadCourseAttachments", options);
}
export async function uploadCourseAttachment(
  courseId: string,
  deckId: string,
  filename: string,
  file: Blob,
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
): Promise<CourseAttachment> {
  return (
    await request(
      `${courseDeck(courseId, deckId)}?filename=${encoded(filename)}`,
      "uploadCourseAttachment",
      options,
      {
        method: "POST",
        body: file,
        headers: {
          "Content-Type": "application/octet-stream",
          "X-CSRF-Token": csrf,
          "Idempotency-Key": key,
        },
      },
    )
  ).json();
}
export function deleteCourseAttachment(
  courseId: string,
  deckId: string,
  attachmentId: string,
  expectedRevision: number,
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
): Promise<CourseAttachmentList> {
  return write(
    `${courseDeck(courseId, deckId)}/${encoded(attachmentId)}`,
    "deleteCourseAttachment",
    { action: "delete", expected_revision: expectedRevision },
    csrf,
    key,
    options,
  );
}
export function loadClassroomAttachments(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
): Promise<ClassroomAttachmentsSnapshot> {
  return read(
    `${classroom(courseId, classSessionId)}/attachments`,
    "loadClassroomAttachments",
    options,
  );
}
export function controlClassroomAttachment(
  courseId: string,
  classSessionId: string,
  body: ClassroomAttachmentCommand,
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
): Promise<ClassroomAttachmentsSnapshot> {
  return write(
    `${classroom(courseId, classSessionId)}/attachments`,
    "controlClassroomAttachment",
    body,
    csrf,
    key,
    options,
  );
}
export function loadStudentClassroomAttachments(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
): Promise<ClassroomAttachmentsSnapshot> {
  return read(
    `${classroom(courseId, classSessionId, "student")}/attachments`,
    "loadStudentClassroomAttachments",
    options,
  );
}
export function loadStudentHistoryAttachments(
  courseId: string,
  historyId: string,
  options: ApiClientOptions = {},
): Promise<ClassroomAttachmentsSnapshot> {
  return read(
    history(courseId, historyId),
    "loadStudentHistoryAttachments",
    options,
  );
}
export function loadDisplayAttachments(
  classSessionId: string,
  grant: string,
  options: ApiClientOptions = {},
): Promise<ClassroomAttachmentsSnapshot> {
  return read(display(classSessionId), "loadDisplayAttachments", options, {
    Authorization: `Bearer ${grant}`,
  });
}
export function loadClassroomDeckReferences(
  courseId: string,
  classSessionId: string,
  options: ApiClientOptions = {},
): Promise<ClassroomDeckReferences> {
  return read(
    `${classroom(courseId, classSessionId)}/decks`,
    "loadClassroomDeckReferences",
    options,
  );
}
export function bindClassroomDeckReferences(
  courseId: string,
  classSessionId: string,
  body: ClassroomDeckReferencesCommand,
  csrf: string,
  key: string,
  options: ApiClientOptions = {},
): Promise<ClassroomDeckReferences> {
  return write(
    `${classroom(courseId, classSessionId)}/decks`,
    "bindClassroomDeckReferences",
    body,
    csrf,
    key,
    options,
  );
}
export async function loadOperatorAttachmentFile(
  courseId: string,
  deckId: string,
  attachmentId: string,
  options: ApiClientOptions = {},
): Promise<Blob> {
  return (
    await request(
      `${courseDeck(courseId, deckId)}/${encoded(attachmentId)}/file`,
      "loadOperatorAttachmentFile",
      options,
    )
  ).blob();
}
export async function loadStudentClassroomAttachmentFile(
  courseId: string,
  classSessionId: string,
  attachmentId: string,
  options: ApiClientOptions = {},
): Promise<Blob> {
  return (
    await request(
      `${classroom(courseId, classSessionId, "student")}/attachments/${encoded(attachmentId)}/file`,
      "loadStudentClassroomAttachmentFile",
      options,
    )
  ).blob();
}
export async function loadStudentHistoryAttachmentFile(
  courseId: string,
  historyId: string,
  attachmentId: string,
  options: ApiClientOptions = {},
): Promise<Blob> {
  return (
    await request(
      `${history(courseId, historyId)}/${encoded(attachmentId)}/file`,
      "loadStudentHistoryAttachmentFile",
      options,
    )
  ).blob();
}
export async function loadDisplayAttachmentFile(
  classSessionId: string,
  attachmentId: string,
  grant: string,
  options: ApiClientOptions = {},
): Promise<Blob> {
  return (
    await request(
      `${display(classSessionId)}/${encoded(attachmentId)}/file`,
      "loadDisplayAttachmentFile",
      options,
      { headers: { Authorization: `Bearer ${grant}` } },
    )
  ).blob();
}
