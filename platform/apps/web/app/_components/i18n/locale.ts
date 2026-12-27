export const supportedLocales = ["zh-CN", "en"] as const;
export type Locale = (typeof supportedLocales)[number];

export const localeCookieName = "classroom_tool_locale";
export const defaultLocale: Locale = "zh-CN";

export function parseLocale(
  value: string | null | undefined,
): Locale | undefined {
  if (value === "zh-CN" || value === "en") return value;
  return undefined;
}

export function parseAcceptLanguage(
  value: string | null | undefined,
): Locale | undefined {
  if (!value) return undefined;

  const candidates = value
    .split(",")
    .map((entry, index) => {
      const [tag = "", ...parameters] = entry.trim().split(";");
      const qualityParameter = parameters
        .map((parameter) => parameter.trim())
        .find((parameter) => parameter.toLowerCase().startsWith("q="));
      const parsedQuality = qualityParameter
        ? Number(qualityParameter.slice(2))
        : 1;
      const quality = Number.isFinite(parsedQuality) ? parsedQuality : 0;
      return { index, quality, tag: tag.toLowerCase() };
    })
    .filter(({ quality, tag }) => quality > 0 && tag !== "*")
    .sort(
      (left, right) => right.quality - left.quality || left.index - right.index,
    );

  for (const { tag } of candidates) {
    if (tag === "zh" || tag.startsWith("zh-")) return "zh-CN";
    if (tag === "en" || tag.startsWith("en-")) return "en";
  }
  return undefined;
}

export function readLocaleCookie(
  cookieValue: string | null | undefined,
): Locale | undefined {
  if (!cookieValue) return undefined;
  for (const entry of cookieValue.split(";")) {
    const [name, ...valueParts] = entry.trim().split("=");
    if (name !== localeCookieName) continue;
    try {
      return parseLocale(decodeURIComponent(valueParts.join("=")));
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function resolveClientLocale({
  browserLanguage,
  browserLanguages,
  cookieLocale,
  serverLocale,
}: {
  readonly browserLanguage?: string | null;
  readonly browserLanguages?: readonly string[] | null;
  readonly cookieLocale?: string | null;
  readonly serverLocale: Locale;
}): Locale {
  const browserPreference = [...(browserLanguages ?? []), browserLanguage]
    .filter((value): value is string => Boolean(value))
    .join(",");
  return (
    parseLocale(cookieLocale) ??
    parseAcceptLanguage(browserPreference) ??
    serverLocale
  );
}

export function resolveLocale({
  cookieLocale,
  acceptLanguage,
}: {
  readonly cookieLocale?: string | null;
  readonly acceptLanguage?: string | null;
}): Locale {
  return (
    parseLocale(cookieLocale) ??
    parseAcceptLanguage(acceptLanguage) ??
    defaultLocale
  );
}
