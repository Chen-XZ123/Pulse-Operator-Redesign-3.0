import { Fragment, type ReactNode } from "react";
import styles from "./quiz-library.module.css";

// Render the text-only authoring formats used by Quiz questions and rubrics.
// Everything remains React text: no imported HTML, links or remote assets run.
function inline(text: string): ReactNode {
  return text
    .split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|_[^_\n]+_)/g)
    .map((part, index) => {
      if (part.startsWith("`") && part.endsWith("`"))
        return <code key={index}>{part.slice(1, -1)}</code>;
      if (
        (part.startsWith("**") && part.endsWith("**")) ||
        (part.startsWith("__") && part.endsWith("__"))
      )
        return <strong key={index}>{part.slice(2, -2)}</strong>;
      if (
        (part.startsWith("*") && part.endsWith("*")) ||
        (part.startsWith("_") && part.endsWith("_"))
      )
        return <em key={index}>{part.slice(1, -1)}</em>;
      return <Fragment key={index}>{part}</Fragment>;
    });
}
function cells(line: string) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replace(/\\\|/g, "|"));
}
const listItem = /^\s*(?:([-+*])|\d+[.)])\s+(.+)$/;
const heading = /^(#{1,6})\s+(.+)$/;
const separator = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
function isTable(lines: string[], i: number) {
  return Boolean(
    lines[i]?.includes("|") &&
      lines[i + 1]?.includes("|") &&
      cells(lines[i + 1]!).every((cell) => /^:?-{3,}:?$/.test(cell)),
  );
}

export function QuizMarkdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const key = i;
    if (!line.trim()) {
      i++;
      continue;
    }
    if (/^\s*```/.test(line)) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i]!))
        code.push(lines[i++]!);
      if (i < lines.length) i++;
      blocks.push(
        <pre key={key}>
          <code>{code.join("\n")}</code>
        </pre>,
      );
      continue;
    }
    if (isTable(lines, i)) {
      const headers = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i]!.trim() && lines[i]!.includes("|"))
        rows.push(cells(lines[i++]!));
      blocks.push(
        <div key={key} className={styles.tableScroll}>
          <table>
            <thead>
              <tr>
                {headers.map((cell, column) => (
                  <th key={column} scope="col">
                    {inline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r}>
                  {headers.map((_, column) => (
                    <td key={column}>{inline(row[column] ?? "")}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    const title = heading.exec(line);
    if (title) {
      blocks.push(<h6 key={key}>{inline(title[2]!)}</h6>);
      i++;
      continue;
    }
    if (separator.test(line)) {
      blocks.push(<hr key={key} />);
      i++;
      continue;
    }
    const item = listItem.exec(line);
    if (item) {
      const ordered = !item[1];
      const items: string[] = [];
      while (i < lines.length) {
        const next = listItem.exec(lines[i]!);
        if (!next || !next[1] !== ordered) break;
        items.push(next[2]!);
        i++;
      }
      const children = items.map((content, index) => (
        <li key={index}>{inline(content)}</li>
      ));
      blocks.push(
        ordered ? (
          <ol key={key} start={Number.parseInt(line, 10)}>
            {children}
          </ol>
        ) : (
          <ul key={key}>{children}</ul>
        ),
      );
      continue;
    }
    if (/^>\s?/.test(line)) {
      const quote: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i]!))
        quote.push(lines[i++]!.replace(/^>\s?/, ""));
      blocks.push(
        <blockquote key={key}>{inline(quote.join("\n"))}</blockquote>,
      );
      continue;
    }
    const paragraph: string[] = [line];
    i++;
    while (
      i < lines.length &&
      lines[i]!.trim() &&
      !heading.test(lines[i]!) &&
      !listItem.test(lines[i]!) &&
      !separator.test(lines[i]!) &&
      !/^\s*```|^>\s?/.test(lines[i]!) &&
      !isTable(lines, i)
    )
      paragraph.push(lines[i++]!);
    blocks.push(<p key={key}>{inline(paragraph.join("\n"))}</p>);
  }
  return <div className={styles.markdown}>{blocks}</div>;
}
