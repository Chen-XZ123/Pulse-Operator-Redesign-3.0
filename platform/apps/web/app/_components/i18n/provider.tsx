"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  localeCookieName,
  readLocaleCookie,
  resolveClientLocale,
  type Locale,
} from "./locale";
import { messages, type MessageKey } from "./messages";
import { translate, type MessageVariables } from "./translator";

type DateInput = Date | number | string;

export interface I18nContextValue {
  readonly locale: Locale;
  readonly setLocale: (locale: Locale) => void;
  readonly t: (key: MessageKey, variables?: MessageVariables) => string;
  readonly formatDateTime: (
    value: DateInput,
    options?: Intl.DateTimeFormatOptions,
  ) => string;
  readonly formatNumber: (
    value: number,
    options?: Intl.NumberFormatOptions,
  ) => string;
}

const I18nContext = createContext<I18nContextValue | undefined>(undefined);

export function LanguageProvider({
  children,
  initialLocale,
}: {
  readonly children: ReactNode;
  readonly initialLocale: Locale;
}) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  const setLocale = useCallback((nextLocale: Locale) => {
    setLocaleState(nextLocale);
    document.documentElement.lang = nextLocale;
    document.cookie = `${localeCookieName}=${encodeURIComponent(nextLocale)}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }, []);

  useEffect(() => {
    const reconciledLocale = resolveClientLocale({
      browserLanguage: navigator.language,
      browserLanguages: navigator.languages,
      cookieLocale: readLocaleCookie(document.cookie) ?? null,
      serverLocale: initialLocale,
    });
    setLocale(reconciledLocale);
  }, [initialLocale, setLocale]);

  const value = useMemo<I18nContextValue>(() => {
    const dictionary = messages[locale];
    return {
      locale,
      setLocale,
      t: (key, variables) => translate(dictionary, key, variables),
      formatDateTime: (input, options) =>
        new Intl.DateTimeFormat(locale, options).format(
          input instanceof Date ? input : new Date(input),
        ),
      formatNumber: (input, options) =>
        new Intl.NumberFormat(locale, options).format(input),
    };
  }, [locale, setLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside LanguageProvider");
  return value;
}
