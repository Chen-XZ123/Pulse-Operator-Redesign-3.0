import type {
  ManagedRosterMember,
  ProjectGroupImportRequest,
} from "@classroom-tool/api-client";

export type ProjectGroupPreviewRow =
  ProjectGroupImportRequest["rows"][number] & {
    readonly realName: string;
    readonly previousGroup: string;
  };
export type ProjectGroupImportError =
  | "format"
  | "duplicate"
  | "unknown"
  | "size";
export class ProjectGroupFileError extends Error {
  constructor(readonly reason: ProjectGroupImportError) {
    super(reason);
  }
}

/** UTF-8 CSV, including quoted commas, CRLF and escaped quotes. */
export function previewProjectGroups(
  text: string,
  members: readonly ManagedRosterMember[],
): ProjectGroupPreviewRow[] {
  if (new TextEncoder().encode(text).byteLength > 1_048_576)
    throw new ProjectGroupFileError("size");
  const records: string[][] = [];
  let row: string[] = [],
    field = "",
    state: "plain" | "quoted" | "closed" = "plain";
  const source = text.replace(/^\uFEFF/u, "");
  const finish = () => {
    row.push(field);
    field = "";
    if (row.some((cell) => cell.trim() !== "")) records.push(row);
    row = [];
    if (records.length > 1001) throw new ProjectGroupFileError("size");
  };
  for (let i = 0; i < source.length; i++) {
    const char = source[i]!;
    if (state === "quoted") {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i++;
        } else state = "closed";
      } else field += char;
      continue;
    }
    if (char === ",") {
      row.push(field);
      field = "";
      state = "plain";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i++;
      finish();
      state = "plain";
    } else if (char === '"' && field === "" && state === "plain")
      state = "quoted";
    else {
      if (state === "closed" || char === '"')
        throw new ProjectGroupFileError("format");
      field += char;
    }
  }
  if (state === "quoted") throw new ProjectGroupFileError("format");
  finish();
  const header = records.shift()?.map((cell) => cell.trim());
  if (!header || header.length !== 2) throw new ProjectGroupFileError("format");
  const numberIndex = header.findIndex(
    (cell) => cell === "学号" || cell === "student_number",
  );
  const groupIndex = header.findIndex(
    (cell) =>
      cell === "Project group" || cell === "项目组" || cell === "project_group",
  );
  if (
    numberIndex < 0 ||
    groupIndex < 0 ||
    numberIndex === groupIndex ||
    records.length === 0
  )
    throw new ProjectGroupFileError("format");
  const byNumber = new Map(
    members.map((member) => [member.student_number, member]),
  );
  const seen = new Set<string>();
  return records.map((record) => {
    const student_number = record[numberIndex]?.trim().toLowerCase() ?? "";
    const project_group = record[groupIndex]?.trim() ?? "";
    if (
      record.length !== 2 ||
      !/^[a-z0-9][a-z0-9._-]{0,127}$/iu.test(student_number) ||
      project_group.length > 256
    )
      throw new ProjectGroupFileError("format");
    if (seen.has(student_number)) throw new ProjectGroupFileError("duplicate");
    seen.add(student_number);
    const member = byNumber.get(student_number);
    if (!member) throw new ProjectGroupFileError("unknown");
    return {
      student_number,
      project_group,
      version: member.version,
      realName: member.real_name,
      previousGroup: member.project_group,
    };
  });
}
