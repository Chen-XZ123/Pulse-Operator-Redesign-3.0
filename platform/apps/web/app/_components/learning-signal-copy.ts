import type { Locale } from "./i18n";

const learningSignalText = {
  "学习困难信号 / Learning Difficulty Signal": {
    en: "Learning difficulty signal",
    "zh-CN": "学习困难信号",
  },
  "你现在最需要什么帮助？ / What would help you most right now?": {
    en: "What would help you most right now?",
    "zh-CN": "你现在最需要什么帮助？",
  },
  "太快了 / Too fast": {
    en: "Too fast",
    "zh-CN": "太快了",
  },
  "没听懂 / I didn't understand": {
    en: "I didn't understand",
    "zh-CN": "没听懂",
  },
  "需要例子 / I need an example": {
    en: "I need an example",
    "zh-CN": "需要例子",
  },
} as const;

export function localizeLearningSignalText(value: string, locale: Locale) {
  const localized =
    learningSignalText[value as keyof typeof learningSignalText];
  return localized?.[locale] ?? value;
}

export function localizeLearningSignalQuestion<
  T extends {
    readonly options: readonly { readonly label: string }[];
    readonly prompt: string;
  },
>(question: T, locale: Locale): T {
  return {
    ...question,
    options: question.options.map((option) => ({
      ...option,
      label: localizeLearningSignalText(option.label, locale),
    })),
    prompt: localizeLearningSignalText(question.prompt, locale),
  } as T;
}
