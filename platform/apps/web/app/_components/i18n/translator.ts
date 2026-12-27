import type { MessageKey, MessageShape } from "./messages";

export type MessageVariables = Readonly<Record<string, string | number>>;

export function translate(
  dictionary: MessageShape,
  key: MessageKey,
  variables: MessageVariables = {},
): string {
  const value = key
    .split(".")
    .reduce<unknown>(
      (current, segment) =>
        current && typeof current === "object"
          ? (current as Record<string, unknown>)[segment]
          : undefined,
      dictionary,
    );

  if (typeof value !== "string") return missingMessage(dictionary, key);

  let missingVariable = false;
  const rendered = value.replace(
    /\{([a-zA-Z][a-zA-Z0-9_]*)\}/gu,
    (_, name: string) => {
      const replacement = variables[name];
      if (replacement === undefined) {
        missingVariable = true;
        return "";
      }
      return String(replacement);
    },
  );

  if (missingVariable) return missingMessage(dictionary, key);
  return rendered;
}

function missingMessage(dictionary: MessageShape, key: string): string {
  if (process.env.NODE_ENV !== "production") {
    throw new Error(`Missing i18n message or variable: ${key}`);
  }
  return dictionary.common.translationUnavailable;
}
