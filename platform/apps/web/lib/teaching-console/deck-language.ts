import type {
  CourseDeckPublic,
  DeckLanguage,
} from "@classroom-tool/api-client";

type LanguageDeck = Pick<
  CourseDeckPublic,
  "package" | "pages" | "primary_language" | "variants"
>;
export function deckLanguages(deck: LanguageDeck): DeckLanguage[] {
  return [
    deck.primary_language ?? "zh-CN",
    ...(deck.variants ?? []).map((variant) => variant.language),
  ];
}
export function deckLanguageContent<T extends LanguageDeck>(
  deck: T,
  language: DeckLanguage,
): T {
  const variant = deck.variants?.find((item) => item.language === language);
  return variant
    ? { ...deck, package: variant.package, pages: variant.pages }
    : deck;
}
export const deckLanguageLabel = (language: DeckLanguage) =>
  language === "zh-CN" ? "中文" : "English";
